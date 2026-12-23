@echo off
cd /d "%~dp0"
if "%ADMIN_PASSWORD%"=="" set ADMIN_PASSWORD=ChangeMe-12345
echo Starting the ServicePro server on http://localhost:8080
node server.js
pause
