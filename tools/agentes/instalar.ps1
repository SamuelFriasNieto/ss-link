# Preparación de Windows para los agentes autónomos (ADR 0045, fase 0 de LEEME.md). Ejecútalo como administrador desde
# tu cuenta. Se puede repetir sin romper nada y no guarda ningún secreto: la contraseña de la cuenta solo se pide si hay
# que crearla, y nunca se escribe.
#   powershell -ExecutionPolicy Bypass -File tools\agentes\instalar.ps1 [-User ss-agente] [-Root C:\ss-agente] [-At 01:00]
#Requires -RunAsAdministrator
param(
  [string]$User = 'ss-agente',
  [string]$Root = 'C:\ss-agente',
  [string]$At = '01:00'
)

$ErrorActionPreference = 'Stop'
$taskName = 'ss-link agentes'

function Write-Step([string]$Text) { Write-Host "`n== $Text" -ForegroundColor Cyan }

# 1. La cuenta local estándar (sin administrador).
Write-Step "Cuenta $User"
if (Get-LocalUser -Name $User -ErrorAction SilentlyContinue) {
  Write-Host 'Ya existe.'
} else {
  $password = Read-Host "Contraseña para $User" -AsSecureString
  New-LocalUser -Name $User -Password $password -FullName 'Agente de ss-link' -Description 'Agentes autónomos de ss-link (ADR 0045)' -PasswordNeverExpires | Out-Null
  # Grupo «Usuarios» por su SID: el nombre cambia con el idioma de Windows.
  $users = (Get-LocalGroup -SID 'S-1-5-32-545').Name
  Add-LocalGroupMember -Group $users -Member $User
  Write-Host "Creada. Entra una vez en ella para que Windows cree su perfil."
}

# 2. Las carpetas. ss-agente puede modificar todo menos los recursos: las ROMs y partidas originales son de solo lectura.
Write-Step "Carpetas en $Root"
foreach ($dir in 'trabajo', 'logs', 'revisiones', 'recursos\roms', 'recursos\partidas') {
  New-Item -ItemType Directory -Force (Join-Path $Root $dir) | Out-Null
}
icacls $Root /grant "${User}:(OI)(CI)M" | Out-Null
icacls (Join-Path $Root 'recursos') /deny "${User}:(OI)(CI)(W,D,DC)" | Out-Null
Write-Host "Hecho. $User no puede escribir ni borrar en $(Join-Path $Root 'recursos')."

# 3. Exclusiones de Defender: el agente instala y compila mucho.
Write-Step 'Exclusiones de Defender'
$pnpmStore = Join-Path $env:SystemDrive "Users\$User\AppData\Local\pnpm"
foreach ($path in $Root, $pnpmStore) {
  if ((Get-MpPreference).ExclusionPath -contains $path) { Write-Host "Ya estaba: $path" }
  else { Add-MpPreference -ExclusionPath $path; Write-Host "Añadida: $path" }
}

# 4. Que el PC no se suspenda ni hiberne enchufado.
Write-Step 'Energía'
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
Write-Host 'El PC no se suspende ni hiberna enchufado.'

# 5. La tarea programada: en la cuenta ss-agente, solo con su sesión iniciada (Electron necesita escritorio).
Write-Step "Tarea programada «$taskName» a las $At"
$script = Join-Path $Root 'ss-link\tools\agentes\noche.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$script`" -Root `"$Root`""
$trigger = New-ScheduledTaskTrigger -Daily -At $At
$principal = New-ScheduledTaskPrincipal -UserId "$env:COMPUTERNAME\$User" -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -WakeToRun -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 10)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Write-Host 'Registrada. «Ejecutar solo cuando el usuario haya iniciado sesión»: deja abierta la sesión de ss-agente.'

Write-Step 'Siguiente'
Write-Host 'Sigue con los pasos de tools\agentes\LEEME.md dentro de la cuenta ss-agente.'
