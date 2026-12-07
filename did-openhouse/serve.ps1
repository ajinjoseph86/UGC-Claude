# Tiny local web server for the Open House Mirror. Nothing leaves this computer.
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 8000
$types = @{ '.html'='text/html; charset=utf-8'; '.mjs'='text/javascript'; '.js'='text/javascript'; '.wasm'='application/wasm'; '.task'='application/octet-stream'; '.css'='text/css' }
$l = New-Object System.Net.HttpListener
$l.Prefixes.Add("http://localhost:$port/")
try { $l.Start() } catch { Write-Host "Port $port is busy - is the mirror already running? Opening it anyway."; Start-Process "http://localhost:$port/"; Start-Sleep 5; exit }
Start-Process "http://localhost:$port/"
Write-Host "Open House Mirror is running at http://localhost:$port"
Write-Host "Keep this window open. Close it to stop."
while ($l.IsListening) {
  $c = $l.GetContext()
  $p = [Uri]::UnescapeDataString($c.Request.Url.AbsolutePath.TrimStart('/'))
  if ($p -eq '') { $p = 'index.html' }
  $f = [IO.Path]::GetFullPath((Join-Path $root $p))
  if ($f.StartsWith($root) -and (Test-Path $f -PathType Leaf)) {
    $ext = [IO.Path]::GetExtension($f).ToLower()
    $c.Response.ContentType = $(if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' })
    $b = [IO.File]::ReadAllBytes($f); $c.Response.ContentLength64 = $b.Length
    try { $c.Response.OutputStream.Write($b, 0, $b.Length) } catch {}
  } else { $c.Response.StatusCode = 404 }
  $c.Response.Close()
}
