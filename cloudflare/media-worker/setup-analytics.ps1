# Lets the admin dashboard show Cloudflare's own usage numbers (R2 storage, Class A / Class B, Worker requests).
# Needs a READ-ONLY Cloudflare API token with the permission "Account Analytics: Read" (see README).
# Run from this folder:  npm run analytics
# The token is typed hidden, checked with Cloudflare, and sent straight to the Worker's secrets. It is never shown or saved.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$accountId = (Read-Host 'Paste your Cloudflare Account ID (32 letters/numbers)').Trim()
if ($accountId -notmatch '^[0-9a-fA-F]{32}$') { Write-Host 'That is not an Account ID. Find it on dash.cloudflare.com (R2 overview page, right side: Account ID).' -ForegroundColor Red; exit 1 }

$secure = Read-Host 'Paste the analytics API token (it stays hidden)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto($pointer).Trim() } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
if (-not $token) { Write-Host 'No token entered.' -ForegroundColor Red; exit 1 }

try {
  $check = Invoke-RestMethod -Uri 'https://api.cloudflare.com/client/v4/user/tokens/verify' -Headers @{ Authorization = "Bearer $token" } -TimeoutSec 20
} catch {
  Write-Host 'Cloudflare did not accept this token. Create it again (Account Analytics: Read) and retry.' -ForegroundColor Red; exit 1
}
if (-not $check.success -or $check.result.status -ne 'active') { Write-Host 'This token is not active. Create a new one and retry.' -ForegroundColor Red; exit 1 }
Write-Host 'Token is active.' -ForegroundColor Green

$accountId | npx wrangler secret put CF_ACCOUNT_ID
if ($LASTEXITCODE -ne 0) { Write-Host "Couldn't save CF_ACCOUNT_ID" -ForegroundColor Red; exit 1 }
$token | npx wrangler secret put CF_ANALYTICS_TOKEN
if ($LASTEXITCODE -ne 0) { Write-Host "Couldn't save CF_ANALYTICS_TOKEN" -ForegroundColor Red; exit 1 }
$token = $null
Write-Host 'Done. Open your Worker address: it should show "analyticsSet":true. The admin dashboard now shows Cloudflare usage.' -ForegroundColor Green
