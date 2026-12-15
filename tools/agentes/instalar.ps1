# Preparación del PC para los agentes autónomos (ADR 0045). Los agentes trabajan en la cuenta de Windows de Samuel, con su
# sesión de `gh` y de Claude Code: este script no necesita administrador, no guarda secretos y se puede repetir.
#   powershell -ExecutionPolicy Bypass -File tools\agentes\instalar.ps1 [-Root C:\ss-agente] [-At 01:00]
param(
  [string]$Root = 'C:\ss-agente',
  [string]$At = '01:00'
)

$ErrorActionPreference = 'Stop'
$taskName = 'ss-link agentes'
$repo = Join-Path $Root 'ss-link'

function Write-Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }
function Invoke-Native([string]$What, [scriptblock]$Command) {
  & $Command
  if ($LASTEXITCODE -ne 0) { throw "$What ha fallado (código $LASTEXITCODE)" }
}

# 1. Lo que tiene que haber ya en la cuenta: gh con sesión, Claude Code, Node 24 y pnpm.
Write-Step 'Programas y sesiones'
Invoke-Native 'gh auth status' { gh auth status | Out-Null }
Invoke-Native 'claude --version' { claude --version }
$node = (node --version)
if ([int]($node -replace '^v(\d+).*', '$1') -lt 24) { throw "Hace falta Node 24 o posterior, y es $node" }
Invoke-Native 'pnpm --version' { pnpm --version | Out-Null }
Write-Host "gh con sesión, Claude Code, Node $node y pnpm: bien."

# 2. Las carpetas.
Write-Step "Carpetas en $Root"
foreach ($dir in 'trabajo', 'logs', 'revisiones', 'recursos\roms', 'recursos\partidas') {
  New-Item -ItemType Directory -Force (Join-Path $Root $dir) | Out-Null
}
Write-Host 'Hecho.'

# 3. Un clon propio del repositorio, aparte del de desarrollo: noche.ps1 lo deja cada noche en origin/main.
Write-Step "Clon en $repo"
if (Test-Path (Join-Path $repo '.git')) {
  Write-Host 'Ya existe.'
} else {
  $origin = (git -C $PSScriptRoot remote get-url origin)
  Invoke-Native 'git clone' { git clone $origin $repo }
}
Push-Location $repo
try { Invoke-Native 'pnpm install' { pnpm install --frozen-lockfile } } finally { Pop-Location }

# 4. Las ROMs y partidas originales, de solo lectura. Es una protección ligera (el atributo se puede quitar): la regla
#    de verdad es que el agente trabaja siempre sobre copias.
Write-Step 'Recursos de solo lectura'
$files = Get-ChildItem -Recurse -File (Join-Path $Root 'recursos\roms'), (Join-Path $Root 'recursos\partidas')
foreach ($f in $files) { $f.IsReadOnly = $true }
Write-Host "$($files.Count) archivos marcados de solo lectura."

# 5. Que el PC no se suspenda ni hiberne enchufado.
Write-Step 'Energía'
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
Write-Host 'El PC no se suspende ni hiberna enchufado.'

# 6. La tarea programada, en esta cuenta y solo con la sesión iniciada (Electron necesita escritorio; puede estar bloqueada).
Write-Step "Tarea programada «$taskName» a las $At"
$script = Join-Path $repo 'tools\agentes\noche.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Root `"$Root`""
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 10)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Write-Host 'Registrada. Corre con la sesión iniciada, también bloqueada; no cierres la sesión por la noche.'

# 7. Opcional, solo con administrador: que Defender no analice lo que el agente instala y compila.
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
Write-Host "Copia las ROMs a $(Join-Path $Root 'recursos\roms') y las partidas de referencia a $(Join-Path $Root 'recursos\partidas'), y descríbelas en $(Join-Path $Root 'recursos\recursos.json') (ver tools\agentes\LEEME.md). Vuelve a ejecutar este script para marcarlas de solo lectura."
