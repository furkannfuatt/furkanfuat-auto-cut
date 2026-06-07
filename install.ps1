# Furkan Fuat Auto Cut - Kurulum Scripti
# Bu scripti calistirmadan once Premiere Pro KAPALI olmali.
# Kullanim:  powershell -ExecutionPolicy Bypass -File .\install.ps1

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "  Furkan Fuat Auto Cut - Kurulum" -ForegroundColor Cyan
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host ""

$bundleId = "com.furkanfuat.autocut"
$destDir  = "$env:APPDATA\Adobe\CEP\extensions\$bundleId"

# --- Adim 1: PlayerDebugMode Registry (CSXS.9 - CSXS.13) ---
Write-Host "[1/4] Adobe CEP Developer Mode aktif ediliyor..." -ForegroundColor Yellow

$csxsVersions = @("CSXS.9", "CSXS.10", "CSXS.11", "CSXS.12", "CSXS.13")
foreach ($version in $csxsVersions) {
    $regPath = "HKCU:\Software\Adobe\$version"
    try {
        if (-not (Test-Path $regPath)) {
            New-Item -Path $regPath -Force | Out-Null
        }
        Set-ItemProperty -Path $regPath -Name "PlayerDebugMode" -Value "1" -Type String -Force
        Write-Host "      OK: $version PlayerDebugMode = 1" -ForegroundColor Green
    } catch {
        Write-Host "      UYARI: $version ayarlanamadi: $_" -ForegroundColor Red
    }
}
Write-Host ""

# --- Adim 2: Hedef klasoru olustur ---
Write-Host "[2/4] CEP extensions klasoru olusturuluyor..." -ForegroundColor Yellow
try {
    if (-not (Test-Path $destDir)) {
        New-Item -ItemType Directory -Path $destDir -Force | Out-Null
        Write-Host "      Klasor olusturuldu: $destDir" -ForegroundColor Green
    } else {
        Write-Host "      Klasor mevcut: $destDir" -ForegroundColor DarkGray
    }
} catch {
    Write-Host "      HATA: Klasor olusturulamadi: $_" -ForegroundColor Red
    exit 1
}
Write-Host ""

# --- Adim 3: Dosyalari kopyala (.git ve *.ps1 haric) ---
Write-Host "[3/4] Dosyalar kopyalaniyor..." -ForegroundColor Yellow
$sourceDir = $PSScriptRoot
if (-not $sourceDir) { $sourceDir = (Get-Location).Path }

Write-Host "      Kaynak: $sourceDir" -ForegroundColor DarkGray
Write-Host "      Hedef : $destDir"  -ForegroundColor DarkGray

# robocopy: .git klasorunu ve *.ps1 dosyalarini haric tut.
# NOT: node_modules KOPYALANIR (ffmpeg-static binary'si gerekli olabilir),
#      ama npm install yine de hedefte calistirilir (Adim 4).
$null = robocopy $sourceDir $destDir /MIR /XD ".git" "build" "dist" /XF "*.ps1" "*.command" "*.sh" "*.md" /NFL /NDL /NJH /NJS /NP
if ($LASTEXITCODE -ge 8) {
    Write-Host "      HATA: robocopy basarisiz (kod $LASTEXITCODE)" -ForegroundColor Red
    exit 1
}
Write-Host "      OK: Dosyalar kopyalandi" -ForegroundColor Green
Write-Host ""

# --- Adim 4: npm install (HEDEF klasorde - ffmpeg-static indirir) ---
Write-Host "[4/4] npm bagimliliklari yukleniyor (ffmpeg dahil)..." -ForegroundColor Yellow
$nodeCheck = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCheck) {
    Write-Host "      UYARI: Node.js bulunamadi!" -ForegroundColor Red
    Write-Host "      https://nodejs.org adresinden yukleyin, sonra su klasorde 'npm install' calistirin:" -ForegroundColor Red
    Write-Host "      $destDir" -ForegroundColor Red
} else {
    Write-Host "      Node.js: $(& node --version)" -ForegroundColor DarkGray
    try {
        Push-Location $destDir
        & npm install --loglevel warn 2>&1 | ForEach-Object { Write-Host "      $_" -ForegroundColor DarkGray }
        Pop-Location
        $ffmpegBin = Join-Path $destDir "node_modules\ffmpeg-static\ffmpeg.exe"
        if (Test-Path $ffmpegBin) {
            Write-Host "      OK: ffmpeg-static yuklendi -> $ffmpegBin" -ForegroundColor Green
        } else {
            Write-Host "      UYARI: ffmpeg-static binary bulunamadi. PATH'teki ffmpeg'e dusulecek." -ForegroundColor Yellow
        }
    } catch {
        Pop-Location -ErrorAction SilentlyContinue
        Write-Host "      HATA: npm install basarisiz: $_" -ForegroundColor Red
        Write-Host "      Manuel: cd '$destDir' ; npm install" -ForegroundColor Yellow
    }
}

Write-Host ""
Write-Host "=============================================" -ForegroundColor Cyan
Write-Host "Kurulum tamamlandi!" -ForegroundColor Green
Write-Host "Premiere Pro'yu yeniden baslatin ve:" -ForegroundColor Green
Write-Host "  Window > Extensions > Furkan Fuat Auto Cut" -ForegroundColor Green
Write-Host ""
Write-Host "Eklenti konumu: $destDir" -ForegroundColor DarkGray
Write-Host ""
