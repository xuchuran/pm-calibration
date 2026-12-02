@echo off
REM pm-calibration daily run: snapshot -> settle -> report -> verify
REM Safe to run more than once a day; the snapshot step is idempotent and the
REM ledger refuses to overwrite an existing record.
setlocal
cd /d "%~dp0"

set "NODE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE%" set "NODE=node"

echo [1/4] snapshot
"%NODE%" src\snapshot.mjs
if errorlevel 1 goto :fail

echo [2/4] settle
"%NODE%" src\settle.mjs
if errorlevel 1 goto :fail

echo [3/4] report
"%NODE%" src\report.mjs
if errorlevel 1 goto :fail

echo [4/4] verify
"%NODE%" verify-ledger.mjs
if errorlevel 1 goto :fail

echo.
echo done.
exit /b 0

:fail
echo.
echo FAILED - see the message above. The ledger was not modified past the failing step.
exit /b 1
