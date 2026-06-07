# Furkan Fuat Auto Cut - Gelistirici Deploy Scripti
# Kaynak klasordeki degisiklikleri CEP extensions konumuna senkronlar.
# Premiere KAYNAK klasoru DEGIL, sadece bu konumu okur!
# Kullanim:  powershell -ExecutionPolicy Bypass -File .\deploy.ps1

$src = $PSScriptRoot
if (-not $src) { $src = (Get-Location).Path }
$dst = "$env:APPDATA\Adobe\CEP\extensions\com.furkanfuat.autocut"

Write-Host "Deploy: $src" -ForegroundColor DarkGray
Write-Host "    -> $dst" -ForegroundColor DarkGray

# /MIR : ayna (hedefte fazlasini sil). .git haric, *.ps1 ve README.md haric.
# node_modules KOPYALANIR — ffmpeg-static binary'si silinmemeli.
$null = robocopy $src $dst /MIR /XD ".git" "build" "dist" /XF "*.ps1" "*.command" "*.sh" "*.md" /NFL /NDL /NJH /NJS /NP

if ($LASTEXITCODE -ge 8) {
    Write-Host "HATA: robocopy basarisiz (kod $LASTEXITCODE)" -ForegroundColor Red
    exit 1
}

# node_modules hedefte yoksa uyar (ilk deploy'da install.ps1 calistirilmali)
if (-not (Test-Path (Join-Path $dst "node_modules\ffmpeg-static"))) {
    Write-Host "UYARI: Hedefte ffmpeg-static yok. Once install.ps1 calistirin veya hedefte 'npm install' yapin." -ForegroundColor Yellow
}

Write-Host "Deploy tamam. Premiere'i yeniden baslatmayi unutmayin!" -ForegroundColor Green
