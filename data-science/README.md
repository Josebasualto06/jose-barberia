# data-science: predicciones de JB Barbería

Entrena dos modelos por barbero y deja sus resultados en las tablas `ml_*` de Supabase.
La web solo los muestra si el barbero encendió **Predicciones (beta)** en Estadísticas
(`barbers.ml_enabled`) **y** el modelo le ganó a una regla simple.

| Modelo | Qué estima | Baseline (regla simple) | Dónde se ve |
|---|---|---|---|
| `noshow` | Probabilidad de que el cliente no llegue a una cita próxima (regresión logística) | Tasa histórica de inasistencias, igual para todas las citas | Detalle de la cita |
| `demand` | Citas por día y hora, próximas 2 semanas (regresión de Poisson con tendencia) | Promedio histórico por día de la semana y hora | Estadísticas |

## Cuándo se muestra un modelo (promoción)

Las reglas están en [`src/jb_ml/config.py`](src/jb_ml/config.py). Un modelo se promueve solo si se cumplen todas:

- al menos **90 días** de historia;
- evaluación **temporal**: se entrena con lo anterior y se evalúa con las últimas 8 semanas (inasistencias) o 4 semanas (demanda). Nunca al azar;
- muestras mínimas: 100 citas para entrenar, 50 para evaluar y 5 inasistencias (noshow); 8 semanas de entrenamiento y 7 días de atención para evaluar (demand);
- **le gana al baseline**: Brier score al menos 2% mejor (noshow), o error de citas por día al menos 5% menor (demand);
- la mejora es **consistente**: sigue siendo positiva en el 90% de las remuestras (bootstrap) de la evaluación.

Cada corrida queda en `ml_runs`, también las que no se promueven (el motivo va en `metrics.reasons`
y la app lo muestra). La corrida nueva siempre reemplaza a la promovida anterior: si un mes el modelo
deja de ganarle al baseline, la app deja de mostrarlo.

## Cómo correrlo

Requiere Python 3.11+. La URL de la base de datos se lee de `web/.env.local` (`SUPABASE_DB_URL`,
la misma de `npm run db:push`) y nunca se imprime.

```bash
cd data-science
python -m venv .venv
.venv/Scripts/python -m pip install -e ".[dev]"     # en Mac/Linux: .venv/bin/python

.venv/Scripts/python -m pytest                       # tests con datos sintéticos
.venv/Scripts/python -m jb_ml --dry-run              # entrena y evalúa sin escribir nada
.venv/Scripts/python -m jb_ml                        # guarda corridas y predicciones
```

Por ahora se corre **a mano, una vez al mes**. Las predicciones de inasistencia solo cubren las citas
que existían al correrlo.

Para probarlo sin datos reales: `npm run seed-demo -- --yes --refresh` (en `web/`) deja la cuenta demo
con datos al día y el interruptor encendido.

## Seguridad y privacidad

- La conexión es de servicio (sin RLS): **toda consulta filtra `barber_id`**. `tests/test_config_store.py` lo verifica.
- De las citas solo se leen fechas, servicio, estado y origen: nunca nombres, teléfonos, notas ni precios.
- Las citas de clientes **bloqueados** (`blocked_at`) no se usan. Así el barbero atiende una oposición o una solicitud de bloqueo.
- Solo se entrena a barberos con `ml_enabled`. Mientras está encendido, el aviso público de privacidad lo menciona.
- Son estimaciones para organizar la agenda: la app no toma decisiones automáticas con ellas.
- Las corridas no promovidas de más de 180 días se borran solas, con sus predicciones.

## Agregar un modelo

1. Un módulo en `src/jb_ml/` que devuelva un `ModelResult` (métricas, baseline, motivos, predicciones).
2. Su baseline y sus reglas de promoción, con tests sintéticos que prueben que **no** se promueve sin señal.
3. La tabla de predicciones con `barber_id` y FK compuesta a `ml_runs (id, barber_id)` (migración nueva).
4. Mostrarlo en la web solo desde la corrida promovida (`web/src/lib/ml.ts`).
