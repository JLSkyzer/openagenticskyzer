@echo off
REM Launcher de l'app Electron (openagent-desktop).
REM Prepare tout ce qu'il faut avant de lancer : dependances, puis interface (renderer) a jour.

setlocal
pushd "%~dp0electron" || (echo Dossier electron introuvable. & pause & exit /b 1)

REM 1. Dependances : installees seulement si le dossier manque.
if not exist "node_modules\electron" (
  echo [openagent] Installation des dependances...
  call npm install || goto :echec
)

REM 2. Interface : reconstruite si elle manque ou si une source est plus recente que le build.
powershell -NoProfile -Command "$d='renderer-dist\index.html'; if (-not (Test-Path $d)) { exit 1 }; $t=(Get-Item $d).LastWriteTime; $n=Get-ChildItem renderer-src -Recurse -File | Where-Object { $_.LastWriteTime -gt $t } | Select-Object -First 1; if ($n) { exit 1 } else { exit 0 }"
if errorlevel 1 (
  echo [openagent] Construction de l'interface...
  call npm run renderer:build || goto :echec
)

REM 3. Lancement.
call npm start %*
popd
endlocal
exit /b 0

:echec
echo.
echo [openagent] Echec de la preparation : voir le message ci-dessus.
popd
pause
endlocal
exit /b 1
