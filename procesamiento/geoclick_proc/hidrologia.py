"""Hydrology without pysheds (objective 5, author's decision): pysheds needs numba and llvmlite, which
do not fit the worker's 500 MB. Same chain and rules as pysheds 0.5, which the notebook used:

  fill depressions → resolve flats (Barnes et al. 2015, as pysheds does it) → D8 by steepest drop →
  accumulation, height above the drainage (HAND) along the flow, mean slope upstream.

Checked cell by cell against pysheds on the report's three areas (contexto/05-historico, step 5.1).
Grids are small (81 km² at 20 m ≈ 215,000 cells), so the queue-based steps run in plain Python.
"""

import heapq

import numpy as np
from scipy import ndimage

# pysheds' neighbour order (N, NE, E, SE, S, SW, W, NW): on equal slopes the first one wins.
VECINOS = ((-1, 0), (-1, 1), (0, 1), (1, 1), (1, 0), (1, -1), (0, -1), (-1, -1))
# Increment that tilts a resolved flat (pysheds' eps).
EPSILON = 1e-5


def _shifted(z: np.ndarray, dr: int, dc: int, fill: float) -> np.ndarray:
    """The neighbour at (dr, dc) of every cell; `fill` outside the grid."""
    rows, cols = z.shape
    padded = np.pad(z, 1, constant_values=fill)
    return padded[1 + dr : 1 + dr + rows, 1 + dc : 1 + dc + cols]


def fill_depressions(dem: np.ndarray) -> np.ndarray:
    """Priority-flood from the grid's edge: every cell rises to its spill level, lakes left flat
    (pysheds' fill_pits + fill_depressions)."""
    rows, cols = dem.shape
    z = dem.astype("float64").ravel().copy()
    done = np.zeros(z.size, bool)
    heap: list[tuple[float, int]] = []
    edge = np.zeros(dem.shape, bool)
    edge[0, :] = edge[-1, :] = edge[:, 0] = edge[:, -1] = True
    for k in np.flatnonzero(edge):
        heapq.heappush(heap, (z[k], int(k)))
        done[k] = True
    while heap:
        level, k = heapq.heappop(heap)
        r, c = divmod(k, cols)
        for dr, dc in VECINOS:
            rr, cc = r + dr, c + dc
            if 0 <= rr < rows and 0 <= cc < cols:
                kk = rr * cols + cc
                if not done[kk]:
                    done[kk] = True
                    if z[kk] < level:
                        z[kk] = level
                    heapq.heappush(heap, (z[kk], kk))
    return z.reshape(dem.shape)


def _level_bfs(starts: np.ndarray, allowed: np.ndarray, same_height: np.ndarray | None) -> np.ndarray:
    """Breadth-first steps through `allowed` cells: the starts get 1, their neighbours 2, and so on
    (pysheds' _grad_from_higher / _grad_towards_lower). With `same_height`, a step must keep the height."""
    rows, cols = allowed.shape
    steps = np.zeros(allowed.shape, np.int64)
    flat_steps = steps.ravel()
    flat_allowed = allowed.ravel()
    height = same_height.ravel() if same_height is not None else None
    current = [int(k) for k in np.flatnonzero(starts)]
    flat_steps[current] = 1
    level = 1
    while current:
        level += 1
        following = []
        for k in current:
            r, c = divmod(k, cols)
            for dr, dc in VECINOS:
                rr, cc = r + dr, c + dc
                if 0 <= rr < rows and 0 <= cc < cols:
                    kk = rr * cols + cc
                    if flat_allowed[kk] and flat_steps[kk] == 0 and (height is None or height[kk] == height[k]):
                        flat_steps[kk] = level
                        following.append(kk)
        current = following
    return steps


def resolve_flats(z: np.ndarray) -> np.ndarray:
    """pysheds' resolve_flats (Barnes, Lehman and Mulla 2015). Only interior cells can be flats; the
    grid's edge always counts as draining, so a flat that reaches the edge (the sea) drains there.
    Inside each flat, a gradient towards its outlets (doubled) plus one away from higher ground."""
    rows, cols = z.shape
    diffs = np.stack([z - _shifted(z, dr, dc, np.nan) for dr, dc in VECINOS])
    with np.errstate(invalid="ignore"):
        drains = np.any(diffs > 0, axis=0)
        pit = np.all(diffs < 0, axis=0)
        higher = np.any(diffs < 0, axis=0)
    interior = np.zeros(z.shape, bool)
    interior[1:-1, 1:-1] = True
    flats = interior & ~drains & ~pit
    drains[~interior] = True
    if not flats.any():
        return z.astype("float64")
    labels, _ = ndimage.label(flats, structure=np.ones((3, 3), bool))

    # High edges: interior cells without a way down that touch higher ground (only flats keep a label).
    high_edges = interior & ~drains & higher & (labels > 0)
    # Low edges: draining cells at the same height as a neighbouring flat cell.
    low_edges = np.zeros(z.shape, bool)
    for dr, dc in VECINOS:
        neighbour_is_flat = _shifted(flats.astype(float), -dr, -dc, 0) > 0
        same = _shifted(z, -dr, -dc, np.nan) == z
        low_edges |= drains & neighbour_is_flat & same

    away = _level_bfs(high_edges, flats, None)
    largest = ndimage.maximum(away, labels, index=np.arange(labels.max() + 1))
    away = np.where(away > 0, largest[labels] - away, 0)
    towards = _level_bfs(low_edges, flats, z)
    return z.astype("float64") + EPSILON * (2 * towards + away)


def flow_directions(z: np.ndarray, resolution: float) -> np.ndarray:
    """Each cell's D8 receiver (index into the flattened grid) by steepest drop in metres, ties to the
    first neighbour in pysheds' order; -1 for flats and pits, which pass nothing on."""
    rows, cols = z.shape
    slopes = np.stack([(z - _shifted(z, dr, dc, np.inf)) / (resolution * np.hypot(dr, dc)) for dr, dc in VECINOS])
    best = np.argmax(slopes, axis=0)
    drains = np.max(slopes, axis=0) > 0
    r, c = np.divmod(np.arange(z.size), cols)
    dr = np.array([v[0] for v in VECINOS])[best.ravel()]
    dc = np.array([v[1] for v in VECINOS])[best.ravel()]
    return np.where(drains.ravel(), (r + dr) * cols + (c + dc), -1)


def accumulate(receiver: np.ndarray, z: np.ndarray, weights: np.ndarray | None = None) -> np.ndarray:
    """Sum of `weights` (1 by default: the number of cells) over each cell and everything upstream.
    Receivers are always lower, so cells from the highest down form a valid order."""
    total = np.ones(receiver.size) if weights is None else np.nan_to_num(weights.ravel()).astype("float64").copy()
    for k in np.argsort(-z.ravel(), kind="stable"):
        target = receiver[k]
        if target >= 0:
            total[target] += total[k]
    return total.reshape(z.shape)


def height_above_drainage(receiver: np.ndarray, z: np.ndarray, drainage: np.ndarray) -> np.ndarray:
    """HAND: each cell's height over the first drainage cell its flow reaches, on the resolved DEM
    (as pysheds' compute_hand); NaN if the flow reaches none. Like pysheds (_pop_rim), the grid's
    edge neither drains nor passes flow on: it, and whatever flows through it, gets NaN."""
    rows, cols = z.shape
    rim = np.zeros(z.shape, bool)
    rim[0, :] = rim[-1, :] = rim[:, 0] = rim[:, -1] = True
    receiver = np.where(rim.ravel(), -1, receiver)
    drainage = drainage & ~rim
    reached = np.full(receiver.size, -1, np.int64)
    flat_drainage = drainage.ravel()
    # From the lowest up: a cell's receiver is resolved before the cell.
    for k in np.argsort(z.ravel(), kind="stable"):
        if flat_drainage[k]:
            reached[k] = k
        else:
            target = receiver[k]
            if target >= 0:
                reached[k] = reached[target]
    flat_z = z.ravel()
    hand = np.where(reached >= 0, flat_z - flat_z[np.maximum(reached, 0)], np.nan)
    return np.where(hand < 0, 0, hand).reshape(z.shape).astype("float32")


def hydrology(dem: np.ndarray, drainage: np.ndarray, slope: np.ndarray, resolution: float) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """hidrologia_quebradas: contributing area (km²), mean slope upstream (°) and HAND (m)."""
    z = np.where(np.isfinite(dem), dem, np.nanmin(dem)).astype("float64")
    resolved = resolve_flats(fill_depressions(z))
    receiver = flow_directions(resolved, resolution)
    cells = accumulate(receiver, resolved)
    upstream_slope = accumulate(receiver, resolved, slope) / np.maximum(cells, 1)
    hand = height_above_drainage(receiver, resolved, drainage)
    return cells * resolution**2 / 1e6, upstream_slope.astype("float32"), hand
