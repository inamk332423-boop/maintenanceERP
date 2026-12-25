# Creates YOUR release signing key once. Run in PowerShell from the mobile folder:  .\make-release-key.ps1
# You type the passwords; they are never shown or stored anywhere except keystore.properties on this computer.
$ErrorActionPreference = 'Stop'
if (Test-Path .\keystore.properties) { Write-Host 'keystore.properties already exists. Delete it only if you really want a NEW key (apps signed with the old key cannot be updated by the new one).'; exit 1 }
$company = Read-Host 'Company name for the certificate (e.g. Your Company Ltd)'
$p1 = Read-Host 'Choose a key password (at least 8 characters)' -AsSecureString
$p2 = Read-Host 'Repeat it' -AsSecureString
$a = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p1))
$b = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($p2))
if ($a -ne $b -or $a.Length -lt 8) { Write-Host 'Passwords differ or are too short.'; exit 1 }
keytool -genkeypair -v -keystore servicepro-release.jks -alias servicepro -keyalg RSA -keysize 2048 -validity 10000 -storepass $a -keypass $a -dname "CN=$company, O=$company, C=SA"
if ($LASTEXITCODE -ne 0) { exit 1 }
@"
storeFile=servicepro-release.jks
storePassword=$a
keyAlias=servicepro
keyPassword=$a
"@ | Set-Content -Encoding ASCII keystore.properties
Write-Host ''
Write-Host 'Done. BACK UP servicepro-release.jks and keystore.properties to a safe place outside this computer.'
Write-Host 'If you lose them you can never publish an update to phones that already have the app.'
