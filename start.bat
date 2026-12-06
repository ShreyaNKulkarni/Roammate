@echo off
cd /d "%~dp0backend"
if not exist node_modules call npm install
echo.
echo Starting Roommate... open http://localhost:3000 in your browser
echo.
node server.js
pause
