@echo off
cd /d "%~dp0"
python src\server.py --open
if errorlevel 1 pause
