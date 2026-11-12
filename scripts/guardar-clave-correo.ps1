# Guarda la contraseña del buzón (SMTP_PASS) en C:\dev\GGIS\.env sin mostrarla en pantalla
# y reinicia la app en Docker. Uso (desde PowerShell):
#   powershell -ExecutionPolicy Bypass -File C:\dev\GGIS\scripts\guardar-clave-correo.ps1

$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '..\.env' | Resolve-Path

$secure = Read-Host 'Contraseña del buzón lgonzalez@ggis.com.co (no se verá al escribir)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
if (-not $plain) { Write-Host 'No escribiste nada; no se cambió el archivo.'; exit 1 }

# Entre comillas simples el valor se toma literal (#, espacios, $...). Si trae comilla simple, dobles.
if ($plain.Contains("'")) { $value = '"' + $plain.Replace('\', '\\').Replace('"', '\"') + '"' }
else { $value = "'" + $plain + "'" }

$content = [IO.File]::ReadAllText($envFile)
$line = 'SMTP_PASS=' + $value
if ($content -match '(?m)^SMTP_PASS=.*$') {
  $content = [regex]::Replace($content, '(?m)^SMTP_PASS=.*$', { param($m) $line })
} else {
  $content = $content.TrimEnd() + "`n" + $line + "`n"
}
[IO.File]::WriteAllText($envFile, $content, (New-Object Text.UTF8Encoding $false))
$plain = $null
Write-Host 'Contraseña guardada en .env. Reiniciando la app...'

$env:PATH = "$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin;$env:PATH"
Push-Location (Split-Path $envFile)
try { docker compose up -d } finally { Pop-Location }
Write-Host 'Listo.'
