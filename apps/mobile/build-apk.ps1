# Builds the Android app file (APK) for testing.
#
# Windows tools stop at paths of 260 letters, and this project sits deeper than
# that once its packages are added. So the app is copied to a short folder and
# built there; nothing in the project itself is changed.
param([string]$Work = "$env:USERPROFILE\kmo-app")
$ErrorActionPreference = "Stop"
$repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$app = "$Work\apps\mobile"

function Copy-Part($from, $to, $skip) {
  robocopy $from $to /MIR /XD $skip /NFL /NDL /NJH /NJS /NP /R:1 /W:1 | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Could not copy $from" }
}
function Assert-Done($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed" } }

New-Item -ItemType Directory -Force $Work | Out-Null
Copy-Part "$repo\apps\mobile" $app @("node_modules", "android", "ios", ".expo", "dist")
Copy-Part "$repo\packages\shared" "$Work\packages\shared" @("node_modules")
foreach ($f in "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml") { Copy-Item "$repo\$f" $Work -Force }
Set-Content "$Work\.npmrc" "node-linker=hoisted" -Encoding ascii

# Android Studio's own Java and tools: what Windows is set to is often old or wrong
$jbr = "$env:ProgramFiles\Android\Android Studio\jbr"
if (Test-Path $jbr) { $env:JAVA_HOME = $jbr }
$sdk = "$env:LOCALAPPDATA\Android\Sdk"
if (Test-Path "$sdk\platform-tools") { $env:ANDROID_HOME = $sdk; $env:ANDROID_SDK_ROOT = $sdk }
$env:NODE_ENV = $null

Push-Location $Work
try {
  pnpm install --filter "@kmo/mobile..." --frozen-lockfile --prefer-offline --config.node-linker=hoisted
  Assert-Done "Package install"
  Set-Location $app
  npx expo prebuild --platform android --no-install
  Assert-Done "Android project"
  $env:NODE_ENV = "production"
  Set-Location "$app\android"
  # The app's own native files go in a short folder, and long file names are shortened
  $gradle = "$app\android\app\build.gradle"
  if (-not (Select-String -Path $gradle -Pattern "buildStagingDirectory" -Quiet)) {
    Add-Content $gradle "`nandroid { externalNativeBuild { cmake { buildStagingDirectory '$($Work.Replace('\', '/'))/c' } } }" -Encoding ascii
  }
  # arm64 covers the phones sold in the last several years and keeps the file small
  .\gradlew.bat assembleRelease "-PreactNativeArchitectures=arm64-v8a" "-Pexpo.android.cmakeObjectPathMax=235" --console=plain
  Assert-Done "Build"
} finally { Pop-Location }
$apk = "$app\android\app\build\outputs\apk\release\app-release.apk"
"APK: $apk ({0:N0} MB)" -f ((Get-Item $apk).Length / 1MB)
