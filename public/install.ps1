# Sets up AnimationFarm on Windows with one command in PowerShell:
#
#   irm https://imagine-art.github.io/AnimationFarm/install.ps1 | iex
#
# It downloads the app and its own copy of Node.js into one folder and checks both. Then local/setup.mjs in the app puts
# a shortcut on the desktop and in the Start menu, starts the app, opens it and downloads the free writer. It needs no
# administrator. To take everything away again:  & "$env:LOCALAPPDATA\AnimationFarm\remove.cmd"

function Install-AnimationFarm {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue' # the progress bar of Windows PowerShell makes a download many times slower
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072 # TLS 1.2

  $version = 'v22.24.0'
  $release = if ($env:ANIMATIONFARM_FROM) { $env:ANIMATIONFARM_FROM } else { 'https://github.com/imagine-art/AnimationFarm/releases/latest/download' }
  $file = 'AnimationFarm-local.tar.gz'
  $place = if ($env:ANIMATIONFARM_HOME) { $env:ANIMATIONFARM_HOME } else { Join-Path $env:LOCALAPPDATA 'AnimationFarm' }
  # Keep the downloaded writer when upgrading an earlier one-command installation.
  $previous = Join-Path $env:LOCALAPPDATA 'CreativeFarmPedia'
  $destination = $null
  if (-not $env:ANIMATIONFARM_HOME -and -not (Test-Path -LiteralPath $place) -and
      (Test-Path -LiteralPath "$previous\node\$version\node.exe") -and
      (Test-Path -LiteralPath "$previous\app\local\setup.mjs") -and
      (Test-Path -LiteralPath "$previous\app\source\package.json") -and
      -not ((Get-Item -LiteralPath $previous).Attributes -band [IO.FileAttributes]::ReparsePoint) -and
      (Select-String -LiteralPath "$previous\app\source\package.json" -SimpleMatch '"name": "animationreelfarm"' -Quiet)) {
    $destination = $place
    $place = $previous
  }
  $sums = @{
    'win-x64'   = '4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366'
    'win-arm64' = '05f458a6f16a9f035b1ee8e007416892b081fc3e3ce89f8f60feba99a8efae61'
  }
  $system = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'win-arm64' } else { 'win-x64' }
  $tar = Join-Path $env:SystemRoot 'System32\tar.exe'
  if (-not (Test-Path $tar)) { throw 'This needs Windows 10 or newer.' }

  function Get-Checked($url, $to, $want) {
    Invoke-WebRequest -UseBasicParsing -Uri $url -OutFile $to
    # Get-FileHash is missing when Windows PowerShell was started from PowerShell 7, so this does it without.
    $sha = [Security.Cryptography.SHA256]::Create()
    $stream = [IO.File]::OpenRead($to)
    try { $sum = [BitConverter]::ToString($sha.ComputeHash($stream)) -replace '-', '' } finally { $stream.Dispose(); $sha.Dispose() }
    if ($sum -ne $want) { throw "The download of $url was damaged. Run the command again." }
  }
  function Expand($archive, $to, $only) {
    & $tar -xf $archive -C $to $only
    if ($LASTEXITCODE) { throw "Could not open $archive" }
  }

  Write-Host "`n  AnimationFarm`n"
  $new = Join-Path $place 'app.new'
  $app = Join-Path $place 'app'
  $node = Join-Path $place "node\$version\node.exe"
  if (Test-Path $new) { Remove-Item -Recurse -Force $new }
  New-Item -ItemType Directory -Force $new | Out-Null

  if (-not (Test-Path $node)) {
    Write-Host '  Getting Node.js, which runs the app'
    $name = "node-$version-$system"
    $zip = Join-Path $new 'node.zip'
    Get-Checked "https://nodejs.org/dist/$version/$name.zip" $zip $sums[$system]
    Expand $zip $new "$name/node.exe"
    New-Item -ItemType Directory -Force (Split-Path $node) | Out-Null
    Move-Item (Join-Path $new "$name\node.exe") $node
  }

  Write-Host '  Getting the app'
  $list = Join-Path $new 'SHA256SUMS'
  Invoke-WebRequest -UseBasicParsing -Uri "$release/SHA256SUMS" -OutFile $list
  $line = Get-Content $list | Where-Object { $_ -match "\s\*?$([regex]::Escape($file))$" } | Select-Object -First 1
  if (-not $line) { throw 'The list of checksums has no line for the app.' }
  $archive = Join-Path $new $file
  Get-Checked "$release/$file" $archive ($line -split '\s')[0]
  Expand $archive $new 'AnimationFarm'
  if (-not (Test-Path -LiteralPath "$new\AnimationFarm\local\setup.mjs")) { throw 'The app is incomplete. Run the command again.' }

  # An older version can still be running.
  $open = Join-Path $app 'local\open.mjs'
  if (Test-Path $open) { & $node $open --stop }
  if ($destination) {
    [IO.Directory]::Move($place, $destination)
    $place = $destination
    $app = Join-Path $place 'app'
    $new = Join-Path $place 'app.new'
    $node = Join-Path $place "node\$version\node.exe"
  }
  if (Test-Path $app) { Remove-Item -Recurse -Force $app }
  Move-Item (Join-Path $new 'AnimationFarm') $app
  Remove-Item -Recurse -Force $new
  $setup = Join-Path $app 'local\setup.mjs'
  # Only remove the runtime we installed. Leave a nonempty installation folder alone.
  $remove = @"
@echo off
cd /d "%TEMP%" || exit /b 1
"%~dp0node\$version\node.exe" "%~dp0app\local\setup.mjs" --remove || exit /b 1
del /q "%~dp0node\$version\node.exe"
if exist "%~dp0node\$version\node.exe" exit /b 1
rd "%~dp0node\$version" 2>nul
rd "%~dp0node" 2>nul
rem Leave the batch before deleting it. A folder with other files can stay.
(goto) 2>nul & del "%~f0" & rd "%~dp0." 2>nul || ver >nul
"@
  Set-Content -Encoding ascii -Path (Join-Path $place 'remove.cmd') -Value $remove
  $more = @()
  if ($env:ANIMATIONFARM_OPTIONS) { $more += $env:ANIMATIONFARM_OPTIONS -split ' ' }
  if ($destination) { $more += '--upgraded' }
  & $node $setup @more
}

Install-AnimationFarm
