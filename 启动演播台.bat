@echo off
chcp 65001 >nul
title JIANKUN 3D Studio
cd /d "%~dp0"

echo ==================================================
echo   JIANKUN 3D Tactical Studio
echo ==================================================

REM 检测 5173 是否已在运行，若已开则直接弹出浏览器
netstat -ano | findstr ":5173 " | findstr "LISTENING" >nul 2>&1
if %errorlevel%==0 (
  echo [OK] Studio is already running, opening http://localhost:5173/ ...
  start "" "http://localhost:5173/"
  timeout /t 2 /nobreak >nul
  exit /b 0
)

REM 读取 .env 代理配置
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /i "%%A"=="HTTPS_PROXY" if not "%%B"=="" (
      set "HTTPS_PROXY=%%B"
      set "HTTP_PROXY=%%B"
      set "NODE_USE_ENV_PROXY=1"
    )
  )
)

if "%NODE_USE_ENV_PROXY%"=="" (
  set "NODE_USE_ENV_PROXY=1"
  set "HTTP_PROXY=http://127.0.0.1:7897"
  set "HTTPS_PROXY=http://127.0.0.1:7897"
)

set "NODE_EXE=node"
where node >nul 2>&1 || if exist "D:\Program Files\nodejs\node.exe" set "NODE_EXE=D:\Program Files\nodejs\node.exe"

echo [START] Launching local server on http://localhost:5173/ ...
echo [TIP] Close this window when finished to stop the studio.
echo.
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:5173/"
"%NODE_EXE%" ".\node_modules\vite\bin\vite.js" --port 5173 --strictPort
pause
