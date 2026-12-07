# Tiny local web server for the Open House Mirror. Nothing leaves this computer.
#   serve.ps1                               serve this folder and open it in the normal browser
#   serve.ps1 -Kiosk [-Options "model=full"] fullscreen kiosk browser (camera + sound pre-allowed) that is restarted
#                                           automatically if it freezes, crashes or gets closed. Ctrl+Q in the mirror quits.
param([switch]$Kiosk, [string]$Options = '')
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $Options -and $env:MIRROR_OPTIONS) { $Options = $env:MIRROR_OPTIONS }   # set by START KIOSK (Windows).bat
$port = 8000
$types = @{ '.html'='text/html; charset=utf-8'; '.mjs'='text/javascript'; '.js'='text/javascript'; '.wasm'='application/wasm'; '.task'='application/octet-stream'; '.css'='text/css' }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$port/")
try { $l.Start() } catch { Write-Host "Port $port is busy - is the mirror already running? Close the other black window first."; Start-Sleep 8; exit }

$profileDir = Join-Path $env:TEMP 'OpenHouseMirrorProfile'
$script:lastPing = Get-Date
$script:quit = $false
$restarts = 0

function Find-Browser {
  $list = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
            "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
            "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe")
  foreach ($c in $list) { if ($c -and (Test-Path $c)) { return $c } }
  return $null
}
function Get-MirrorProcs { @(Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*OpenHouseMirrorProfile*' }) }
function Stop-Mirror { Get-MirrorProcs | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } }
function Start-Mirror {
  Stop-Mirror; Start-Sleep 2
  $u = "http://localhost:$port/?autostart=1&kiosk=1"; if ($Options) { $u += "&$Options" }
  $a = @('--kiosk', "--user-data-dir=`"$profileDir`"", '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream',
         '--no-first-run', '--no-default-browser-check', '--disable-session-crashed-bubble', '--disable-infobars', '--noerrdialogs',
         '--disable-features=Translate', '--overscroll-history-navigation=0', $u)
  Start-Process -FilePath $script:browser -ArgumentList $a | Out-Null
  $script:lastPing = (Get-Date).AddSeconds(60)   # give the browser and the AI model a minute to start
}

if ($Kiosk) {
  $script:browser = Find-Browser
  if (-not $script:browser) { Write-Host 'Could not find Google Chrome or Microsoft Edge. Please install Chrome.'; Start-Sleep 15; $l.Stop(); exit }
  Write-Host "Open House Mirror KIOSK is running ($([IO.Path]::GetFileName($script:browser)))."
  Write-Host 'It restarts the browser by itself if it freezes or closes.'
  Write-Host 'To stop: press Ctrl+Q in the mirror (or close this window, then press Alt+F4 on the mirror).'
  Start-Mirror
} else {
  Start-Process "http://localhost:$port/"
  Write-Host "Open House Mirror is running at http://localhost:$port"
  Write-Host 'Keep this window open. Close it to stop.'
}

$task = $l.GetContextAsync()
$nextCheck = Get-Date
while ($l.IsListening -and -not $script:quit) {
  if ($task.Wait(500)) {
    $c = $task.Result; $task = $l.GetContextAsync()
    $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath.TrimStart('/'))
    if ($p -eq 'ping') { $script:lastPing = Get-Date; $c.Response.StatusCode = 204 }
    elseif ($p -eq 'quit') { $script:quit = $true; $c.Response.StatusCode = 204 }
    else {
      if ($p -eq '') { $p = 'index.html' }
      $f = [IO.Path]::GetFullPath((Join-Path $root $p))
      if ($f.StartsWith($root) -and (Test-Path $f -PathType Leaf)) {
        $ext = [IO.Path]::GetExtension($f).ToLower()
        $c.Response.ContentType = $(if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' })
        $b = [IO.File]::ReadAllBytes($f); $c.Response.ContentLength64 = $b.Length
        try { $c.Response.OutputStream.Write($b, 0, $b.Length) } catch {}
      } else { $c.Response.StatusCode = 404 }
    }
    try { $c.Response.Close() } catch {}
  }
  # watchdog: restart the kiosk browser if it was closed/crashed, or the page stopped saying "I'm alive"
  if ($Kiosk -and (Get-Date) -ge $nextCheck) {
    $nextCheck = (Get-Date).AddSeconds(3)
    $why = $null
    if ((Get-MirrorProcs).Count -eq 0) { $why = 'closed or crashed' }
    elseif (((Get-Date) - $script:lastPing).TotalSeconds -gt 30) { $why = 'stopped responding' }
    if ($why) { $restarts++; Write-Host "$(Get-Date -Format HH:mm:ss) browser $why -> restarting (restart #$restarts)"; Start-Mirror }
  }
}
if ($Kiosk) { Write-Host 'Stopping.'; Stop-Mirror }
$l.Stop()
