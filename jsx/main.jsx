// main.jsx — ExtendScript (ES3) — Premiere Pro API katmani
// Bu dosya panel/index.js'den csInterface.evalScript() ile cagrilir.
// Tum fonksiyonlar string doner: "OK" / "OK:..." / JSON / "ERROR:..."

// ─── Yardimcilar ──────────────────────────────────────────────────────────────

function safeStringify(obj) {
    var s = "";
    try { s = JSON.stringify(obj); } catch (e) { s = String(obj); }
    return s;
}

// ─── Timecode yardimcilari (QE razor icin) ─────────────────────────────────────
// Premiere ExtendScript'te seconds->timecode dogrudan yok; fps'den uretiyoruz.

var TICKS_PER_SECOND = 254016000000;

function getSeqFps(seq) {
    // Sequence frame rate'ini ticks-per-frame uzerinden hesapla.
    try {
        var settings = seq.getSettings();
        var tpf = parseFloat(settings.videoFrameRate.ticks);
        if (tpf > 0) return TICKS_PER_SECOND / tpf;   // 25, 29.97, 30, ...
    } catch (e) {}
    // Fallback: seq.timebase (ticks per frame)
    try {
        var tb = parseFloat(seq.timebase);
        if (tb > 0) return TICKS_PER_SECOND / tb;
    } catch (e2) {}
    return 25; // makul varsayilan
}

function pad2(n) {
    n = Math.floor(n);
    return (n < 10 ? "0" : "") + n;
}

function framesToTimecode(frameNumber, nominalFps, dropFrame) {
    if (frameNumber < 0) frameNumber = 0;
    if (dropFrame) {
        var dropFrames        = Math.round(nominalFps * (2 / 30)); // 30->2, 60->4
        var framesPerMinute   = (nominalFps * 60) - dropFrames;
        var framesPer10Minute = (nominalFps * 60 * 10) - (dropFrames * 9);
        var d = Math.floor(frameNumber / framesPer10Minute);
        var m = frameNumber % framesPer10Minute;
        if (m > dropFrames) {
            frameNumber += (dropFrames * 9 * d) +
                           dropFrames * Math.floor((m - dropFrames) / framesPerMinute);
        } else {
            frameNumber += dropFrames * 9 * d;
        }
        var ffd = frameNumber % nominalFps;
        var ssd = Math.floor(frameNumber / nominalFps) % 60;
        var mmd = Math.floor(frameNumber / (nominalFps * 60)) % 60;
        var hhd = Math.floor(frameNumber / (nominalFps * 3600)) % 24;
        return pad2(hhd) + ":" + pad2(mmd) + ":" + pad2(ssd) + ";" + pad2(ffd);
    }
    var ff = frameNumber % nominalFps;
    var ss = Math.floor(frameNumber / nominalFps) % 60;
    var mm = Math.floor(frameNumber / (nominalFps * 60)) % 60;
    var hh = Math.floor(frameNumber / (nominalFps * 3600));
    return pad2(hh) + ":" + pad2(mm) + ":" + pad2(ss) + ":" + pad2(ff);
}

function secondsToTimecode(seq, secs) {
    var fps        = getSeqFps(seq);
    var nominalFps = Math.round(fps);
    // 29.97 ve 59.94 Premiere'de varsayilan olarak drop-frame; 23.976 degil.
    var dropFrame  = (Math.abs(fps - nominalFps) > 0.01) &&
                     (nominalFps === 30 || nominalFps === 60);
    var frameNumber = Math.round(secs * fps);
    return framesToTimecode(frameNumber, nominalFps, dropFrame);
}

// QE clip/empty item start/end -> saniye
function qeItemSecs(timeProp) {
    if (timeProp === null || timeProp === undefined) return NaN;
    try {
        if (typeof timeProp === "object" && timeProp.secs !== undefined && timeProp.secs !== null) {
            return parseFloat(timeProp.secs);
        }
    } catch (e) {}
    var f = parseFloat(timeProp);
    return isNaN(f) ? NaN : f;
}

function findBin(parent, name) {
    try {
        for (var i = 0; i < parent.children.numItems; i++) {
            var item = parent.children[i];
            if (item && item.name === name && item.type === ProjectItemType.BIN) {
                return item;
            }
        }
    } catch (e) { /* yoksay */ }
    return null;
}

// ─── Aktif sequence'in kaynak medya yolu ───────────────────────────────────────
// NOT: Ilk surum tek track / tek clip senaryosu. Coklu klip destegi TODO.

function getMediaPath() {
    try {
        if (!app.project) return "ERROR:Proje acik degil";
        if (!app.project.activeSequence) return "ERROR:Aktif sequence yok. Lutfen bir sequence acin.";

        var seq = app.project.activeSequence;

        if (seq.audioTracks.numTracks === 0) return "ERROR:Sequence'da ses track'i yok";

        // Ilk dolu ses track'indeki ilk clip'i bul
        for (var t = 0; t < seq.audioTracks.numTracks; t++) {
            var track = seq.audioTracks[t];
            if (track.clips.numItems > 0) {
                var clip = track.clips[0];
                var mediaPath = clip.projectItem.getMediaPath();
                if (mediaPath && mediaPath !== "") return mediaPath;
            }
        }

        return "ERROR:Ses clip'i bulunamadi (offline medya olabilir)";
    } catch (e) {
        return "ERROR:" + e.toString();
    }
}

// ─── Sequence bilgisi (sure + In/Out) ──────────────────────────────────────────

function getSequenceInfo() {
    try {
        if (!app.project || !app.project.activeSequence) {
            return "ERROR:Aktif sequence yok";
        }

        var seq = app.project.activeSequence;

        var inSec  = -1;
        var outSec = -1;

        try {
            // CC 2019+ getInPoint/getOutPoint saniye (string) doner
            var inVal  = seq.getInPoint();
            var outVal = seq.getOutPoint();
            inSec  = parseFloat(inVal);
            outSec = parseFloat(outVal);
            if (isNaN(inSec))  inSec  = -1;
            if (isNaN(outSec)) outSec = -1;
        } catch (e) { /* In/Out set degilse hata firlatabilir */ }

        var durationSec = 0;
        try { durationSec = parseFloat(seq.end); } catch (e2) {}

        var info = {
            name:        seq.name,
            durationSec: durationSec,
            inSec:       inSec,
            outSec:      outSec,
            hasInOut:    (inSec >= 0 && outSec > inSec)
        };

        return safeStringify(info);
    } catch (e) {
        return "ERROR:" + e.toString();
    }
}

// ─── Playhead + In/Out set (onizleme icin) ──────────────────────────────────────

function setPlayheadAndInOut(startSec, endSec) {
    try {
        if (!app.project || !app.project.activeSequence) return "ERROR:Aktif sequence yok";

        var seq = app.project.activeSequence;
        var s   = parseFloat(startSec);
        var e   = parseFloat(endSec);

        seq.setInPoint(s);
        seq.setOutPoint(e);

        // Playhead'i bolgenin basina tasi
        try {
            var t = new Time();
            t.seconds = s;
            seq.setPlayerPosition(t.ticks);
        } catch (errPos) {
            // setPlayerPosition bazi surumlerde yok; sessizce gec
        }

        return "OK";
    } catch (e) {
        return "ERROR:" + e.toString();
    }
}

// ─── Backup olustur ─────────────────────────────────────────────────────────────
// Bin olustur -> sequence duplicate -> yeniden adlandir -> bin'e tasi -> orijinali aktif yap

function createBackup() {
    try {
        if (!app.project || !app.project.activeSequence) return "ERROR:Aktif sequence yok";

        var originalSeq  = app.project.activeSequence;
        var originalName = originalSeq.name;
        var backupName   = originalName + "_backup";
        var BIN_NAME     = "_Furkan Fuat Auto Cut Backup";

        // Bin bul veya olustur
        var backupBin = findBin(app.project.rootItem, BIN_NAME);
        if (!backupBin) {
            backupBin = app.project.rootItem.createBin(BIN_NAME);
        }
        if (!backupBin) return "ERROR:Backup bin olusturulamadi";

        // Sequence'i kopyala — surume gore uc fallback
        var backupSeq = null;

        try {
            // Yontem 1: duplicateSequence (CC 2019+)
            backupSeq = app.project.duplicateSequence(originalSeq);
        } catch (e1) {
            try {
                // Yontem 2: clone()
                backupSeq = originalSeq.clone();
            } catch (e2) {
                return "ERROR:Sequence kopyalanamadi: " + e2.toString();
            }
        }

        if (!backupSeq) return "ERROR:Sequence kopyalanamadi";

        // Kopyayi yeniden adlandir
        try { backupSeq.name = backupName; } catch (eName) {}

        // Bin'e tasi
        try {
            backupSeq.projectItem.moveBin(backupBin);
        } catch (mv1) {
            try { backupBin.addItem(backupSeq.projectItem); } catch (mv2) { /* tasima istege bagli */ }
        }

        // Orijinal sequence'i tekrar aktif yap (KRITIK: ripple delete orijinalde calismali)
        try { app.project.activeSequence = originalSeq; } catch (eAct) {}

        return "OK:" + backupName;
    } catch (e) {
        return "ERROR:" + e.toString();
    }
}

// ─── Tek bolge ripple delete ────────────────────────────────────────────────────

// Tek bir QE track'te [s,e] araligindaki ilk item'i (clip veya bosluk) ripple siler.
// Razor sayesinde her track'te bu aralikta tam olarak bir item bulunur.
function rippleRemoveOnQeTrack(qeTrack, s, e, eps) {
    if (!qeTrack) return 0;
    var n = 0;
    try { n = qeTrack.numItems; } catch (e0) { return 0; }
    for (var i = 0; i < n; i++) {
        var it = null;
        try { it = qeTrack.getItemAt(i); } catch (eg) { continue; }
        if (!it) continue;

        var st = qeItemSecs(it.start);
        var en = qeItemSecs(it.end);
        if (isNaN(st) || isNaN(en)) continue;

        // [s,e] araligina tam oturan item
        if (st >= s - eps && en <= e + eps && (en - st) > eps * 0.25) {
            try {
                it.remove(true, false); // (ripple=true, alignToVideo=false)
                return 1;               // track basina tek item; isimiz bitti
            } catch (remErr) {
                return 0;
            }
        }
    }
    return 0;
}

function rippleDeleteRegion(startSec, endSec) {
    try {
        if (!app.project || !app.project.activeSequence) return "ERROR:Aktif sequence yok";

        var seq = app.project.activeSequence;
        var s   = parseFloat(startSec);
        var e   = parseFloat(endSec);
        if (isNaN(s) || isNaN(e) || e <= s) {
            return "ERROR:Gecersiz bolge (" + startSec + " - " + endSec + ")";
        }

        // QE DOM'u etkinlestir (ripple delete icin gerekli; standart DOM'da yok).
        try { app.enableQE(); } catch (eq) {}
        if (typeof qe === "undefined" || !qe) {
            return "ERROR:QE DOM kullanilamiyor (app.enableQE basarisiz). Premiere surumunuzu kontrol edin.";
        }

        var qeSeq = qe.project.getActiveSequence();
        if (!qeSeq) return "ERROR:QE aktif sequence alinamadi";

        var fps = getSeqFps(seq);
        var eps = 1.5 / fps; // ~1.5 kare tolerans

        var tcStart = secondsToTimecode(seq, s);
        var tcEnd   = secondsToTimecode(seq, e);

        // Bolge sinirlarinda tum track'leri kes.
        try { qeSeq.razor(tcStart); } catch (r1) { return "ERROR:Razor (baslangic) basarisiz: " + r1.toString(); }
        try { qeSeq.razor(tcEnd);   } catch (r2) { return "ERROR:Razor (bitis) basarisiz: " + r2.toString(); }

        // Tum video ve ses track'lerinde aralik icindeki parcayi ripple sil.
        var removed = 0;
        var vCount = 0, aCount = 0;
        try { vCount = qeSeq.numVideoTracks; } catch (ev) {}
        try { aCount = qeSeq.numAudioTracks; } catch (ea) {}

        var t;
        for (t = 0; t < vCount; t++) {
            try { removed += rippleRemoveOnQeTrack(qeSeq.getVideoTrackAt(t), s, e, eps); } catch (evt) {}
        }
        for (t = 0; t < aCount; t++) {
            try { removed += rippleRemoveOnQeTrack(qeSeq.getAudioTrackAt(t), s, e, eps); } catch (eat) {}
        }

        if (removed === 0) {
            return "ERROR:Aralikta silinecek clip bulunamadi (" + tcStart + " - " + tcEnd + ")";
        }

        return "OK:" + removed;
    } catch (e) {
        return "ERROR:" + e.toString();
    }
}

// ─── (Bilgi amacli) clip listesi — coklu track/clip TODO icin ──────────────────

function getClipInfo() {
    try {
        if (!app.project || !app.project.activeSequence) return "ERROR:Aktif sequence yok";

        var seq   = app.project.activeSequence;
        var clips = [];

        for (var t = 0; t < seq.audioTracks.numTracks; t++) {
            var track = seq.audioTracks[t];
            for (var c = 0; c < track.clips.numItems; c++) {
                var clip = track.clips[c];
                try {
                    clips.push({
                        track:     t,
                        index:     c,
                        name:      clip.name,
                        startSec:  parseFloat(clip.start.seconds),
                        endSec:    parseFloat(clip.end.seconds),
                        mediaPath: clip.projectItem.getMediaPath()
                    });
                } catch (clipErr) { /* erisilemeyen clip'i atla */ }
            }
        }

        return safeStringify(clips);
    } catch (e) {
        return "ERROR:" + e.toString();
    }
}
