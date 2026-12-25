# Builds the signed release APK:  .\build-release.ps1   (run make-release-key.ps1 first)
$ErrorActionPreference = 'Stop'
if (-not (Test-Path .\keystore.properties)) { Write-Host 'Run .\make-release-key.ps1 first.'; exit 1 }
Push-Location (Join-Path $PSScriptRoot 'android')
.\gradlew.bat assembleRelease --no-daemon -q
if ($LASTEXITCODE -ne 0) { Pop-Location; exit 1 }
Pop-Location
New-Item -ItemType Directory -Force release | Out-Null
Copy-Item android\app\build\outputs\apk\release\app-release.apk release\ServicePro-release.apk -Force
Write-Host 'Built: mobile\release\ServicePro-release.apk'
