"""The notebook's tested parameters (CONTEXTO_PROTOTIPO_GEOCLICK.md §7), in one place.

The values are the ones the reference results (§8) were produced with: change one only after
checking that the package still reproduces them.
"""

# --- grid -------------------------------------------------------------------------
RESOLUCION = 20  # m, working grid
RES_ESCANEO = 100  # m, coarse grid of the radar scan

# --- catalog ----------------------------------------------------------------------
STAC_URL = "https://planetarycomputer.microsoft.com/api/stac/v1"
DEM = ("cop-dem-glo-30", "data")
COBERTURA = ("esa-worldcover", "map")
COBERTURA_VERSION = "2.0.0"  # esa_worldcover:product_version
AGUA_HISTORICA = ("jrc-gsw", "extent")

# --- seasons ----------------------------------------------------------------------
MESES_SECOS = (1, 2, 3)  # dry, clear season for optical images (Chilean summer)
MESES_REFERENCIA = (1, 2, 3)  # the radar's "normal" condition (low flow, no snow)

# --- floods (radar), objective 5 ---------------------------------------------------
N_EVENTOS = 6
SEPARACION_MIN_DIAS = 10
MAX_ESCENAS_REFERENCIA = 12
AREA_MIN_EVENTO_KM2 = 0.1
UMBRAL_AGUA_DB = -15.0
UMBRAL_CAMBIO_DB = -3.0
PENDIENTE_MAX_GRADOS = 5.0
HAND_LLANURA_M = 10
HAND_MAX_ETIQUETA_M = 15
DIST_MAX_RIO_M = 3000
UMBRAL_NIEVE_PCT = 3.0
RELACION_NIEVE = 0.3

# --- optical ----------------------------------------------------------------------
S2_NUBES_MAX = 30  # % tile cloud cover
S2_MAX_ESCENAS = 5
# Scene Classification values counted as clear: vegetation, bare soil, water, unclassified, dark area.
SCL_DESPEJADO = (2, 4, 5, 6, 7)

# --- debris flows and burns, objective 5 -------------------------------------------
A_MIN_KM2 = 0.1
A_MAX_KM2 = 50
BUFFER_M = 150
PEND_ARRIBA_MIN_GRADOS = 8
UMBRAL_DNDVI = -0.10
UMBRAL_DBRILLO = 0.02
MIN_PIX_CICATRIZ = 4
ELEV_MAX_CICATRIZ_M = 2500
UMBRAL_DNBR = 0.27
NDVI_MIN_QUEMA = 0.3
MIN_HA_QUEMA = 1.0

# --- climate ----------------------------------------------------------------------
PRECIP_DESDE = "1981-01-01"
ANIOS_NORMAL = (1991, 2020)
UMBRAL_DIA_LLUVIA_MM = 1.0
UMBRAL_DIA_CALIDO = 30.0
PERIODOS_RETORNO = (2, 5, 10, 25, 50, 100)
