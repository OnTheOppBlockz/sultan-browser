@echo off
rem Starts Sultan from this folder. Double-click it; no typing needed.
cd /d "%~dp0"
if not exist "node_modules\electron" (
  echo First start: installing Sultan's parts, this takes a minute or two...
  call npm install --no-audit --no-fund
)
call npm start
