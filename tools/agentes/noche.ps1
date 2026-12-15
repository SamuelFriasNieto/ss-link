# Una noche de agentes autónomos (ADR 0045). La lanza el Programador de tareas en la cuenta ss-agente (ver LEEME.md).
# Deja el clon en origin/main, para que el orquestador que corre sea siempre el que se unió a main, y lo arranca.
param([string]$Root = 'C:\ss-agente')

$ErrorActionPreference = 'Stop'
$repo = Join-Path $Root 'ss-link'
$logs = Join-Path $Root 'logs'
New-Item -ItemType Directory -Force $logs | Out-Null
Start-Transcript -Path (Join-Path $logs ('{0:yyyy-MM-dd}-noche.log' -f (Get-Date))) -Append | Out-Null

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
  pnpm --filter '@ss-link/tools' agentes
  $code = $LASTEXITCODE
} catch {
  Write-Output "La noche no ha podido empezar: $_"
  $code = 1
} finally {
  Stop-Transcript | Out-Null
}
exit $code
