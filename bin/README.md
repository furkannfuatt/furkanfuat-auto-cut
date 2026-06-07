# bin/ — Gömülü FFmpeg binary'leri (dağıtım için)

Eklenti `panel/silence-analyzer.js` ffmpeg'i şu sırayla arar:

1. **`bin/<platform>/ffmpeg`** (bu klasör — dağıtım için önerilen)
2. `node_modules/ffmpeg-static/` (geliştirici makinesi, `npm install`)
3. Sistem PATH'i (`ffmpeg`)

Çapraz platform (Windows + macOS) bir paket dağıtmak için ilgili binary'leri
aşağıdaki klasörlere koyun:

```
bin/
  win-x64/   ffmpeg.exe        # Windows (Intel/AMD 64-bit)
  mac-arm64/ ffmpeg            # macOS Apple Silicon (M1/M2/M3/M4)
  mac-x64/   ffmpeg            # macOS Intel
```

## Binary'leri nereden alırım?

- **Windows (`ffmpeg.exe`):** `npm install` sonrası
  `node_modules/ffmpeg-static/ffmpeg.exe` dosyasını `bin/win-x64/ffmpeg.exe`
  olarak kopyalayın. (Veya https://ffmpeg.org statik build.)
- **macOS (`ffmpeg`):** Statik bir macOS build indirin
  (ör. https://evermeet.cx/ffmpeg/ veya https://www.osxexperts.net).
  Apple Silicon için arm64, Intel için x86_64 sürümünü ilgili klasöre koyun.
  Mümkünse **universal** binary her iki klasöre de konabilir.

## Önemli (macOS)

- Binary'nin **çalıştırma izni** olmalı: `chmod +x bin/mac-*/ffmpeg`.
  (`install.command` ve çalışma anındaki kod bunu otomatik dener.)
- İndirilen binary **Gatekeeper karantinasına** takılabilir; kod
  `xattr -d com.apple.quarantine` ile temizlemeyi dener. Sorun sürerse
  kullanıcı bir kez `xattr -dr com.apple.quarantine <eklenti-klasörü>`
  çalıştırmalı veya ffmpeg'i `brew install ffmpeg` ile kurabilir.

> Not: Bu klasördeki büyük binary'ler git'e eklenmemelidir (bkz. .gitignore).
> Dağıtım/ZXP paketleme sırasında dahil edilirler.
