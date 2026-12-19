$ErrorActionPreference='Stop'
$inputFile=Join-Path $env:RUNNER_TEMP 'red-dawn-test-input.exe'
$target=Join-Path $env:RUNNER_TEMP 'red-dawn-win011-app'
$profile=Join-Path $env:RUNNER_TEMP 'red-dawn-win011-profile'
$evidence=Join-Path $env:RUNNER_TEMP 'red-dawn-public-evidence'
$exe=Join-Path $target 'Red Dawn.exe'
$asar=Join-Path $target 'resources/app.asar'
$app=$null
if ((Get-FileHash -Algorithm SHA256 $inputFile).Hash.ToLowerInvariant() -cne $env:EXPECTED_INSTALLER_SHA) { throw 'Installer verification failed before execution.' }
try {
  New-Item -ItemType Directory -Force $evidence | Out-Null
  $install=Start-Process -FilePath $inputFile -ArgumentList @('/S',"/D=$target") -PassThru
  if (!$install.WaitForExit(120000)) { Stop-Process -Id $install.Id -Force; throw 'Silent installation timed out.' }
  if ($install.ExitCode -ne 0 -or !(Test-Path $exe -PathType Leaf) -or !(Test-Path $asar -PathType Leaf)) { throw 'Silent installation failed or packaged app files were not found.' }
  $version=(Get-Item $exe).VersionInfo.ProductVersion
  if ($version -notmatch '^0\.1\.1(?:\.0)?$') { throw 'Unexpected version after installation.' }
  $launchArgs=@('--remote-debugging-address=127.0.0.1','--remote-debugging-port=18731',('--user-data-dir="{0}"' -f $profile),'--use-angle=swiftshader','--enable-unsafe-swiftshader')
  $app=Start-Process -FilePath $exe -WorkingDirectory $target -ArgumentList $launchArgs -PassThru
  & node ./qa-red-dawn/windows-smoke/gameplay.mjs $evidence 2>$null
  if ($LASTEXITCODE -ne 0) { throw 'Packaged game did not pass its desktop gameplay smoke.' }
  Add-Type -AssemblyName System.Drawing
  $image=[Drawing.Bitmap]::FromFile((Join-Path $evidence 'gameplay.png'))
  try {
    if ($image.Width -lt 400 -or $image.Height -lt 250) { throw 'Gameplay capture is too small.' }
    $colors=New-Object 'System.Collections.Generic.HashSet[int]'
    for($x=0;$x -lt $image.Width;$x+=19) {for($y=0;$y -lt $image.Height;$y+=17){[void]$colors.Add($image.GetPixel($x,$y).ToArgb())}}
    if ($colors.Count -lt 50) { throw 'Gameplay capture is blank or nearly uniform.' }
  } finally { $image.Dispose() }
  $app.Refresh()
  if ($app.HasExited) { throw 'The installed app exited during the screenshot.' }
  $report=Get-Content (Join-Path $evidence 'result.json') -Raw | ConvertFrom-Json
  [ordered]@{platform='Windows-hosted runner';osBuild=[Environment]::OSVersion.Version.Build;productVersion=$version;installerExit=$install.ExitCode;renderer='software WebGL';mainWindowObserved=($app.MainWindowHandle -ne 0);game=$report} | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $evidence 'result.json') -Encoding utf8
  Write-Host 'Native installation and playable in-app renderer smoke passed.'
} finally {
  if ($null -ne $app -and !$app.HasExited) { Stop-Process -Id $app.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item $target,$profile -Recurse -Force -ErrorAction SilentlyContinue
}
