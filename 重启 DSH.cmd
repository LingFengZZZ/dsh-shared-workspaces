@echo off
chcp 65001 >nul
title 重启 DSH（共享工作区插件需要完整重启）
echo.
echo 正在结束所有 DeepSeek Harness 进程...
taskkill /IM "DeepSeek Harness.exe" /F >nul 2>&1
taskkill /IM "DSH.exe" /F >nul 2>&1
timeout /t 3 /nobreak >nul

tasklist /FI "IMAGENAME eq DeepSeek Harness.exe" 2>nul | find /I "DeepSeek Harness.exe" >nul
if not errorlevel 1 (
  echo.
  echo 还有进程没退出，请打开任务管理器手动结束 "DeepSeek Harness.exe"，再重新启动 DSH。
  echo.
  pause
  exit /b 1
)

echo 已全部退出，正在重新启动...
if exist "G:\DeepSeek Harness\DSH\DeepSeek Harness.exe" (
  start "" "G:\DeepSeek Harness\DSH\DeepSeek Harness.exe"
) else (
  echo 没在默认路径找到 DSH，请手动启动。
)
echo.
echo 启动后打开「共享工作区」，标题右侧应显示 v0.8.17。
echo.
timeout /t 5 /nobreak >nul
