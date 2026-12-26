# Unified Eugene Plexus verification wrapper for Windows PowerShell 5.1+.
# Clears EUGENE_PLEXUS_* environment variables and forwards all arguments to
# scripts/verify.py using the workspace virtualenv interpreter.
$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Get-ChildItem Env:EUGENE_PLEXUS_* -ErrorAction SilentlyContinue | Remove-Item -ErrorAction SilentlyContinue

$venvPython = Join-Path $repoRoot '.venv\Scripts\python.exe'
if (-not (Test-Path $venvPython)) {
    throw "Workspace virtualenv not found at $venvPython. Run 'uv sync --locked --dev' first."
}

& $venvPython (Join-Path $repoRoot 'scripts\verify.py') @args
exit $LASTEXITCODE
