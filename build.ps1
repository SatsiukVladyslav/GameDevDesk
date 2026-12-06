param([string]$Destination = (Join-Path $PSScriptRoot 'releases\0.9.1\win-x64'))
$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot 'ui')
try {
    npm.cmd ci
    if ($LASTEXITCODE) { throw 'npm ci failed' }
    npm.cmd run build
    if ($LASTEXITCODE) { throw 'UI build failed' }
} finally { Pop-Location }
dotnet publish (Join-Path $PSScriptRoot 'src\LevelDesk\LevelDesk.csproj') -c Release -r win-x64 --self-contained false -o $Destination
if ($LASTEXITCODE) { throw 'Windows publish failed' }
