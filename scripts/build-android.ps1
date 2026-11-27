# AURA - Android APK Build & Packaging Script
param(
    [ValidateSet("release", "debug")]
    [string]$BuildType = "release",
    [ValidateSet("aarch64", "armv7", "x86_64", "i686")]
    [string]$TargetArch = "aarch64"
)

$ErrorActionPreference = "Stop"

function Resolve-KeytoolPath {
    if ($env:JAVA_HOME) {
        $jdkKeytool = Join-Path $env:JAVA_HOME "bin\keytool.exe"
        if (Test-Path $jdkKeytool) {
            return $jdkKeytool
        }
    }
    $cmd = Get-Command "keytool" -ErrorAction SilentlyContinue
    if ($cmd) {
        return $cmd.Source
    }
    throw "keytool executable not found. Ensure JAVA_HOME points to JDK 21 or keytool is on PATH."
}

function Resolve-AndroidBuildTool {
    param([string]$ToolName)
    if (-not $env:ANDROID_HOME -or -not (Test-Path "$env:ANDROID_HOME\build-tools")) {
        throw "Android SDK build-tools directory not found under ANDROID_HOME ('$env:ANDROID_HOME')."
    }
    $versions = Get-ChildItem "$env:ANDROID_HOME\build-tools" -Directory | Sort-Object Name -Descending
    foreach ($ver in $versions) {
        $candidate = Join-Path $ver.FullName $ToolName
        if (Test-Path $candidate) {
            return $candidate
        }
    }
    throw "Required Android build-tool '$ToolName' not found in '$env:ANDROID_HOME\build-tools'."
}

function Ensure-DebugKeystore {
    $androidUserDir = Join-Path $env:USERPROFILE ".android"
    $debugKeystore = Join-Path $androidUserDir "debug.keystore"
    if (Test-Path $debugKeystore) {
        return $debugKeystore
    }

    if (-not (Test-Path $androidUserDir)) {
        New-Item -ItemType Directory -Force -Path $androidUserDir | Out-Null
    }
    $keytool = Resolve-KeytoolPath
    Write-Host "[i] Generating local Android debug keystore at $debugKeystore..." -ForegroundColor Yellow
    & $keytool -genkeypair -v `
        -keystore $debugKeystore `
        -storepass "android" `
        -alias "androiddebugkey" `
        -keypass "android" `
        -keyalg "RSA" `
        -keysize 2048 `
        -validity 10000 `
        -dname "CN=Android Debug,O=Android,C=US"
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $debugKeystore)) {
        throw "Failed to generate debug keystore at $debugKeystore (exit code $LASTEXITCODE)."
    }
    Write-Host "[OK] Generated debug keystore: $debugKeystore" -ForegroundColor Green
    return $debugKeystore
}

function Read-KeystoreProperties {
    $propsPath = "src-tauri/gen/android/keystore.properties"
    $props = @{}
    if (-not (Test-Path $propsPath)) {
        return $props
    }
    foreach ($rawLine in Get-Content $propsPath) {
        $line = $rawLine.Trim()
        if (-not $line -or $line.StartsWith("#")) { continue }
        $idx = $line.IndexOf("=")
        if ($idx -gt 0) {
            $k = $line.Substring(0, $idx).Trim()
            $v = $line.Substring($idx + 1).Trim()
            $props[$k] = $v
        }
    }
    return $props
}

function Resolve-SigningCredential {
    param(
        [hashtable]$Props,
        [string]$PropKey,
        [string[]]$EnvKeys
    )
    if ($Props.ContainsKey($PropKey) -and $Props[$PropKey]) {
        return $Props[$PropKey]
    }
    foreach ($envKey in $EnvKeys) {
        $val = [Environment]::GetEnvironmentVariable($envKey)
        if ($val -and $val.Trim()) {
            return $val.Trim()
        }
    }
    return $null
}

function Resolve-SigningConfig {
    $props = Read-KeystoreProperties
    $storeFile = Resolve-SigningCredential -Props $props -PropKey "storeFile" -EnvKeys @("AURA_ANDROID_KEYSTORE_PATH", "ANDROID_KEYSTORE_PATH")
    $storePass = Resolve-SigningCredential -Props $props -PropKey "storePassword" -EnvKeys @("AURA_ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEYSTORE_PASSWORD")
    $keyAlias  = Resolve-SigningCredential -Props $props -PropKey "keyAlias" -EnvKeys @("AURA_ANDROID_KEY_ALIAS", "ANDROID_KEY_ALIAS")
    $keyPass   = Resolve-SigningCredential -Props $props -PropKey "keyPassword" -EnvKeys @("AURA_ANDROID_KEY_PASSWORD", "ANDROID_KEY_PASSWORD")

    $fields = @($storeFile, $storePass, $keyAlias, $keyPass)
    $anySet = ($fields | Where-Object { $_ }).Count -gt 0
    $allSet = ($fields | Where-Object { $_ }).Count -eq 4

    if ($anySet -and -not $allSet) {
        throw "Incomplete Android release signing configuration: storeFile, storePassword, keyAlias, and keyPassword must all be provided."
    }

    if ($allSet) {
        $resolvedPath = if ([System.IO.Path]::IsPathRooted($storeFile)) {
            $storeFile
        } else {
            Join-Path (Resolve-Path "src-tauri/gen/android").Path $storeFile
        }
        if (-not (Test-Path $resolvedPath)) {
            throw "Configured Android release keystore not found: $resolvedPath"
        }
        return @{
            Mode          = "release"
            KeystorePath  = (Resolve-Path $resolvedPath).Path
            StorePassword = $storePass
            KeyAlias      = $keyAlias
            KeyPassword   = $keyPass
        }
    }

    $debugKs = Ensure-DebugKeystore
    return @{
        Mode          = "debug-fallback"
        KeystorePath  = $debugKs
        StorePassword = "android"
        KeyAlias      = "androiddebugkey"
        KeyPassword   = "android"
    }
}

Write-Host "========================================" -ForegroundColor Cyan
Write-Host "   AURA Android APK Compilation Pipeline" -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan

# 1. Verify Java JDK 21 LTS
if (-not $env:JAVA_HOME) {
    if (Test-Path "C:\Program Files\Java\jdk-21") {
        $env:JAVA_HOME = "C:\Program Files\Java\jdk-21"
        Write-Host "[OK] Located Java 21 LTS at $env:JAVA_HOME" -ForegroundColor Green
    } else {
        Write-Error "JAVA_HOME is not set and C:\Program Files\Java\jdk-21 was not found."
    }
} else {
    Write-Host "[OK] Using JAVA_HOME: $env:JAVA_HOME" -ForegroundColor Green
}

# 2. Verify Android SDK
if (-not $env:ANDROID_HOME) {
    if (Test-Path "$env:LOCALAPPDATA\Android\Sdk") {
        $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
    } elseif (Test-Path "C:\Android\Sdk") {
        $env:ANDROID_HOME = "C:\Android\Sdk"
    } elseif (Test-Path "C:\Android") {
        $env:ANDROID_HOME = "C:\Android"
    }
}

if (-not $env:ANDROID_HOME -or -not (Test-Path $env:ANDROID_HOME)) {
    Write-Error "Android SDK (ANDROID_HOME) not detected. Install Android SDK and set ANDROID_HOME."
} else {
    Write-Host "[OK] Android SDK detected at $env:ANDROID_HOME" -ForegroundColor Green
}

# 3. Verify Android NDK
if (-not $env:NDK_HOME) {
    if ($env:ANDROID_HOME -and (Test-Path "$env:ANDROID_HOME\ndk")) {
        $ndkVersions = Get-ChildItem "$env:ANDROID_HOME\ndk" | Sort-Object Name -Descending
        if ($ndkVersions.Count -gt 0) {
            $env:NDK_HOME = $ndkVersions[0].FullName
        }
    }
}

if (-not $env:NDK_HOME -or -not (Test-Path $env:NDK_HOME)) {
    Write-Warning 'Android NDK (NDK_HOME) not detected!'
    Write-Host "Please install the NDK via Android Studio SDK Manager or sdkmanager." -ForegroundColor Yellow
} else {
    Write-Host "[OK] Android NDK detected at $env:NDK_HOME" -ForegroundColor Green
}

# 4. Check Rust Android Targets
$installedTargets = rustup target list --installed
$targetTriple = "$TargetArch-linux-android"
if ($TargetArch -eq "armv7") {
    $targetTriple = "armv7-linux-androideabi"
}

if ($installedTargets -notcontains $targetTriple) {
    Write-Host "[i] Adding Rust target: $targetTriple..." -ForegroundColor Yellow
    rustup target add $targetTriple
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to add Rust target $targetTriple (exit code $LASTEXITCODE)."
    }
} else {
    Write-Host "[OK] Rust target $targetTriple is installed" -ForegroundColor Green
}

# 5. Build Web Frontend
Write-Host "`n[*] Building Web frontend for Android webview..." -ForegroundColor Cyan
npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Error "Frontend build failed."
}

# 6. Initialize Android Project if not already present
if (-not (Test-Path "src-tauri/gen/android")) {
    Write-Host "[*] Initializing Tauri Android project..." -ForegroundColor Cyan
    npx tauri android init --ci
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Tauri Android project initialization failed (exit code $LASTEXITCODE)."
    }
}

# 7. Copy frontend assets to Android assets directory
$androidAssetsDir = "src-tauri/gen/android/app/src/main/assets"
if (Test-Path $androidAssetsDir) {
    Remove-Item -Path "$androidAssetsDir/*" -Recurse -Force
} else {
    New-Item -ItemType Directory -Force -Path $androidAssetsDir | Out-Null
}
Copy-Item -Path "dist/*" -Destination $androidAssetsDir -Recurse -Force
Write-Host "[OK] Frontend assets copied to $androidAssetsDir" -ForegroundColor Green

# 8. Ensure local.properties exists for Gradle
if (Test-Path "src-tauri/gen/android") {
    $localPropsPath = "src-tauri/gen/android/local.properties"
    $localPropsContent = "sdk.dir=$($env:ANDROID_HOME -replace '\\', '/')`n"
    if ($env:NDK_HOME) {
        $localPropsContent += "ndk.dir=$($env:NDK_HOME -replace '\\', '/')`n"
    }
    Set-Content -Path $localPropsPath -Value $localPropsContent -Encoding utf8
    Write-Host "[OK] Configured $localPropsPath" -ForegroundColor Green
}

# 9. Ensure NDK scripts and Android native shell are patched
if (Test-Path "scripts/patch-ndk.cjs") {
    node scripts/patch-ndk.cjs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "NDK script patching failed (exit code $LASTEXITCODE)."
    }
}
if (Test-Path "scripts/patch-android-shell.cjs") {
    node scripts/patch-android-shell.cjs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Android shell patching failed (exit code $LASTEXITCODE)."
    }
}

# 10. Compile Rust Native Library for Android target
$profile = if ($BuildType -eq "release") { "release" } else { "debug" }
$abi = switch ($TargetArch) {
    "aarch64" { "arm64-v8a" }
    "armv7" { "armeabi-v7a" }
    "x86_64" { "x86_64" }
    "i686" { "x86" }
    Default { "arm64-v8a" }
}

$llvmBin = $null
if ($env:NDK_HOME) {
    $candidateLlvm = Join-Path $env:NDK_HOME "toolchains\llvm\prebuilt\windows-x86_64\bin"
    if (Test-Path $candidateLlvm) {
        $llvmBin = $candidateLlvm
        $env:PATH = "$llvmBin;" + $env:PATH
        $minSdk = 24
        switch ($TargetArch) {
            "aarch64" {
                $env:CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER = Join-Path $llvmBin "aarch64-linux-android$minSdk-clang.cmd"
                $env:CC_aarch64_linux_android = Join-Path $llvmBin "aarch64-linux-android$minSdk-clang.cmd"
                $env:CXX_aarch64_linux_android = Join-Path $llvmBin "aarch64-linux-android$minSdk-clang++.cmd"
                $env:AR_aarch64_linux_android = Join-Path $llvmBin "llvm-ar.exe"
            }
            "armv7" {
                $env:CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER = Join-Path $llvmBin "armv7a-linux-androideabi$minSdk-clang.cmd"
                $env:CC_armv7_linux_androideabi = Join-Path $llvmBin "armv7a-linux-androideabi$minSdk-clang.cmd"
                $env:CXX_armv7_linux_androideabi = Join-Path $llvmBin "armv7a-linux-androideabi$minSdk-clang++.cmd"
                $env:AR_armv7_linux_androideabi = Join-Path $llvmBin "llvm-ar.exe"
            }
            "x86_64" {
                $env:CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER = Join-Path $llvmBin "x86_64-linux-android$minSdk-clang.cmd"
                $env:CC_x86_64_linux_android = Join-Path $llvmBin "x86_64-linux-android$minSdk-clang.cmd"
                $env:CXX_x86_64_linux_android = Join-Path $llvmBin "x86_64-linux-android$minSdk-clang++.cmd"
                $env:AR_x86_64_linux_android = Join-Path $llvmBin "llvm-ar.exe"
            }
            "i686" {
                $env:CARGO_TARGET_I686_LINUX_ANDROID_LINKER = Join-Path $llvmBin "i686-linux-android$minSdk-clang.cmd"
                $env:CC_i686_linux_android = Join-Path $llvmBin "i686-linux-android$minSdk-clang.cmd"
                $env:CXX_i686_linux_android = Join-Path $llvmBin "i686-linux-android$minSdk-clang++.cmd"
                $env:AR_i686_linux_android = Join-Path $llvmBin "llvm-ar.exe"
            }
        }
    }
}

Write-Host "`n[*] Compiling Rust native library for $targetTriple ($profile)..." -ForegroundColor Cyan
$cargoArgs = @("build", "--manifest-path", "src-tauri/Cargo.toml", "--target", $targetTriple)
if ($BuildType -eq "release") {
    $cargoArgs += @("--release", "--features", "custom-protocol")
}
& cargo @cargoArgs
if ($LASTEXITCODE -ne 0) {
    Write-Error "Cargo build failed for $targetTriple."
}

$soSource = "src-tauri/target/$targetTriple/$profile/libapp_lib.so"
$jniDestDir = "src-tauri/gen/android/app/src/main/jniLibs/$abi"
if (-not (Test-Path $jniDestDir)) {
    New-Item -ItemType Directory -Force -Path $jniDestDir | Out-Null
}
$jniDestSo = Join-Path $jniDestDir "libapp_lib.so"
Copy-Item -Path $soSource -Destination $jniDestSo -Force
if ($BuildType -eq "release" -and $llvmBin) {
    $llvmStrip = Join-Path $llvmBin "llvm-strip.exe"
    if (Test-Path $llvmStrip) {
        & $llvmStrip --strip-unneeded $jniDestSo
        if ($LASTEXITCODE -ne 0) {
            Write-Error "llvm-strip failed on $jniDestSo (exit code $LASTEXITCODE)."
        }
        Write-Host "[OK] Stripped release symbols from $jniDestSo" -ForegroundColor Green
    }
}
Write-Host "[OK] Placed native library at $jniDestSo" -ForegroundColor Green

if ($BuildType -eq "release") {
    $soBytes = [System.IO.File]::ReadAllBytes($jniDestSo)
    $soAscii = [System.Text.Encoding]::ASCII.GetString($soBytes)
    if ($soAscii.Contains("Failed to request ")) {
        Write-Error "Release native library '$jniDestSo' still contains Tauri mobile dev-proxy code ('Failed to request '). Ensure custom-protocol feature is enabled."
    }
    Write-Host "[OK] Verified release native library excludes mobile dev-proxy code" -ForegroundColor Green
}

# 11. Resolve Signing Configuration & Assemble Android APK via Gradle
$signing = Resolve-SigningConfig
if ($signing.Mode -eq "release") {
    Write-Host "[OK] Release signing configured with keystore: $($signing.KeystorePath)" -ForegroundColor Green
} else {
    Write-Host "[i] No release keystore configured; signing APK with local Android debug keystore ($($signing.KeystorePath)) for sideloading." -ForegroundColor Yellow
}

$friendlyArch = switch ($TargetArch) {
    "aarch64" { "arm64" }
    "armv7" { "arm" }
    "x86_64" { "x86_64" }
    "i686" { "x86" }
    Default { $TargetArch }
}

$archSuffix = switch ($TargetArch) {
    "aarch64" { "Arm64" }
    "armv7" { "Arm" }
    "x86_64" { "X86_64" }
    "i686" { "X86" }
    Default { "Arm64" }
}
$configSuffix = if ($BuildType -eq "release") { "Release" } else { "Debug" }
$gradleTask = "assemble$archSuffix$configSuffix"

$variantApkDir = "src-tauri/gen/android/app/build/outputs/apk/$friendlyArch/$profile"
if (Test-Path $variantApkDir) {
    Get-ChildItem -Path $variantApkDir -Filter "*.apk" -ErrorAction SilentlyContinue | Remove-Item -Force
}

Write-Host "`n[*] Assembling Android APK with Gradle ($gradleTask)..." -ForegroundColor Cyan
Push-Location "src-tauri/gen/android"
try {
    .\gradlew.bat $gradleTask
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Gradle build failed ($gradleTask) with exit code $LASTEXITCODE."
    }
} finally {
    Pop-Location
}

# 12. Sign (if unsigned), Verify Signature, and Package APK into Builds/Android/
$apksigner = Resolve-AndroidBuildTool -ToolName "apksigner.bat"
$zipalign = Resolve-AndroidBuildTool -ToolName "zipalign.exe"

$builtApks = Get-ChildItem -Path $variantApkDir -Filter "*.apk" -ErrorAction SilentlyContinue
if (-not $builtApks) {
    Write-Error "No $profile APK found for architecture '$friendlyArch' at $variantApkDir. Please review the build log above."
}

$signedCandidate = $builtApks | Where-Object { $_.Name -notlike "*-unsigned.apk" } | Select-Object -First 1
if (-not $signedCandidate) {
    $unsignedApk = $builtApks | Where-Object { $_.Name -like "*-unsigned.apk" } | Select-Object -First 1
    if (-not $unsignedApk) {
        Write-Error "Could not locate a valid APK artifact in $variantApkDir."
    }
    $alignedPath = Join-Path $variantApkDir ($unsignedApk.BaseName -replace "-unsigned$", "-aligned.apk")
    $signedPath = Join-Path $variantApkDir ($unsignedApk.BaseName -replace "-unsigned$", ".apk")

    Write-Host "[*] Aligning and signing $profile APK with apksigner..." -ForegroundColor Cyan
    & $zipalign -p -f 4 $unsignedApk.FullName $alignedPath
    if ($LASTEXITCODE -ne 0) {
        Write-Error "zipalign failed (exit code $LASTEXITCODE)."
    }

    $env:AURA_SIGN_KS_PASS = $signing.StorePassword
    $env:AURA_SIGN_KEY_PASS = $signing.KeyPassword
    try {
        & $apksigner sign `
            --ks $signing.KeystorePath `
            --ks-pass "env:AURA_SIGN_KS_PASS" `
            --ks-key-alias $signing.KeyAlias `
            --key-pass "env:AURA_SIGN_KEY_PASS" `
            --out $signedPath `
            $alignedPath
        if ($LASTEXITCODE -ne 0) {
            Write-Error "apksigner sign failed (exit code $LASTEXITCODE)."
        }
    } finally {
        Remove-Item Env:\AURA_SIGN_KS_PASS -ErrorAction SilentlyContinue
        Remove-Item Env:\AURA_SIGN_KEY_PASS -ErrorAction SilentlyContinue
        Remove-Item $alignedPath -Force -ErrorAction SilentlyContinue
    }
    $signedCandidate = Get-Item $signedPath
}

Write-Host "[*] Verifying APK signature..." -ForegroundColor Cyan
& $apksigner verify --print-certs $signedCandidate.FullName
if ($LASTEXITCODE -ne 0) {
    Write-Error "APK signature verification failed for $($signedCandidate.FullName) (exit code $LASTEXITCODE)."
}

$outDir = "Builds/Android"
if (-not (Test-Path $outDir)) {
    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
}

$pkgVersion = (Get-Content "package.json" -Raw | ConvertFrom-Json).version
if ($BuildType -eq "release") {
    # Remove stale debug/unsigned/old APKs for this architecture so Builds/Android/ stays unambiguous
    $stalePatterns = @(
        "app-${friendlyArch}-debug.apk",
        "AURA_*_${friendlyArch}-debug.apk",
        "AURA_*_${friendlyArch}-release.apk",
        "*-unsigned.apk"
    )
    foreach ($pattern in $stalePatterns) {
        Get-ChildItem -Path $outDir -Filter $pattern -ErrorAction SilentlyContinue | Remove-Item -Force
    }
    $finalApkName = "AURA_${pkgVersion}_${friendlyArch}.apk"
} else {
    $finalApkName = "AURA_${pkgVersion}_${friendlyArch}-debug.apk"
}

$finalApkPath = Join-Path $outDir $finalApkName
Copy-Item -Path $signedCandidate.FullName -Destination $finalApkPath -Force
$finalApkItem = Get-Item $finalApkPath
$sizeMb = [math]::Round($finalApkItem.Length / 1MB, 2)

Write-Host "[OK] Output signed APK: $finalApkPath ($($finalApkItem.Length) bytes / $sizeMb MB)" -ForegroundColor Green
Write-Host "`n[*] Android APK build complete! Output ready in Builds/Android/" -ForegroundColor Green
