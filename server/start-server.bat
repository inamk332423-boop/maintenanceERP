@echo off
cd /d "%~dp0"
if "%ADMIN_PASSWORD%"=="" (
  echo The first start needs an admin password. Choose a long one.
  set /p ADMIN_PASSWORD=Admin password: 
)
echo Starting the ServicePro server on http://localhost:8080
node server.js
pause
