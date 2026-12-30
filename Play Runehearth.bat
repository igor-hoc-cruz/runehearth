@echo off
cd /d "%~dp0"
start "" http://localhost:5749/
python serve.py
