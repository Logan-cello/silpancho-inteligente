$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
if (!(Test-Path '.env') -or !(Test-Path '.venv/Scripts/python.exe') -or !(Test-Path 'frontend/node_modules')) {
    throw 'Run scripts/setup.ps1 first.'
}
$password = ((Get-Content '.env' | Where-Object { $_ -match '^DEMO_PASSWORD=' }) -replace '^DEMO_PASSWORD=', '')
Write-Host 'Local demo only. Do not expose these servers to your network.'
Write-Host 'Bootstrap demo users: admin, cashier, kitchen, bar; individual V2 accounts use their own passwords.'
Write-Host "Initial local password (only if not rotated): $password"
Write-Host 'Frontend: http://127.0.0.1:5173 | API docs: http://127.0.0.1:8000/docs'
Write-Host 'Press Enter to stop both servers.'
$backend = $null
$frontend = $null
try {
    $backend = Start-Process -FilePath (Join-Path $root '.venv/Scripts/python.exe') -ArgumentList '-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', '8000' -WorkingDirectory $root -WindowStyle Hidden -PassThru
    $node = (Get-Command node -ErrorAction Stop).Source
    $frontend = Start-Process -FilePath $node -ArgumentList 'frontend/node_modules/vite/bin/vite.js', 'frontend', '--host', '127.0.0.1', '--port', '5173', '--strictPort' -WorkingDirectory $root -WindowStyle Hidden -PassThru
    Start-Sleep -Seconds 2
    if ($backend.HasExited -or $frontend.HasExited) { throw 'A server could not start. Check for occupied ports or invalid configuration.' }
    [void](Read-Host)
} finally {
    foreach ($process in @($backend, $frontend)) {
        if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
    }
}
