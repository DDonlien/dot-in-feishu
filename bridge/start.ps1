param([ValidateSet('pair','check','run')][string]$Mode='run',[string]$AppId,[string]$Endpoint)
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$node = (Get-Command node.exe -CommandType Application).Source
$info = New-Object System.Diagnostics.ProcessStartInfo
$info.FileName = $node
$info.WorkingDirectory = $root
$info.Arguments = 'bridge.cjs'
if ($Mode -eq 'pair') {
  if ($AppId -cnotmatch '^cli_[a-z0-9]+$' -or $Endpoint -cnotmatch '^https://[a-z0-9.-]+/(?:api/event|feishu/webhook)$') { throw 'Invalid pair arguments' }
  $info.Arguments = "pair.cjs $AppId $Endpoint"
}
if ($Mode -eq 'check') { $info.Arguments = 'bridge.cjs --check' }
$info.UseShellExecute = $false
$info.RedirectStandardInput = $true
$info.CreateNoWindow = $true
$secret = Get-Content -LiteralPath (Join-Path $root 'feishu.dpapi') -Raw | ConvertTo-SecureString
$process = [System.Diagnostics.Process]::Start($info)
try {
  $process.StandardInput.Write((New-Object System.Net.NetworkCredential('', $secret)).Password)
} finally {
  $process.StandardInput.Close()
  $secret.Dispose()
}
$process.WaitForExit()
exit $process.ExitCode
