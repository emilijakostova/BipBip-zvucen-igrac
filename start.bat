@echo off
cd /d "%~dp0"
if not exist backend\.venv\Scripts\python.exe (
  python -m venv backend\.venv || goto failed
  backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt || goto failed
)
if not exist frontend\node_modules (
  call npm --prefix frontend install || goto failed
)
cd backend
.venv\Scripts\python.exe run.py %* || goto failed
goto :eof
:failed
echo The game could not start. See the message above.
pause