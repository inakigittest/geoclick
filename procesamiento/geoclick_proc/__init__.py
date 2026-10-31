"""GeoClick! processing: the notebook's analysis as functions of an area and its dates."""

import ctypes
import sys
from pathlib import Path


def _load_expat() -> None:
    """GDAL in rasterio's Linux wheels expects the system's libexpat.so.1, which Vercel's Python runtime
    (Amazon Linux 2023) lacks. Loaded first, the bundled copy is the one the dynamic linker hands GDAL
    when it asks for that soname (vendor/README.md). Elsewhere the system's own is used."""
    if not sys.platform.startswith("linux"):
        return
    try:
        ctypes.CDLL("libexpat.so.1", mode=ctypes.RTLD_GLOBAL)
    except OSError:
        ctypes.CDLL(str(Path(__file__).with_name("vendor") / "libexpat.so.1"), mode=ctypes.RTLD_GLOBAL)


_load_expat()
