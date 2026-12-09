@echo off
chcp 65001 >nul
setlocal
set "HERE=%~dp0"
echo ================================================
echo  dsh-shared-workspaces - one click install
echo ================================================
powershell -NoProfile -ExecutionPolicy Bypass -File "%HERE%INSTALL.ps1"
echo.
pause
