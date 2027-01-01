# Ensaya en GitHub Actions lo que hará el PC de un amigo: instalar, actualizar desde la versión publicada, abrir y
# desinstalar (ADR 0017). Si una actualización saliera rota, las apps instaladas no podrían recibir el arreglo.
# Instala la app de verdad, así que no se ejecuta fuera de la integración continua.
param(
  [Parameter(Mandatory)][string]$New,      # carpeta con el instalador y los paquetes nuevos
  [Parameter(Mandatory)][string]$Version,
  [string]$Previous                        # carpeta con el instalador de la versión publicada; vacía si no hay
)
$ErrorActionPreference = 'Stop'
if (-not $env:CI) { throw 'Esto instala y desinstala ss-link: solo se ejecuta en la integración continua.' }

$install = Join-Path $env:LOCALAPPDATA 'sslink'
$update = Join-Path $install 'Update.exe'
$exe = Join-Path $install "app-$Version\ss-link.exe"

function Wait-Until([string]$What, [scriptblock]$Condition, [int]$Seconds = 90) {
  $end = (Get-Date).AddSeconds($Seconds)
  while (-not (& $Condition)) {
    if ((Get-Date) -gt $end) {
      Get-ChildItem $install, "$env:LOCALAPPDATA\SquirrelTemp" -Filter *.log -ErrorAction SilentlyContinue | ForEach-Object { "== $($_.Name)"; Get-Content $_.FullName -Tail 40 } | Out-Host
      throw "No ha pasado a tiempo: $What"
    }
    Start-Sleep -Milliseconds 500
  }
  Write-Host "ok: $What"
}

$setup = if ($Previous) { Join-Path $Previous 'ss-link-Setup.exe' } else { Join-Path $New 'ss-link-Setup.exe' }
Start-Process $setup -ArgumentList '--silent'
Wait-Until "se instala ($setup)" { (Test-Path $update) -and (Get-ChildItem $install -Directory -Filter 'app-*') -and (Test-Path (Join-Path $install 'packages\RELEASES')) }
Wait-Until 'el instalador termina' { -not (Get-Process 'ss-link-Setup', 'Update', 'ss-link' -ErrorAction SilentlyContinue) }

if ($Previous) {
  Start-Process $update -ArgumentList "--update=$New"
  Wait-Until "se actualiza a la $Version" { Test-Path $exe }
  Wait-Until 'la actualización termina' { -not (Get-Process 'Update', 'ss-link' -ErrorAction SilentlyContinue) }
}
if (-not (Test-Path $exe)) { throw "No está instalada la $Version" }

$shot = Join-Path $env:RUNNER_TEMP 'instalada.png'
Start-Process $exe -ArgumentList "--data-dir=$(Join-Path $env:RUNNER_TEMP 'datos')", "--screenshot=$shot", '--after=5000'
Wait-Until 'la app instalada abre y carga la interfaz' { (Test-Path "$shot.txt") -and (Get-Content "$shot.txt" -Raw -Encoding UTF8) -match 'Empieza a jugar|Start playing|Começar a jogar|Commencez à jouer' }
Wait-Until 'la app se cierra' { -not (Get-Process 'ss-link' -ErrorAction SilentlyContinue) }

Start-Process $update -ArgumentList '--uninstall'
Wait-Until 'se desinstala' { -not (Test-Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\sslink') }
