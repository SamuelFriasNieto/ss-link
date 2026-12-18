# Preparación del PC para los agentes autónomos (ADR 0045). Los agentes trabajan en la cuenta de Windows de Samuel, con su
# sesión de `gh` y de Claude Code: este script no necesita administrador, no guarda secretos y se puede repetir.
#   powershell -ExecutionPolicy Bypass -File tools\agentes\instalar.ps1 [-Root C:\ss-agente]
param(
  [string]$Root = 'C:\ss-agente'
)

$ErrorActionPreference = 'Stop'
$taskName = 'ss-link agentes'
$repo = Join-Path $Root 'ss-link'

function Write-Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }
function Invoke-Native([string]$What, [scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "$What ha fallado (código $LASTEXITCODE)" }
}

# 1. Lo que tiene que haber ya en la cuenta: gh con sesión, Claude Code o Codex, Node 24 y pnpm.
Write-Step 'Programas y sesiones'
Invoke-Native 'gh auth status' { gh auth status --hostname github.com | Out-Null }
if (Get-Command claude -ErrorAction SilentlyContinue) {
  Invoke-Native 'claude --version' { claude --version }
} else {
  Invoke-Native 'codex login status' { codex login status }
}
$node = (node --version)
if ([int]($node -replace '^v(\d+).*', '$1') -lt 24) { throw "Hace falta Node 24 o posterior, y es $node" }
Invoke-Native 'pnpm --version' { pnpm --version | Out-Null }
Write-Host "gh con sesión, Claude Code o Codex, Node $node y pnpm: bien."

# 2. Las carpetas.
Write-Step "Carpetas en $Root"
foreach ($dir in 'trabajo', 'logs', 'revisiones', 'recursos\roms', 'recursos\partidas') {
  New-Item -ItemType Directory -Force (Join-Path $Root $dir) | Out-Null
}
Write-Host 'Hecho.'

# 3. Un clon propio del repositorio, aparte del de desarrollo: lanzar.ps1 lo deja en origin/main cada vez.
Write-Step "Clon en $repo"
if (Test-Path (Join-Path $repo '.git')) {
  Write-Host 'Ya existe.'
} else {
  $origin = (git -C $PSScriptRoot remote get-url origin)
  Invoke-Native 'git clone' { git clone $origin $repo }
}
Push-Location $repo
try { Invoke-Native 'pnpm install' { pnpm install --frozen-lockfile } } finally { Pop-Location }

# Las ROMs y partidas originales no se marcan de solo lectura: el atributo viaja con cada copia, y la app no podría
# guardar en las copias con las que prueba el agente. Las protege la regla de trabajar siempre sobre copias.

# 4. Que el PC no se suspenda ni hiberne enchufado.
Write-Step 'Energía'
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
Write-Host 'El PC no se suspende ni hiberna enchufado.'

# 5. Nada programado: los agentes se lanzan a mano con lanzar.ps1. Si quedó la tarea de una versión anterior, se quita.
Write-Step 'Tarea programada'
if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
  Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
  Write-Host "Quitada la tarea «$taskName»: los agentes se lanzan a mano."
} else {
  Write-Host 'No hay ninguna: los agentes se lanzan a mano.'
}

# 6. Opcional, solo con administrador: que Defender no analice lo que el agente instala y compila.
Write-Step 'Exclusiones de Defender'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($admin) {
  foreach ($path in $Root, (Join-Path $env:LOCALAPPDATA 'pnpm')) {
    if ((Get-MpPreference).ExclusionPath -contains $path) { Write-Host "Ya estaba: $path" }
    else { Add-MpPreference -ExclusionPath $path; Write-Host "Añadida: $path" }
  }
} else {
  Write-Host 'Sin administrador: se omite. Solo hace la noche algo más lenta.'
}

Write-Step 'Siguiente'
Write-Host "Para lanzarlos: powershell -ExecutionPolicy Bypass -File $(Join-Path $repo 'tools\agentes\lanzar.ps1')"
Write-Host "Copia las ROMs a $(Join-Path $Root 'recursos\roms') y las partidas de referencia a $(Join-Path $Root 'recursos\partidas'), y descríbelas en $(Join-Path $Root 'recursos\recursos.json') (ver tools\agentes\LEEME.md)."
