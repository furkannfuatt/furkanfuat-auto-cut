# Furkan Fuat Auto Cut

Adobe Premiere Pro icin CEP paneli. Aktif sequence'taki **sessiz bolumleri** ffmpeg ile
tespit eder, panelde listeler, onayladiginiz bolgelere **ripple delete** uygular ve her
islemden once otomatik **backup** olusturur.

Bundle ID: `com.furkanfuat.autocut`

---

## Kurulum (Kullanici)

Eklenti **Windows** ve **macOS** uzerinde calisir. Dagitim icin iki yontem vardir:

### Yontem 1 — Imzali ZXP (onerilen, son kullanici icin en kolay)

`.zxp` dosyasini ucretsiz bir ZXP yukleyiciyle kurun
(ornegin **ZXPInstaller**, **Anastasiy's Extension Manager** veya **aescripts ZXP Installer**).
Gelistirici moduna, PowerShell'e veya Node.js'e gerek yoktur. Premiere Pro'yu yeniden baslatip
**Window > Extensions > Furkan Fuat Auto Cut** menusunden acin.

### Yontem 2 — Gelistirici modu (betikle kurulum)

Premiere Pro **kapali** iken:

**Windows:**
```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

**macOS** (Terminal'de proje klasorunde):
```bash
bash install.command
```
(Finder'da ilk acista: sag tik > **Ac**.)

Bu betikler: CEP Developer Mode'u acar, dosyalari CEP extensions klasorune kopyalar ve
gerekirse `npm install` ile **ffmpeg-static** binary'sini indirir.

- Windows hedefi: `%APPDATA%\Adobe\CEP\extensions\com.furkanfuat.autocut\`
- macOS hedefi: `~/Library/Application Support/Adobe/CEP/extensions/com.furkanfuat.autocut/`

Sonra Premiere Pro'yu acin: **Window > Extensions > Furkan Fuat Auto Cut**

> ffmpeg cozumleme sirasi: pakete gomulu `bin/<platform>/ffmpeg` -> `node_modules/ffmpeg-static`
> -> sistem PATH'i. Detay icin `bin/README.md`. macOS'ta binary'nin calistirma izni ve Gatekeeper
> karantinasi otomatik ele alinir.

---

## Kullanim

1. **Ayarlar:** Sessizlik esigi (dB), min. sessizlik suresi (ms), guvenli alan marji (ms) slider'lari.
2. **Kapsam:** "Tum Sequence" veya "In/Out Bolgesi" (sequence'da In/Out set edilmis olmali).
3. **ANALIZ ET:** ffmpeg sessiz bolgeleri bulur, liste halinde gosterir (varsayilan hepsi secili).
4. **Onizleme:** Bir satira tiklayin -> playhead o bolgeye gider ve In/Out isaretlenir.
   Istemediginiz bolgelerin checkbox'ini kaldirin.
5. **UYGULA:** Once `..._backup` sequence'i `_Furkan Fuat Auto Cut Backup` bin'ine olusturulur,
   sonra secili bolgeler **sondan basa** dogru ripple delete edilir.

---

## Gelistirme (Deploy)

Kaynaktaki degisiklikleri test etmek icin:
```powershell
powershell -ExecutionPolicy Bypass -File .\deploy.ps1
```
Sonra Premiere'i yeniden baslatin. (Premiere **kaynak** klasoru degil, yalnizca
`%APPDATA%\Adobe\CEP\extensions\com.furkanfuat.autocut\` konumunu okur.)

---

## Sorun Giderme — Eklenti gorunmuyorsa

- [ ] `%APPDATA%\Adobe\CEP\extensions\com.furkanfuat.autocut\CSXS\manifest.xml` var mi?
- [ ] manifest.xml'deki 3 ID degeri (ExtensionBundleId, Extension Id, DispatchInfo Extension Id) ayni mi?
- [ ] `.debug` dosyasi kok dizinde var mi?
- [ ] `PlayerDebugMode = "1"` registry keyleri set edildi mi? (install.ps1)
- [ ] Premiere deploy'dan **sonra** yeniden baslatildi mi?
- [ ] manifest.xml'de `Host Name="PPRO"` yaziyor mu?
- [ ] "ffmpeg bulunamadi" hatasi: `npm install` calisti mi? `node_modules\ffmpeg-static\ffmpeg.exe` var mi?

---

## Bilinen sinirlamalar / TODO

- Su an analiz **ilk dolu ses track'inin ilk clip'ini** kaynak alir (tek track/tek clip senaryosu).
- **Coklu klip/track destegi** (clip bazli offset / merge) sonraki surume birakildi.
