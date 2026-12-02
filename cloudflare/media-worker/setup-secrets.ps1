# Sets the Worker's three secrets on Cloudflare (run once, AFTER the first npm run deploy, from this folder):  npm run setup
#  - SUPABASE_URL and SUPABASE_ANON_KEY are copied from the website's .env (the same public values the site already uses)
#  - MEDIA_SIGNING_KEY is a new random key, created here and sent straight to Cloudflare (never shown, never saved)
$ErrorActionPreference = 'Stop'
$envFile = Join-Path $PSScriptRoot '..\..\.env'
if (-not (Test-Path $envFile)) { Write-Host "Couldn't find the .env file at $envFile" -ForegroundColor Red; exit 1 }
$values = @{}
foreach ($line in Get-Content $envFile) {
  if ($line -match '^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$') { $values[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
}
$url = $values['VITE_SUPABASE_URL']; $key = $values['VITE_SUPABASE_ANON_KEY']
if (-not $url -or -not $key) { Write-Host '.env needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY' -ForegroundColor Red; exit 1 }

function Set-WorkerSecret($name, $value) {
  $value | npx wrangler secret put $name
  if ($LASTEXITCODE -ne 0) { Write-Host "Couldn't save $name" -ForegroundColor Red; exit 1 }
  Write-Host "Saved $name" -ForegroundColor Green
}
Set-WorkerSecret 'SUPABASE_URL' $url
Set-WorkerSecret 'SUPABASE_ANON_KEY' $key
if ($args -contains '--keep-signing-key') {
  Write-Host 'Kept the existing MEDIA_SIGNING_KEY' -ForegroundColor Yellow
} else {
  $bytes = New-Object byte[] 48
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  Set-WorkerSecret 'MEDIA_SIGNING_KEY' ([Convert]::ToBase64String($bytes))
}
Write-Host 'All secrets are set. Open your Worker address in the browser: it should show "secretsSet":true. Next: npm run connect' -ForegroundColor Green
