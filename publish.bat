@echo off
setlocal
cd /d "%~dp0"
title Coin Swap - Publish

echo ================================================
echo    COIN SWAP  -  PUBLISH TO THE INTERNET
echo ================================================
echo.

REM ---- find Node (system install, else the bundled copy) ----
set "NODE="
where node >nul 2>nul && set "NODE=node"
if not defined NODE if exist ".tools\node.exe" set "NODE=.tools\node.exe"
if not defined NODE (
    echo [ERROR] Node not found. Put node.exe in .tools\ or install Node.js.
    pause
    exit /b 1
)

echo [1/3] Rebuilding index.svg...
%NODE% build-svg.mjs
if errorlevel 1 goto :fail

echo.
echo [2/3] Committing changes...
set "MSG="
set /p "MSG=  What changed? (press Enter for 'Update'): "
if "%MSG%"=="" set "MSG=Update"
git add -A
git diff --cached --quiet
if %errorlevel%==0 (
    echo  Nothing new to publish - everything is already on GitHub.
    pause
    exit /b 0
)
git commit -m "%MSG%"
if errorlevel 1 goto :fail

echo.
echo [3/3] Pushing to GitHub...
git push
if errorlevel 1 goto :fail

echo.
echo ================================================
echo    PUBLISHED!
echo    The live game updates shortly after GitHub
echo    receives the push (CDNs re-fetch automatically).
echo ================================================
echo.
pause
exit /b 0

:fail
echo.
echo [ERROR] Publish failed - read the messages above.
pause
exit /b 1
