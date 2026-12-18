@echo off
rem Installs the newest Sultan-with-AI zip from your Downloads folder over this copy.
rem Your password, favorites, logins and settings are kept: they are not stored in this folder.
cd /d "%~dp0"
echo Close Sultan before updating, then press a key.
pause
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$dl = $null; try { $dl = (New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path } catch { };" ^
  "if (-not $dl) { $dl = Join-Path $env:USERPROFILE 'Downloads' };" ^
  "$zip = Get-ChildItem -LiteralPath $dl -Filter 'Sultan-with-AI*.zip' | Sort-Object LastWriteTime -Descending | Select-Object -First 1;" ^
  "if (-not $zip) { Write-Host ('No Sultan-with-AI zip found in ' + $dl); exit 1 };" ^
  "Write-Host ('Updating from ' + $zip.FullName);" ^
  "$tmp = Join-Path $env:TEMP 'sultan-update';" ^
  "if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force };" ^
  "Expand-Archive -LiteralPath $zip.FullName -DestinationPath $tmp -Force;" ^
  "$src = Get-ChildItem -LiteralPath $tmp -Recurse -Filter 'package.json' | Where-Object { $_.FullName -notmatch 'node_modules' } | Select-Object -First 1;" ^
  "if (-not $src) { Write-Host 'That zip does not contain Sultan.'; exit 1 };" ^
  "$here = (Get-Location).Path;" ^
  "Get-ChildItem -LiteralPath $src.DirectoryName | Where-Object { $_.Name -ne 'Update Sultan.bat' } | ForEach-Object { Copy-Item -LiteralPath $_.FullName -Destination $here -Recurse -Force };" ^
  "Remove-Item -LiteralPath $tmp -Recurse -Force;" ^
  "Write-Host 'Files updated.'"
if errorlevel 1 (
  echo Update failed. Send Claude a photo of this window.
  pause
  exit /b 1
)
echo Checking Sultan's parts...
call npm install --no-audit --no-fund
echo.
echo Done. Starting Sultan...
call npm start
