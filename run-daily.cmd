@echo off
REM pm-calibration daily run: snapshot -> settle -> report -> verify -> publish
REM Safe to run more than once a day; the snapshot step is idempotent and the
REM ledger refuses to overwrite an existing record.
setlocal
cd /d "%~dp0"

set "NODE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE%" set "NODE=node"

echo [1/5] snapshot
"%NODE%" src\snapshot.mjs
if errorlevel 1 goto :fail

echo [2/5] settle
"%NODE%" src\settle.mjs
if errorlevel 1 goto :fail

echo [3/5] report
"%NODE%" src\report.mjs
if errorlevel 1 goto :fail

echo [4/5] verify
"%NODE%" verify-ledger.mjs
if errorlevel 1 goto :fail

REM Publishing is the point of the record: a chain that only exists on one disk
REM proves nothing. A push failure does not fail the run - the local ledger is
REM already written and will be published on the next successful run.
echo [5/5] publish
git add -A >nul 2>&1
git diff --cached --quiet
if not errorlevel 1 (
  echo   nothing new to publish
  goto :done
)
git -c user.name="xuchuran" -c user.email="xuchuran@users.noreply.github.com" commit -q -m "Daily record update"
if errorlevel 1 (
  echo   commit failed - local record kept, nothing pushed
  goto :done
)
git push -q
if errorlevel 1 (
  echo   push failed - local record kept, will retry next run
  goto :done
)
echo   pushed

:done
echo.
echo done.
exit /b 0

:fail
echo.
echo FAILED - see the message above. The ledger was not modified past the failing step.
exit /b 1
