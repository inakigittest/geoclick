import sys
from pathlib import Path

# Tests import geoclick_proc the way the worker does, from the procesamiento/ root.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
