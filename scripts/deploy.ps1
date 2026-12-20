# Deploy from the PC: runs scripts/deploy.sh on the alwaysdata server over SSH
# (key auth: ~/.ssh/id_ed25519). Usage: powershell -File scripts/deploy.ps1
# Push to GitHub first: the server pulls origin/main.

$ErrorActionPreference = 'Stop'
$hostName = 'gymtracker@ssh-gymtracker.alwaysdata.net'
$remote = '~/.gym-tracker-deploy.sh'
$script = Join-Path $PSScriptRoot 'deploy.sh'

# Upload the local copy (LF endings), then run it with stdin closed so npm/pip
# cannot swallow script text.
$body = (Get-Content -Raw $script) -replace "`r`n", "`n"
$body | ssh -o BatchMode=yes $hostName "cat > $remote"
if ($LASTEXITCODE -ne 0) { throw "Upload failed (exit $LASTEXITCODE)" }
ssh -o BatchMode=yes $hostName "bash $remote < /dev/null"
if ($LASTEXITCODE -ne 0) { throw "Deploy failed (exit $LASTEXITCODE)" }
