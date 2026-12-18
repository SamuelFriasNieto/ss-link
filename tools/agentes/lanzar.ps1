# Lanza a mano los agentes autónomos (ADR 0045). Deja el clon de C:\ss-agente en origin/main, para que el orquestador que
# corre sea siempre el que se unió a main, y lo arranca. Trabaja hasta que no quedan tickets o llega al tope.
#   powershell -ExecutionPolicy Bypass -File C:\ss-agente\ss-link\tools\agentes\lanzar.ps1 [-UnTicket <n>] [-Simular]
param(
  [string]$Root = 'C:\ss-agente',
  [int]$UnTicket = 0,
  [ValidateSet('claude', 'codex')][string]$Proveedor,
  [ValidateRange(1, 2147483647)][int]$Paralelo,
  [switch]$Simular
)

$ErrorActionPreference = 'Stop'
$repo = Join-Path $Root 'ss-link'
$logs = Join-Path $Root 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
Start-Transcript -Path (Join-Path $logs ('{0:yyyy-MM-dd}-lanzar.log' -f (Get-Date))) -Append | Out-Null

function Invoke-Step([string]$What, [scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "$What ha fallado (código $LASTEXITCODE)" }
}

try {
  Set-Location $repo
  Invoke-Step 'git fetch' { git fetch origin --prune }
  # Sin tocar los worktrees de C:\ss-agente\trabajo: el orquestador los recoge al arrancar.
  Invoke-Step 'git checkout' { git checkout --detach origin/main }
  Invoke-Step 'pnpm install' { pnpm install --frozen-lockfile }
  $env:SS_LINK_AGENTE_CONFIG = Join-Path $Root 'config.json'
  if ($Proveedor) { $env:SS_LINK_PROVEEDOR = $Proveedor }
  if ($Paralelo) { $env:SS_LINK_PARALELO = $Paralelo }
  $options = @()
  if ($UnTicket -gt 0) { $options += "--un-ticket=$UnTicket" }
  if ($Simular) { $options += '--simular' }
  pnpm --filter '@ss-link/tools' agentes -- @options
  $code = $LASTEXITCODE
} catch {
  Write-Output "Los agentes no han podido empezar: $_"
  $code = 1
} finally {
  Stop-Transcript | Out-Null
}
exit $code
