@echo off
rem Starts ServicePro on this computer and opens it in the browser. Close this window to stop it.
cd /d "%~dp0"
start "" http://localhost:8765/
echo ServicePro is running at http://localhost:8765/  (close this window to stop)
python serve.py 8765
