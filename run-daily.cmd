@echo off
REM pm-calibration daily run: snapshot -> settle -> report -> post -> verify -> publish
REM Safe to run more than once a day; the snapshot step is idempotent and the
REM ledger refuses to overwrite an existing record.
setlocal
cd /d "%~dp0"

set "NODE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE%" set "NODE=node"
set "CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe"

echo [1/6] snapshot
"%NODE%" src\snapshot.mjs
if errorlevel 1 goto :fail

echo [2/6] settle
"%NODE%" src\settle.mjs
if errorlevel 1 goto :fail

echo [3/6] report
"%NODE%" src\report.mjs
if errorlevel 1 goto :fail

echo [4/6] daily post
"%NODE%" src\daily-post.mjs
if errorlevel 1 goto :fail
if not exist "%CHROME%" (
  echo   Chrome not found - card.png skipped, card.html is still fresh
  goto :verify
)
"%CHROME%" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1600,900 --screenshot="%CD%\out\card.png" "file:///%CD:\=/%/out/card.html" >nul 2>&1
if exist "%CD%\out\card.png" echo   card.png rendered

REM The vertical three-part series for TikTok / carousel posts (1080x1920 @2x).
for %%N in (1 2 3) do (
  "%CHROME%" --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1080,1920 --screenshot="%CD%\out\card-%%N.png" "file:///%CD:\=/%/out/card-%%N.html" >nul 2>&1
)
if exist "%CD%\out\card-3.png" echo   card-1..3.png rendered

REM One tall image for X: the three cards stitched, so the post reads top to
REM bottom instead of being cropped into a grid of tiles.
powershell -NoProfile -ExecutionPolicy Bypass -File "src\stack.ps1" "%CD%" >nul 2>&1
if exist "%CD%\out\card-stack.png" echo   card-stack.png stitched

:verify
echo [5/6] verify
"%NODE%" verify-ledger.mjs
if errorlevel 1 goto :fail

REM Publishing is the point of the record: a chain that only exists on one disk
REM proves nothing. A push failure does not fail the run - the local ledger is
REM already written and will be published on the next successful run.
echo [6/6] publish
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
