@echo off
setlocal
cd /d "%~dp0"

echo ============================================
echo   Instalando JB Barberia
echo ============================================

where py >nul 2>nul
if %errorlevel% neq 0 (
    echo No se encontro Python. Instala Python 3.10+ desde https://www.python.org/downloads/
    echo y marca la opcion "Add python.exe to PATH" durante la instalacion.
    pause
    exit /b 1
)

if not exist ".venv" (
    echo Creando entorno virtual...
    py -m venv .venv
)

echo Instalando dependencias...
".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
".venv\Scripts\python.exe" -m pip install -r requirements.txt

echo.
echo Instalacion lista. Usa INICIAR.bat para abrir la aplicacion.
pause
