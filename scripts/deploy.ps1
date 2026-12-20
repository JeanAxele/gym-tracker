# Deploy from the PC: runs scripts/deploy.sh on the alwaysdata server over SSH
# (key auth: ~/.ssh/id_ed25519). Usage: powershell -File scripts/deploy.ps1
# Push to GitHub first: the server pulls origin/main.

$ErrorActionPreference = 'Stop'
$hostName = 'gymtracker@ssh-gymtracker.alwaysdata.net'
$remote = '.gym-tracker-deploy.sh'
$script = Join-Path $PSScriptRoot 'deploy.sh'

# scp copies the bytes as-is (a PowerShell pipe would add a BOM and CRLF).
# Run with stdin closed so npm/pip cannot read from it.
scp -q -o BatchMode=yes $script "${hostName}:$remote"
if ($LASTEXITCODE -ne 0) { throw "Upload failed (exit $LASTEXITCODE)" }
ssh -o BatchMode=yes $hostName "sed -i 's/\r$//' $remote && bash $remote < /dev/null"
if ($LASTEXITCODE -ne 0) { throw "Deploy failed (exit $LASTEXITCODE)" }
