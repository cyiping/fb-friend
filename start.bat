@echo off
cd /d "%~dp0"

if exist ".venv\Scripts\python.exe" goto RUN

echo [Bootstrap] First run detected. Creating virtual environment (.venv)...
where python >nul 2>nul
if errorlevel 1 goto NO_PYTHON

python -m venv .venv
if errorlevel 1 goto VENV_ERR

echo [Bootstrap] Installing dependencies (requirements.txt)...
".venv\Scripts\pip.exe" install -r requirements.txt
if errorlevel 1 goto PIP_ERR

echo [Bootstrap] Setup complete!
echo.
goto RUN

:NO_PYTHON
echo [Error] Python not found. Please install Python 3.10+ and check Add to PATH.
pause
exit /b 1

:VENV_ERR
echo [Error] Failed to create virtual environment.
pause
exit /b 1

:PIP_ERR
echo [Error] Failed to install dependencies.
pause
exit /b 1

:RUN
".venv\Scripts\python.exe" run.py
pause
