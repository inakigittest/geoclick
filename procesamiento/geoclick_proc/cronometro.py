"""Where a task's time goes (step 4.7, K1): named phases in seconds, gathered per task. The worker
reports them with each task; outside a measurement, fase() costs nothing but a clock read.

Threads do not inherit the measurement; code that fans out wraps its calls with copy_context()
or measures around the whole fan-out.
"""

import threading
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

_fases: ContextVar[dict[str, float] | None] = ContextVar("fases", default=None)
_lock = threading.Lock()


@contextmanager
def medir() -> Iterator[dict[str, float]]:
    """Collects the phases of everything run inside, in the dict it yields."""
    fases: dict[str, float] = {}
    token = _fases.set(fases)
    try:
        yield fases
    finally:
        _fases.reset(token)


@contextmanager
def fase(nombre: str) -> Iterator[None]:
    fases = _fases.get()
    started = time.monotonic()
    try:
        yield
    finally:
        if fases is not None:
            with _lock:
                fases[nombre] = round(fases.get(nombre, 0.0) + time.monotonic() - started, 2)
