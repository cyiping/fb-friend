@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo [Bootstrap] 首次執行，正在準備獨立 Python 虛擬環境 ^(.venv^)...
    where python >nul 2>nul
    if errorlevel 1 (
        echo [錯誤] 找不到 Python，請先安裝 Python 3.9 以上版本並勾選 Add to PATH。
        pause
        exit /b 1
    )
    python -m venv .venv
    if errorlevel 1 (
        echo [錯誤] 建立虛擬環境失敗。
        pause
        exit /b 1
    )
    echo [Bootstrap] 正在安裝相依套件 ^(requirements.txt^)...
    ".venv\Scripts\pip.exe" install -r requirements.txt
    if errorlevel 1 (
        echo [錯誤] 套件安裝失敗，請檢查網路連線後重試。
        pause
        exit /b 1
    )
    echo [Bootstrap] 環境準備完成！
    echo.
)

".venv\Scripts\python.exe" run.py
pause
