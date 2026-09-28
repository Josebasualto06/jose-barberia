11# JB Barbería - App de gestión para barberías independientes

Aplicación web local para gestionar agenda, clientes, estadísticas y modelos de Machine Learning de una barbería independiente. Cada instalación es privada de un solo negocio: no comparte datos ni depende de internet.

## Stack

- Backend: Python + Flask
- Base de datos: SQLite + SQLAlchemy
- Frontend: HTML, CSS, Bootstrap 5, Bootstrap Icons y JavaScript
- Gráficos: Chart.js
- Analytics y exportaciones: Pandas, Matplotlib y ReportLab
- Machine Learning: scikit-learn
- Servidor: Waitress (WSGI de producción; sin servidor de desarrollo expuesto)

## Instalación para un cliente nuevo (Windows)

1. Instala [Python 3.10+](https://www.python.org/downloads/) marcando "Add python.exe to PATH".
2. Copia esta carpeta al computador del negocio.
3. Doble clic en **`INSTALAR.bat`** (crea el entorno virtual e instala dependencias).
4. Doble clic en **`INICIAR.bat`** (abre automáticamente `http://127.0.0.1:5000` en el navegador).
5. La primera vez se muestra un asistente de configuración (`/setup`) donde el dueño crea su propio usuario, contraseña y datos del negocio. No hay usuario ni contraseña de fábrica.

Para cerrar la app: cierra la ventana negra de `INICIAR.bat` (detiene el servidor).

## Instalación manual / desarrollo

```bash
pip install -r requirements.txt
python app.py
```

Si en Windows `python` no está en el PATH, usa el entorno local:

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app.py
```

Para desarrollo con recarga automática y trazas de error, define `FLASK_DEBUG=1` antes de levantar la app (usa el servidor de desarrollo de Flask en vez de Waitress). **No uses `FLASK_DEBUG=1` en la instalación de un cliente real.**

### Datos de demostración

`seed.py` borra toda la base de datos y la reemplaza con datos ficticios (usuario `jose` / `jose123`, clientes y citas de ejemplo). Es solo para probar la app o hacer una demo — **nunca lo ejecutes sobre la instalación real de un cliente**. Si ya existe una cuenta, el script se niega a correr salvo que agregues `--force`.

```bash
python seed.py
```

## Respaldos

Desde **Admin → Descargar backup** se genera un `.zip` con la base de datos y las fotos de clientes, listo para guardar en un pendrive o la nube del cliente. No hay respaldo automático programado: es responsabilidad de quien opera el local descargarlo periódicamente.

## Módulos incluidos

- Login único por instalación, configurado en el primer arranque (`/setup`).
- Vista principal con citas del día en tarjetas tipo ticket.
- Agenda semanal con CRUD completo de citas, estados y validación de doble reserva.
- Gestión de clientes con foto local, favoritos, historial, contador de visitas y etiqueta automática.
- Dashboard Data Science con KPIs comparativos, gráficos, heatmap, retención e ingresos.
- Módulo ML con Random Forest, KMeans + PCA, recomendación de horarios y patrones de no-show.
- Exportaciones CSV y PDF, y backup completo, desde el menú lateral / Admin.

## Notas para vender esta app como producto

- Cada cliente corre su propia copia local; no hay backend compartido ni multi-tenancy.
- La `SECRET_KEY` se genera y persiste automáticamente en `instance/secret.key` en cada instalación (no la copies entre clientes ni la subas a un repositorio).
- Pendiente si se quiere ampliar el modelo de negocio: licencia/EULA formal, empaquetado como ejecutable único (PyInstaller) para no depender de que el cliente instale Python, y soporte remoto si el negocio no es 100% local.

