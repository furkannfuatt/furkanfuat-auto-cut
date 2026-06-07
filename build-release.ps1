# Furkan Fuat Auto Cut - Release Paketleme + Imzalama (Windows)
# ffmpeg gomulu, imzali .zxp uretir. Dagitima hazir tek dosya.
#
# Kullanim:  powershell -ExecutionPolicy Bypass -File .\build-release.ps1
# Cikti:     dist\FurkanFuatAutoCut-Windows-v<VER>.zxp

$ErrorActionPreference = "Stop"
$ProgressPreference    = "SilentlyContinue"

$root    = $PSScriptRoot
if (-not $root) { $root = (Get-Location).Path }
$stage   = Join-Path $root "build\stage"
$certDir = Join-Path $root "build\cert"
$dist    = Join-Path $root "dist"
$p12     = Join-Path $certDir "furkanfuat.p12"
$p12pass = "FurkanFuatAutoCut2026"   # self-signed cert sifresi (kimlik dogrulamaz, gizli degil)
$tsa     = "http://timestamp.digicert.com"

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  Furkan Fuat Auto Cut - Release Build" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan

# --- Surumu manifest'ten oku ---
$manifestPath = Join-Path $root "CSXS\manifest.xml"
[xml]$mx = Get-Content $manifestPath
$ver = $mx.ExtensionManifest.ExtensionBundleVersion
if (-not $ver) { $ver = "1.0.0" }
Write-Host "Surum: $ver" -ForegroundColor DarkGray

# --- ZXPSignCmd bul (npm global) ---
$npmRoot = (& npm root -g).Trim()
$zxpBase = Join-Path $npmRoot "zxp-sign-cmd\node_modules\zxp-provider\bin"
if (-not (Test-Path $zxpBase)) { throw "zxp-sign-cmd bulunamadi. 'npm install -g zxp-sign-cmd' calistirin." }
$zxpExe = Get-ChildItem -Path $zxpBase -Directory | Sort-Object Name -Descending |
          ForEach-Object { Join-Path $_.FullName "win64\ZXPSignCmd.exe" } |
          Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $zxpExe) { throw "ZXPSignCmd.exe bulunamadi." }
Write-Host "ZXPSignCmd: $zxpExe" -ForegroundColor DarkGray

# --- ffmpeg binary kaynagi ---
$ffSrc = Join-Path $root "bin\win-x64\ffmpeg.exe"
if (-not (Test-Path $ffSrc)) {
    $ffSrc = Join-Path $root "node_modules\ffmpeg-static\ffmpeg.exe"
}
if (-not (Test-Path $ffSrc)) {
    throw "ffmpeg.exe bulunamadi. 'npm install' calistirin veya bin\win-x64\ffmpeg.exe koyun."
}

# --- [1/5] Stage temizle ---
Write-Host "[1/5] Stage hazirlaniyor..." -ForegroundColor Yellow
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage -Force | Out-Null

# --- [2/5] Eklenti dosyalarini kopyala (sadece gerekenler) ---
Write-Host "[2/5] Eklenti dosyalari kopyalaniyor..." -ForegroundColor Yellow
Copy-Item (Join-Path $root "CSXS")  (Join-Path $stage "CSXS")  -Recurse
Copy-Item (Join-Path $root "jsx")   (Join-Path $stage "jsx")   -Recurse
Copy-Item (Join-Path $root "panel") (Join-Path $stage "panel") -Recurse

# --- [3/5] ffmpeg'i gom ---
Write-Host "[3/5] ffmpeg gomuluyor (bin\win-x64)..." -ForegroundColor Yellow
$ffDst = Join-Path $stage "bin\win-x64"
New-Item -ItemType Directory -Path $ffDst -Force | Out-Null
Copy-Item $ffSrc (Join-Path $ffDst "ffmpeg.exe")
$ffSizeMB = [math]::Round((Get-Item $ffSrc).Length / 1MB, 1)
Write-Host "      ffmpeg.exe ($ffSizeMB MB) eklendi" -ForegroundColor DarkGray

# --- [4/5] Self-signed sertifika (yoksa olustur) ---
Write-Host "[4/5] Sertifika..." -ForegroundColor Yellow
if (-not (Test-Path $p12)) {
    New-Item -ItemType Directory -Path $certDir -Force | Out-Null
    & $zxpExe -selfSignedCert TR Istanbul "Furkan Fuat" "Furkan Fuat" $p12pass $p12 -validityDays 3650 | Out-Null
    Write-Host "      Yeni self-signed sertifika olusturuldu: $p12" -ForegroundColor DarkGray
} else {
    Write-Host "      Mevcut sertifika kullaniliyor: $p12" -ForegroundColor DarkGray
}

# --- [5/5] Imzala ---
# Once zaman damgali dene; bazi ortamlarda ZXPSignCmd TSA'da cokebiliyor,
# o durumda damgasiz imzaya dus (sertifika 10 yil gecerli, kurulum sorunsuz).
Write-Host "[5/5] Imzalaniyor..." -ForegroundColor Yellow
New-Item -ItemType Directory -Path $dist -Force | Out-Null
$zxpOut = Join-Path $dist "FurkanFuatAutoCut-Windows-v$ver.zxp"
if (Test-Path $zxpOut) { Remove-Item $zxpOut -Force }

Write-Host "      Zaman damgasi deneniyor ($tsa)..." -ForegroundColor DarkGray
& $zxpExe -sign $stage $zxpOut $p12 $p12pass -tsa $tsa 2>$null
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $zxpOut)) {
    Write-Host "      Zaman damgasi basarisiz; damgasiz imzalaniyor (10 yil gecerli sertifika)..." -ForegroundColor Yellow
    if (Test-Path $zxpOut) { Remove-Item $zxpOut -Force }
    & $zxpExe -sign $stage $zxpOut $p12 $p12pass
    if ($LASTEXITCODE -ne 0) { throw "Imzalama basarisiz (kod $LASTEXITCODE)" }
} else {
    Write-Host "      Zaman damgali imza basarili." -ForegroundColor Green
}

$zxpSizeMB = [math]::Round((Get-Item $zxpOut).Length / 1MB, 1)
Write-Host ""
Write-Host "=============================================" -ForegroundColor Green
Write-Host "TAMAM! Imzali paket hazir:" -ForegroundColor Green
Write-Host "  $zxpOut" -ForegroundColor White
Write-Host "  Boyut: $zxpSizeMB MB" -ForegroundColor DarkGray
Write-Host "=============================================" -ForegroundColor Green
Write-Host "Dogrulama: " -ForegroundColor DarkGray -NoNewline
& $zxpExe -verify $zxpOut 2>&1 | Select-Object -First 1
Write-Host ""
