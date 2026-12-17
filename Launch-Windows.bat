@echo off
title Muscle Tracker
start "" pythonw "%~dp0desktop_app.py" 2>nul || python "%~dp0desktop_app.py"
