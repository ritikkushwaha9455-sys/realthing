# Connects the website to the media Worker by writing two lines in the website's .env:
#   VITE_MEDIA_WORKER_URL=<your Worker address>
#   VITE_MEDIA_UPLOADS=r2            (new uploads go to Cloudflare R2)
# Run from this folder:  npm run connect        Switch uploads back to Supabase:  npm run uploads:off
param([switch]$Off)
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '..\..\.env'
if (-not (Test-Path $envFile)) { Write-Host "Couldn't find the .env file at $envFile" -ForegroundColor Red; exit 1 }
$envFile = (Resolve-Path $envFile).Path
# Write UTF-8 without a BOM (a BOM would hide the first setting from the website build).
function Save-Env { [System.IO.File]::WriteAllLines($envFile, [string[]]$lines) }
$lines = New-Object 'System.Collections.Generic.List[string]'
foreach ($line in @(Get-Content $envFile)) { $lines.Add([string]$line) }

function Set-EnvLine($name, $value) {
  $index = -1
  for ($i = 0; $i -lt $lines.Count; $i++) { if ($lines[$i] -match "^\s*$name\s*=") { $index = $i } }
  if ($index -ge 0) { $lines[$index] = "$name=$value" } else { $lines.Add("$name=$value") }
}

if ($Off) {
  Set-EnvLine 'VITE_MEDIA_UPLOADS' 'supabase'
  Save-Env
  Write-Host 'New uploads will go to Supabase Storage again (files already in R2 keep working).' -ForegroundColor Yellow
  Write-Host 'Now publish it: cd ..\..  then  npm run deploy' -ForegroundColor Yellow
  exit 0
}

$url = (Read-Host 'Paste your Worker address (like https://realfeed-media.NAME.workers.dev)').Trim().TrimEnd('/')
if ($url -notmatch '^https://[a-z0-9.-]+\.workers\.dev$' -and $url -notmatch '^https://[a-z0-9.-]+\.[a-z]{2,}$') {
  Write-Host "That doesn't look like a Worker address. It should start with https:// and end with .workers.dev" -ForegroundColor Red; exit 1
}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
try {
  $health = Invoke-RestMethod -Uri "$url/" -TimeoutSec 15
} catch {
  Write-Host "Couldn't open $url - check the address (npm run deploy prints it)." -ForegroundColor Red; exit 1
}
if (-not $health.ok -or -not $health.bucketConnected -or -not $health.secretsSet) {
  Write-Host "The Worker answered, but setup isn't complete: bucketConnected=$($health.bucketConnected), secretsSet=$($health.secretsSet). Run npm run setup, then try again." -ForegroundColor Red; exit 1
}
Set-EnvLine 'VITE_MEDIA_WORKER_URL' $url
Set-EnvLine 'VITE_MEDIA_UPLOADS' 'r2'
Save-Env
Write-Host "Connected: new uploads will go to Cloudflare R2 through $url" -ForegroundColor Green
Write-Host 'Try it on your computer first: cd ..\..  then  npm run dev   (or publish: npm run deploy)' -ForegroundColor Green
