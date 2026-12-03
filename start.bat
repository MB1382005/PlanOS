@echo off
title PlanOS Launcher
echo Starting PlanOS Laptop Tracker...
start "PlanOS Tracker" cmd /k "cd /d d:\Plan\tracker && python tracker.py"

echo Starting PlanOS Web App...
start "PlanOS App" cmd /k "cd /d d:\Plan\app && npm run dev"

timeout /t 3 >nul
start http://localhost:5173
