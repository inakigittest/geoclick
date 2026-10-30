# Créditos por esfuerzo y pagos simulados

Estado: **implementado en el front con datos de ejemplo** (`web/src/domain/`, `web/src/services/mock/`),
con 26 pruebas. Los valores del modelo son una propuesta y se pueden ajustar en `web/src/domain/pricing.ts`.

## 1. Cálculo de créditos según el esfuerzo de la petición

### Idea

El costo depende del trabajo que la petición le da al worker, no solo de qué se pidió. Ese trabajo se
mide por **tarea de procesamiento**: una tarea se ejecuta una vez aunque entregue varios productos. Por
ejemplo, una sola lectura de Sentinel-2 da IMG y NDVI, así que no se cobra dos veces.

```
créditos de una tarea = esfuerzo base × factor de área × factor de período   (redondeado hacia arriba)
total                 = suma de las tareas          (informe completo: × 80/110)
```

| Tarea | Productos | Esfuerzo base | ¿Depende del período? |
|---|---|---|---|
| Serie de clima | TEMP, PRECIP | 10 | No |
| Terreno | DEM, COB | 20 | No |
| Óptico reciente | IMG, NDVI | 30 | No (usa la escena despejada más reciente) |
| Radar histórico | INUND | 25 | Sí |
| Temporadas secas | ALUV, INCEN | 15 | Sí |
| Clima histórico | CLIMA_HIST | 10 | No (siempre 1981 a hoy) |

- **Factor de área** (informe, Tabla 10): 1 hasta 25 km²; 2 entre 25 y 81 km².
- **Factor de período** (nuevo): solo para las tareas históricas, porque el informe establece que su
  tiempo depende del **número de escenas**, no del área. Se calcula como años pedidos ÷ 7,79 años (el
  período de la prueba del notebook, 2019-01-01 a 2026-10-15, con 316 pasadas de radar), acotado
  entre 0,5 y 1,5. Las tareas históricas exigen al menos 1 año.

### Cómo calza con el informe

Los esfuerzos base están calibrados para que, a ≤ 25 km² y en el período de referencia, cada servicio
cueste **exactamente** lo de la Tabla 10 (Clima 10, Terreno 20, Imágenes 30, Eventos 50, Informe 80), y
el doble entre 25 y 81 km². Así se cumple CP-15 (Terreno en 60 km² = 40) y la Tabla 10 sigue siendo
válida como **precio de referencia**. Lo único nuevo es que Eventos cuesta menos con períodos cortos
(2 años: 31 créditos) y más con largos (tope de 1,5× por tarea).

> Esto cambia lo que dice el informe ("Σ créditos de cada producto × factor_area"). Si se adopta, hay
> que reflejarlo en el informe final o en la defensa; si no, basta con fijar `PERIOD_FACTOR_MIN` y
> `PERIOD_FACTOR_MAX` en 1 y el modelo vuelve a ser el del informe.

### Quién calcula

- El **front** calcula una vista previa al instante (`quoteRequest`), con las escenas estimadas.
- La **API** repite el mismo cálculo después de consultar el catálogo STAC (CU-17), con el número real
  de escenas; esa cotización es la que se reserva. Para que no se separen, los parámetros pasarán a la
  base de datos (tabla `producto` o una nueva tabla `tarea`) en el objetivo 2.

## 2. Pagos simulados, listos para cambiar a Flow o Khipu

El simulador sigue **el mismo recorrido** que una pasarela real, para que cambiarla sea reemplazar un
adaptador del servidor y no tocar pantallas:

```
Front                      API                          Pasarela (simulada | Flow | Khipu)
crearOrden(paquete) ───▶  crea orden "pendiente" ───▶  devuelve URL de pago
ir a paymentUrl  ──────────────────────────────────▶  la persona paga
                          ◀─── confirmación (webhook)  
                          carga créditos + movimiento "compra" en la misma transacción
/pago/retorno?orden=id ─▶ lee la orden hasta que no esté "pendiente"
```

Reglas que el simulador ya cumple y que el backend real debe mantener:

- Los créditos se cargan **solo con la confirmación** de la pasarela; el front nunca marca una orden pagada.
- Una confirmación repetida no carga dos veces (las pasarelas reales reintentan sus webhooks).
- Una orden sin pago en **15 minutos** pasa a `anulada`.
- Pasarela por tipo: Flow para personas y Plan Estudiante; Khipu para organizaciones y planes académicos.

Para pasar a una pasarela real (iteración futura):

1. En la API, implementar el adaptador `PasarelaPago` de Flow o Khipu (crear cobro y verificar la
   notificación firmada), al lado del adaptador simulado.
2. Cambiar la variable de entorno `PASARELA_MODO` de `simulado` a `sandbox` y, más adelante, a `produccion`.
3. El front no cambia: solo deja de mostrarse la página `/pago/simulado/:id`.

**Para el objetivo 2:** el modelo de datos del informe no tiene una tabla de órdenes de pago. Hace falta
una tabla `orden_pago` (id, perfil u organización, paquete, monto, pasarela, modo, estado, creada_en,
expira_en, referencia de la pasarela).
