# Contexto del proyecto — JB Barbería

> **HISTÓRICO.** Describe la app Flask legada tal como estaba el 2026-09-28, antes de la reescritura en Next.js + Supabase. Para el estado actual y las reglas de trabajo, ver [CONTEXTO_IA.md](CONTEXTO_IA.md).

> Documento de referencia técnica y de producto. Generado a partir de una lectura completa del código el 2026-09-28. Úsalo como punto de partida para decidir en qué invertir tiempo a continuación.

## 1. Qué es

Aplicación web de escritorio (Flask, corre en `127.0.0.1`) para que una barbería independiente gestione su operación diaria: agenda, clientes, estadísticas e insights de Machine Learning. Cada instalación es de un solo negocio (mono-tenant), sin backend compartido ni dependencia de internet. Pensada explícitamente como **producto vendible** a otros barberos (ver notas en `README.md`), no solo como herramienta personal de José.

Usuario único por instalación, creado en un asistente de primer arranque (`/setup`) — no hay usuario/clave de fábrica.

## 2. Stack

- **Backend**: Python 3 + Flask 3, blueprints por dominio.
- **Datos**: SQLite + Flask-SQLAlchemy. Sin Alembic/Flask-Migrate.
- **Frontend**: Jinja2 + Bootstrap 5 + Bootstrap Icons, JS vanilla (sin build step, sin framework).
- **Gráficos**: Chart.js (vía CDN).
- **Analítica/reportes**: Pandas (CSV), Matplotlib + ReportLab (PDF).
- **ML**: scikit-learn (RandomForest, KMeans, PCA), con *fallbacks* basados en reglas cuando hay pocos datos.
- **Servidor**: Waitress en producción (WSGI), servidor de desarrollo de Flask solo si `FLASK_DEBUG=1`.
- **Distribución**: `.bat` para Windows (`INSTALAR.bat` crea venv e instala deps, `INICIAR.bat` levanta el server y abre el navegador). Pensado para dueños de barbería sin conocimientos técnicos.

## 3. Arquitectura

```
app.py            → app factory, registro de blueprints, migración ad-hoc de columnas nuevas
config.py         → Config, generación/persistencia de SECRET_KEY en instance/secret.key
models.py         → SQLAlchemy models + helpers de dominio (horarios, slots, stats de cliente)
routes/
  auth.py         → login, setup wizard, logout, decorador login_required
  agenda.py       → vista "hoy", agenda semanal, CRUD de citas
  booking.py      → página pública de reserva (sin login) + API de horas libres
  clients.py      → CRUD de clientes, foto, favoritos
  stats.py        → cálculo del dashboard (KPIs, series, heatmap, retención)
  ml.py           → dashboard ML (delega todo a ml/predictor.py)
  exports.py      → CSV (citas, clientes) y PDF (reporte mensual con gráfico)
  admin.py        → configuración de negocio/horarios, servicios, backup .zip
ml/predictor.py   → toda la lógica de ML (demanda, clustering, recomendaciones, no-show)
templates/        → Jinja2, un archivo por vista + base.html con sidebar/bottom-nav
static/           → CSS propio (890 líneas) + 3 JS (tema oscuro/claro, charts, drag&drop de paneles ML)
seed.py           → datos de demo (borra todo, usuario jose/jose123, 15 clientes, ~120 citas)
```

Un único usuario (`User`) representa al dueño; `BusinessConfig` guarda datos del negocio (horario, días laborales, WhatsApp, Instagram). Hay redundancia entre `User.config_json["horarios"]` y las columnas `horario_inicio/horario_fin` de `BusinessConfig` — ambas se actualizan a la vez en `admin.update_config`, pero son dos fuentes de verdad para el mismo dato.

## 4. Modelo de datos (SQLite)

- **User**: nombre, username único, password_hash (werkzeug), `config_json` (horarios personalizados).
- **BusinessConfig**: singleton (`get_business_config()` crea la fila si no existe), nombre/ciudad/moneda, `dias_trabajo` (lista de ints 0-6), WhatsApp/Instagram.
- **Service**: nombre, precio, duración, activo (soft-delete si tiene citas históricas).
- **Client**: nombre, teléfono, notas, foto, favorito, `total_visitas`/`ultima_visita` (desnormalizados, recalculados por `refresh_client_stats`), propiedades calculadas `etiqueta` (Nuevo/Regular/Frecuente) y `gasto_total`.
- **Appointment**: cliente, servicio, fecha, hora (string `HH:MM`, no `Time`), estado (`pendiente/completada/cancelada/no-show`), `precio_cobrado` (permite override del precio del servicio).

Disponibilidad de horario: `is_slot_available()` valida por fecha+hora exacta, sin considerar duración del servicio (dos servicios que se traslapan en el tiempo pero no comparten el mismo `hora_inicio` exacto no se detectan como conflicto).

## 5. Módulos funcionales

- **Auth/Setup**: sesión basada en `session["user_id"]`, sin roles, sin expiración configurada explícita, sin rate limiting de intentos de login.
- **Hoy** (`/hoy`): tarjetas tipo ticket del día, resumen de ingresos, pendientes de confirmar, botones de WhatsApp (`wa.me` con mensaje precompuesto) para confirmar/recordar — el envío es manual, no hay integración con WhatsApp Business API.
- **Agenda** (`/agenda`): vista semanal en grilla, navegación por semanas, CRUD completo vía modales, valida doble reserva y horario configurado.
- **Clientes**: búsqueda por nombre/teléfono, favoritos, foto (subida a `uploads/clientes/`, solo valida extensión, no contenido real del archivo), historial de citas y gasto total.
- **Reserva pública** (`/reservar`, sin login): cliente final elige servicio/día/hora (vía fetch a `/reservar/horas`), crea/reutiliza `Client` por teléfono exacto, deja la cita en estado `pendiente` y genera un link de WhatsApp para confirmar con el dueño.
- **Dashboard** (`/dashboard`, `routes/stats.py`): KPIs semana actual vs anterior, ingresos diarios/mensuales/semanales, distribución de servicios, top clientes, heatmap de demanda (día×hora), retención mensual (clientes que repiten), clientes "perdidos" (>30 días sin volver). Todo se recalcula en cada request iterando en Python sobre querysets (sin agregaciones SQL).
- **ML** (`/ml`, `ml/predictor.py`):
  - Demanda semanal: RandomForestRegressor sobre features de calendario (día semana, semana del mes, mes, quincena/fin de mes). Fallback a promedio histórico si hay <20 citas.
  - Clustering de clientes: KMeans+PCA sobre visitas/gasto/recencia, con fallback a reglas si hay <6 clientes.
  - Recomendación de horarios libres con menor demanda histórica.
  - Predicción de no-show: RandomForestClassifier si hay clases balanceadas y ≥20 citas, si no reglas simples.
  - "Reentrenar" en realidad solo vuelve a ejecutar el pipeline completo (no persiste modelos, todo es al vuelo).
- **Exports/Admin**: CSV de citas del mes y de clientes (Pandas), PDF mensual (Matplotlib + ReportLab), backup manual `.zip` (DB + fotos) descargado bajo demanda, sin programación ni rotación de backups antiguos.

## 6. Frontend

- `base.html` define un layout con sidebar (desktop) y bottom-nav (mobile), tema oscuro/claro persistido en `localStorage`.
- `charts.js` centraliza todos los Chart.js del dashboard y del módulo ML (`window.JBCharts`), recibiendo los datos ya serializados desde Jinja (`{{ ml_data|tojson }}`).
- `dashboard-layout.js` permite drag & drop para reordenar/redimensionar paneles (persistido también en `localStorage`, por lo que es solo por navegador, no por negocio).
- No hay bundler ni minificación; todo se sirve directo desde `static/` y CDNs (Bootstrap, Chart.js, Bootstrap Icons).

## 7. Estado del repositorio

- **Git inicializado pero sin ningún commit** (`git log` → "does not have any commits yet"). Todo el código actual está sin versionar formalmente.
- Ya existen artefactos de uso real/demo: backups en `backups/` (13 jul 2026) y exports en `exports/` (jun-jul 2026), además de `instance/jose_barberia.db` con datos. Esto sugiere que la app ya se ha usado o probado en un periodo previo, no es solo un esqueleto.
- `.gitignore` está bien pensado: excluye `.venv`, DB, `secret.key`, backups y uploads reales, pero mantiene `.gitkeep`.

## 8. Fortalezas actuales

- Separación limpia por blueprints, cada archivo de rutas es pequeño y legible.
- Buen manejo de "producto para vender": secret key por instalación, wizard de setup sin credenciales de fábrica, README con instrucciones para instalar en el PC de un cliente nuevo.
- Fallbacks sensatos en ML cuando no hay suficientes datos (evita mostrar modelos rotos con pocos registros).
- UI cuidada (tickets, heatmap, temas, drag&drop) para ser un proyecto sin frontend framework.

## 9. Áreas de mejora (priorizadas)

### Seguridad
1. **Sin protección CSRF** (no se usa Flask-WTF ni tokens en ningún formulario POST). Bajo riesgo por ser mono-usuario local, pero es la primera cosa que un revisor de seguridad marcaría, y es barato de arreglar (Flask-WTF `CSRFProtect`).
2. **Sin rate limiting ni bloqueo de intentos de login** — vulnerable a fuerza bruta si la app queda expuesta en red (ver punto de red más abajo).
3. **Validación de fotos de cliente solo por extensión**, no por contenido real del archivo (magic bytes) ni reprocesamiento/redimensionado de la imagen antes de guardarla.
4. **Sesión sin expiración/duración explícita** (`PERMANENT_SESSION_LIFETIME` no configurado).

### Producto / funcionalidad
5. **`/reservar` es pública pero el servidor solo escucha en `127.0.0.1`.** El README y `admin.html` invitan a "compartir el link en tu bio de Instagram/WhatsApp", pero tal como está desplegado hoy ese link **no es accesible desde fuera del PC del dueño**. Falta decidir e implementar una vía real de exposición (túnel tipo Cloudflare Tunnel/ngrok, servidor en la LAN con `host=0.0.0.0` + router, o un modo "híbrido" con un servicio ligero en la nube solo para el formulario de reserva). Esto es probablemente la brecha más importante entre lo que el producto promete y lo que hace hoy.
6. **Duplicación de clientes por formato de teléfono**: en `booking.crear_reserva`, el match es `Client.query.filter_by(telefono=telefono)` con el string tal cual lo escribió el cliente. "+56 9 1234" y "56912345678" generan dos clientes distintos, perdiendo historial/estadísticas. Se resuelve normalizando el teléfono (solo dígitos, como ya hace `whatsapp_link`) antes de comparar/guardar.
7. **`is_slot_available` no considera duración del servicio**, solo el `hora_inicio` exacto — dos citas que se traslapan pero empiezan en minutos distintos no se detectan como conflicto.
8. **Recordatorios 100% manuales** (el dueño hace clic en un link de WhatsApp por cada cliente); no hay envío automático ni programado.
9. **Mono-usuario**: no hay soporte para más de un barbero/empleado en la misma instalación (agenda compartida, permisos distintos).
10. Backups **sin rotación ni límite**: cada descarga agrega un `.zip` nuevo a `backups/` sin borrar los antiguos ni comprimir/archivar; con el tiempo puede acumular mucho espacio.

### Arquitectura / mantenibilidad
11. **Sin tests automatizados** (no hay carpeta `tests/`, ni pytest en requirements). Dado que hay lógica no trivial (disponibilidad de horarios, cálculo de KPIs, ML), unos tests de los helpers puros en `models.py` y `ml/predictor.py` darían bastante seguridad para refactors futuros.
12. **Migraciones de esquema hechas a mano** en `app.py::_ensure_business_config_columns` (ALTER TABLE manual por columna). Funciona hoy, pero no escala si se agregan más campos — vale la pena introducir Flask-Migrate/Alembic antes de que crezca más.
13. **Redundancia de horarios** entre `User.config_json["horarios"]` y `BusinessConfig.horario_inicio/fin` (se escriben juntos en `admin.update_config` pero son dos fuentes de la misma información, y solo la de `User` distingue weekday/weekend).
14. **`routes/stats.py` y `ml/predictor.py` traen colecciones completas a Python y agregan con bucles/Counter** en vez de usar `GROUP BY`/funciones agregadas de SQL. Con una base de datos pequeña (uso real de una barbería) no es un problema de rendimiento hoy, pero si la app crece a multi-sede o años de historial, sí lo sería.
15. **El módulo ML se recalcula íntegro en cada carga de `/ml`** (sin caché ni persistencia de modelos entrenados) — aceptable por ahora dado el volumen de datos, pero vale la pena cachear (ej. invalidar solo al crear/actualizar citas) si el dataset crece.
16. Sin logging estructurado (solo un `print` en el arranque); en producción real conviene al menos loggear errores a un archivo dentro de `instance/`.

### Control de versiones
17. El repositorio **nunca se ha commiteado** pese a tener una app funcional completa. Vale la pena hacer un commit inicial cuanto antes para no arriesgar perder el trabajo y poder llevar historial de cambios (especialmente antes de tocar los puntos de arriba).

## 10. Sugerencia de por dónde empezar

Si el objetivo es preparar esto para vender a más barberías, el orden de impacto/costo más razonable sería:
1. Commit inicial + backup del código en un remoto.
2. Resolver el problema de exposición real de `/reservar` (punto 5) — sin esto, la función de "reserva online" no cumple su promesa a clientes reales.
3. Normalizar teléfono de clientes (punto 6) — bug de datos silencioso que degrada las estadísticas y el ML con el tiempo.
4. CSRF + límite de intentos de login (puntos 1-2) — barato y elimina los hallazgos de seguridad más obvios.
5. Backups con rotación (punto 10) y Alembic (punto 12) antes de seguir agregando columnas/features.
