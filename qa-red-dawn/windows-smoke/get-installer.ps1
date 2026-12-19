$ErrorActionPreference='Stop'
$assetName='Red-Dawn-Setup-0.1.1-x64.exe'
$batch='qa-windows-011-input'
$repo=$env:GITHUB_REPOSITORY
if ($repo -cne 'Salarvand-Education/project-red-dawn') { throw 'Unapproved repository.' }
$inputFile=Join-Path $env:RUNNER_TEMP 'red-dawn-test-input.exe'
try {
  $raw=& gh api "/repos/$repo/releases?per_page=100" 2>$null
  if ($LASTEXITCODE) { throw 'Draft listing unavailable.' }
  $draft=@(($raw | ConvertFrom-Json -NoEnumerate) | Where-Object { $_.tag_name -ceq $batch -and $_.draft -eq $true })
  if ($draft.Count -ne 1 -or $null -ne $draft[0].published_at) { throw 'Exactly one unpublished matching draft is required.' }
  $asset=@($draft[0].assets | Where-Object { $_.name -ceq $assetName -and $_.size -eq 112470206 -and $_.state -eq 'uploaded' })
  if ($asset.Count -ne 1) { throw 'Matching private installer asset is missing.' }
  # curl follows the time-limited asset redirect without forwarding authorization to the new host.
  $endpoint="https://api.github.com/repos/$repo/releases/assets/$($asset[0].id)"
  & curl.exe -fLsS --retry 2 --max-time 120 -H "Authorization: Bearer $env:GH_TOKEN" -H 'Accept: application/octet-stream' -o $inputFile $endpoint 2>$null
  if ($LASTEXITCODE) { throw 'The private input could not be downloaded.' }
  if ((Get-Item $inputFile).Length -ne 112470206 -or (Get-FileHash -Algorithm SHA256 $inputFile).Hash.ToLowerInvariant() -cne $env:EXPECTED_INSTALLER_SHA) { throw 'Private installer hash or size mismatch.' }
} catch {
  Remove-Item $inputFile -Force -ErrorAction SilentlyContinue
  throw 'Private draft input verification failed; request a private operator review.'
}
Write-Host 'Private installer size and SHA-256 verified.'
