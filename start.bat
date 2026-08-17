@echo off
title Antigravity Browser Chat
cd /d "%~dp0"

echo.
echo  ==============================================================
echo                Antigravity Browser Chat
echo  ==============================================================
echo.

where node >nul 2>&1
if %ERRORLEVEL% NEQ 0 (
    echo  ERROR: Node.js is required. Please install from https://nodejs.org
    pause
    exit /b 1
)

echo  Starting server at http://localhost:57312 ...
echo.

start http://localhost:57312
node server.js

if %ERRORLEVEL% NEQ 0 (
    pause
)
