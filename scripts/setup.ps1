$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
Set-Location $root
if (!(Test-Path '.venv/Scripts/python.exe')) {
    python -m venv .venv
    if ($LASTEXITCODE -ne 0) { throw 'Python environment creation failed.' }
}
& '.venv/Scripts/python.exe' -m pip install -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Backend dependency installation failed.' }
npm --prefix frontend ci
if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
if (!(Test-Path '.env')) {
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $bytes = New-Object byte[] 32
    $rng.GetBytes($bytes)
    $secret = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
    $rng.GetBytes($bytes)
    $password = [Convert]::ToBase64String($bytes)
    $rng.Dispose()
    $content = "JWT_SECRET=$secret`nDEMO_PASSWORD=$password`nGROQ_API_KEY=`nGROQ_MODEL=openai/gpt-oss-20b`n"
    [IO.File]::WriteAllText((Join-Path $root '.env'), $content, (New-Object Text.UTF8Encoding $false))
    Write-Host 'Created a local .env with randomly generated credentials. Never share this file.'
}
Write-Host 'Setup complete. Run scripts/start.ps1.'
