# Objetivo 3: API de consultas

Tareas del informe: **T08** (selección y validación del área, del lado del servidor) y **T09** (cola).
Fuente: `CONTEXTO_PROTOTIPO_GEOCLICK.md` §3 (arquitectura), §4 (P2, CU-04, CU-11, CU-17, CU-18) y §11.

## Alcance

La API FastAPI que recibe una consulta: valida el área, revisa en el catálogo STAC que haya datos para las
fechas (CU-17), cobra, reserva los créditos y deja la consulta en la cola; además entrega el estado de una
consulta y `/api/health`. El frontend en modo `api` crea las consultas con ella.

Fuera de este objetivo: el procesamiento (workers, objetivos 4 y 5). Al cerrar el objetivo 3 una consulta
queda **en cola** con sus créditos reservados y sin resultados (decisión del autor, 31-10-2026).

## Decisiones (31-10-2026, autor)

- **Mismo proyecto de Vercel**, con [Vercel Services](https://vercel.com/docs/services) (beta, todos los
  planes): el servicio `web` (Vite, carpeta `web/`) y el servicio `api` (FastAPI, carpeta `api/`) en un solo
  dominio; `/api/*` va a la API y el resto a la app. Sin CORS.
- **Clave secreta de Supabase** (`sb_secret_…`) solo en el servidor: el autor la pega en Vercel (Sensitive,
  sin prefijo `VITE_`) y en `api/.env.local` (fuera de git). Claude no la lee ni la imprime; los programas la
  toman del archivo.
- Las consultas quedan en cola hasta el objetivo 4.

## Pasos

| Paso | Contenido | Hecho cuando |
|---|---|---|
| 3.0 | Esqueleto FastAPI en `api/` y `GET /api/health`, que prueba la base; Vercel Services en el mismo proyecto | `https://geoclick-three.vercel.app/api/health` responde OK y la app sigue igual; pytest en verde |
| 3.1 | La API reconoce al usuario: valida el token de Supabase y lee su perfil | Pruebas de token válido, vencido, ajeno y sin sesión |
| 3.2 | Cola con pgmq (Supabase Queues): una cola rápida y otra histórica; reservar y encolar en la misma transacción | Pruebas de base: reservar deja la consulta y su mensaje, o ninguna de las dos cosas |
| 3.3 | `POST /api/consultas` (validación, disponibilidad en STAC, reserva y encolado) y `GET /api/consultas/{id}` | CP-03, CP-04, CP-05 y CP-13 contra la API; mismos rechazos y precios que la interfaz |
| 3.4 | El frontend crea consultas con la API; historial y estado desde Supabase, con Realtime | Recorrido en el sitio publicado: la consulta queda en cola, aparece en Historial y descuenta del saldo |

## Para más adelante

- El informe supone Vercel **Pro** (funciones de hasta 800 s y 4 GB) para los workers del análisis
  histórico. Con el plan gratuito la API funciona; los límites se revisan en el objetivo 4 (o worker en AWS,
  como contempla la T09).
- Python: Vercel usa 3.12 (`api/.python-version`); en local hay 3.11. Para la API (Python puro) da igual;
  para la pila geoespacial del objetivo 4 conviene igualar versiones.
