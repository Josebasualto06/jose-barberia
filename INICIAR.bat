@echo off
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo Primero ejecuta INSTALAR.bat
    pause
    exit /b 1
)

echo Iniciando JB Barberia... no cierres esta ventana mientras la uses.
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:5000"
".venv\Scripts\python.exe" app.py
pause
