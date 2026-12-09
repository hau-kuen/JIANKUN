@echo off
chcp 65001 >nul
title JIANKUN 3D 战术运镜演播台
cd /d "%~dp0"

echo ==================================================
echo   JIANKUN 3D 战术运镜演播台 · 正在启动本地服务...
echo ==================================================

REM 若 .env 中配置了代理，自动开启 Node 代理支持（确保 Gemini 配音可通）
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
  if /i "%%A"=="HTTPS_PROXY" if not "%%B"=="" (
    set "HTTPS_PROXY=%%B"
    set "HTTP_PROXY=%%B"
    set "NODE_USE_ENV_PROXY=1"
  )
)

REM 若未在 .env 显式写代理，默认检测本机常见代理端口（不影响国内直连 DeepSeek）
if "%NODE_USE_ENV_PROXY%"=="" (
  set "NODE_USE_ENV_PROXY=1"
  set "HTTP_PROXY=http://127.0.0.1:7897"
  set "HTTPS_PROXY=http://127.0.0.1:7897"
)

echo [提示] 浏览器将自动打开 http://localhost:5173/
echo [提示] 平时直接操作网页即可，不需要时关闭此窗口即退出服务。
echo.

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:5173/"
node ".\node_modules\vite\bin\vite.js" --port 5173 --strictPort
pause
