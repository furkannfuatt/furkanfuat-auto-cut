'use strict';

// ─── Yakalanmamis hatalari durum cubugunda goster (CEP'te konsol gorunmez) ──────
window.addEventListener('error', function (e) {
    try {
        var bar = document.getElementById('status-bar');
        if (bar) {
            bar.textContent = 'JS Hatasi: ' + (e.message || e.error || 'bilinmeyen') +
                              (e.filename ? ('  @' + e.filename + ':' + e.lineno) : '');
            bar.className = 'status-bar error';
        }
    } catch (_) {}
});

// ─── Node.js modulleri (--enable-nodejs sayesinde) ──────────────────────────────
// Node entegrasyonu aktif degilse require patlar; bu durumda UI yine de calismali.
var path     = null;
var analyzer = null;
var nodeError = null;
try {
    if (typeof require !== 'function') {
        throw new Error("Node.js entegrasyonu aktif degil (require yok). " +
                        "Premiere'i tam kapatip yeniden acin; sorun surerse manifest CEFCommandLine ayarlarini kontrol edin.");
    }
    path     = require('path');
    var fs   = require('fs');

    // CEP'te __dirname panel klasoru yerine uzanti kok klasorunu dondurebiliyor.
    // Bu yuzden silence-analyzer.js'yi birkac olasi konumda ariyoruz.
    var candidates = [];
    // 1) index.html'in gercek konumundan turetilen panel klasoru (en guvenilir)
    try {
        var here = decodeURIComponent(window.location.pathname);
        // Windows'ta yol "/C:/.../index.html" gelir -> bastaki "/" atilir.
        // macOS'ta yol "/Users/.../index.html" gelir -> bastaki "/" KORUNUR.
        if (/^\/[A-Za-z]:/.test(here)) { here = here.substring(1); }
        candidates.push(path.join(path.dirname(here), 'silence-analyzer.js'));
    } catch (_) {}
    // 2) __dirname dogru ise
    if (typeof __dirname === 'string') {
        candidates.push(path.join(__dirname, 'silence-analyzer.js'));
        // 3) __dirname kok klasoru ise panel alt klasorune bak
        candidates.push(path.join(__dirname, 'panel', 'silence-analyzer.js'));
    }

    var resolved = null;
    for (var i = 0; i < candidates.length; i++) {
        if (candidates[i] && fs.existsSync(candidates[i])) { resolved = candidates[i]; break; }
    }
    if (!resolved) {
        throw new Error("silence-analyzer.js bulunamadi. Denenen yollar: " + candidates.join(' | '));
    }
    analyzer = require(resolved);
} catch (err) {
    nodeError = (err && err.message) ? err.message : String(err);
}

// ─── CEP koprusu ────────────────────────────────────────────────────────────────
var csInterface = null;
try {
    csInterface = new CSInterface();
} catch (err) {
    if (!nodeError) nodeError = 'CSInterface yuklenemedi: ' + ((err && err.message) || err);
}

// ─── Uygulama durumu ──────────────────────────────────────────────────────────
const state = {
    scope:           'full',   // 'full' | 'inout'
    threshold:       -40,      // dB
    minDurationMs:   500,      // ms
    marginMs:        100,      // ms
    regions:         [],       // { start, end, duration, selected } (saniye)
    analysisRunning: false,
    applyRunning:    false
};

// ─── UI referanslari ──────────────────────────────────────────────────────────
const els = {
    sliderThreshold: document.getElementById('slider-threshold'),
    sliderDuration:  document.getElementById('slider-duration'),
    sliderMargin:    document.getElementById('slider-margin'),
    valThreshold:    document.getElementById('val-threshold'),
    valDuration:     document.getElementById('val-duration'),
    valMargin:       document.getElementById('val-margin'),
    btnFullSeq:      document.getElementById('btn-full-seq'),
    btnInout:        document.getElementById('btn-inout'),
    btnAnalyze:      document.getElementById('btn-analyze'),
    btnAnalyzeLabel: document.getElementById('btn-analyze-label'),
    spinnerAnalyze:  document.getElementById('spinner-analyze'),
    btnApply:        document.getElementById('btn-apply'),
    btnApplyLabel:   document.getElementById('btn-apply-label'),
    spinnerApply:    document.getElementById('spinner-apply'),
    statusBar:       document.getElementById('status-bar'),
    regionList:      document.getElementById('region-list'),
    listHeader:      document.getElementById('list-header'),
    listCountLabel:  document.getElementById('list-count-label'),
    listEmpty:       document.getElementById('list-empty'),
    applySection:    document.getElementById('apply-section'),
    applySummary:    document.getElementById('apply-summary'),
    btnSelectAll:    document.getElementById('btn-select-all'),
    btnSelectNone:   document.getElementById('btn-select-none')
};

// ─── Slider baglamalari ─────────────────────────────────────────────────────────
els.sliderThreshold.addEventListener('input', function () {
    state.threshold = parseInt(this.value, 10);
    els.valThreshold.textContent = state.threshold + ' dB';
});
els.sliderDuration.addEventListener('input', function () {
    state.minDurationMs = parseInt(this.value, 10);
    els.valDuration.textContent = state.minDurationMs + ' ms';
});
els.sliderMargin.addEventListener('input', function () {
    state.marginMs = parseInt(this.value, 10);
    els.valMargin.textContent = state.marginMs + ' ms';
});

// ─── Kapsam secimi ──────────────────────────────────────────────────────────────
function setScope(scope) {
    state.scope = scope;
    els.btnFullSeq.classList.toggle('active', scope === 'full');
    els.btnInout.classList.toggle('active',   scope === 'inout');
}
els.btnFullSeq.addEventListener('click', function () { setScope('full'); });
els.btnInout.addEventListener('click',   function () { setScope('inout'); });

// ─── Buton baglamalari ──────────────────────────────────────────────────────────
els.btnAnalyze.addEventListener('click', startAnalysis);
els.btnApply.addEventListener('click',   applyChanges);
els.btnSelectAll.addEventListener('click',  function () { selectAll(true);  });
els.btnSelectNone.addEventListener('click', function () { selectAll(false); });

// ─── Durum mesaji ─────────────────────────────────────────────────────────────
function setStatus(msg, type) {
    els.statusBar.textContent = msg;
    els.statusBar.className    = 'status-bar ' + (type || 'info');
}

// ─── Buton yukleme durumu ───────────────────────────────────────────────────────
function setBtnLoading(btn, spinner, label, loading, text) {
    btn.disabled = loading;
    spinner.style.display = loading ? 'inline-block' : 'none';
    label.textContent = text;
    btn.classList.toggle('loading', loading);
}

// ─── Zaman bicimlendirme: 00:00:02.450 ─────────────────────────────────────────
function formatTime(sec) {
    if (sec < 0) sec = 0;
    var h  = Math.floor(sec / 3600);
    var m  = Math.floor((sec % 3600) / 60);
    var s  = Math.floor(sec % 60);
    var ms = Math.round((sec - Math.floor(sec)) * 1000);
    if (ms === 1000) { ms = 0; s += 1; }
    function pad(n, w) { n = String(n); while (n.length < w) n = '0' + n; return n; }
    return pad(h, 2) + ':' + pad(m, 2) + ':' + pad(s, 2) + '.' + pad(ms, 3);
}

// ─── evalScript Promise sarmalayici ─────────────────────────────────────────────
function evalScript(script) {
    return new Promise(function (resolve, reject) {
        if (!csInterface) { reject(new Error('CEP koprusu (CSInterface) kullanilamiyor.')); return; }
        csInterface.evalScript(script, function (result) { resolve(result); });
    });
}

// ─── Liste render ─────────────────────────────────────────────────────────────
function renderList() {
    var container = els.regionList;
    var rows = container.querySelectorAll('.region-row');
    rows.forEach(function (r) { r.remove(); });

    if (state.regions.length === 0) {
        els.listEmpty.style.display    = '';
        els.listHeader.style.display   = 'none';
        els.applySection.style.display = 'none';
        return;
    }

    els.listEmpty.style.display    = 'none';
    els.listHeader.style.display   = 'flex';
    els.applySection.style.display = 'block';

    updateCounts();

    state.regions.forEach(function (region, idx) {
        var duration = region.end - region.start;

        var row = document.createElement('div');
        row.className = 'region-row' + (region.selected ? ' selected' : '');
        row.dataset.idx = idx;

        var check = document.createElement('input');
        check.type      = 'checkbox';
        check.className  = 'region-check';
        check.checked    = region.selected;
        check.addEventListener('change', function (e) {
            e.stopPropagation();
            state.regions[idx].selected = check.checked;
            row.classList.toggle('selected', check.checked);
            updateCounts();
        });

        var timeSpan = document.createElement('span');
        timeSpan.className   = 'region-time';
        timeSpan.textContent = formatTime(region.start) + '  →  ' + formatTime(region.end);

        var durSpan = document.createElement('span');
        durSpan.className   = 'region-duration';
        durSpan.textContent = '(' + duration.toFixed(2) + 's)';

        var previewBtn = document.createElement('button');
        previewBtn.className   = 'region-preview-btn';
        previewBtn.textContent = '►';
        previewBtn.title       = "Premiere'de onizle";
        previewBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            previewRegion(region.start, region.end);
        });

        row.addEventListener('click', function (e) {
            if (e.target === check) return;
            previewRegion(region.start, region.end);
        });

        row.appendChild(check);
        row.appendChild(timeSpan);
        row.appendChild(durSpan);
        row.appendChild(previewBtn);
        container.appendChild(row);
    });
}

function updateCounts() {
    var sel = state.regions.filter(function (r) { return r.selected; }).length;
    els.listCountLabel.textContent = 'Sessiz Bolgeler (' + state.regions.length + ')';
    els.applySummary.textContent   = sel + ' / ' + state.regions.length + ' bolge secili';
    els.btnApply.disabled = (sel === 0) || state.applyRunning || state.analysisRunning;
}

// ─── Premiere'de onizle ─────────────────────────────────────────────────────────
function previewRegion(startSec, endSec) {
    evalScript('setPlayheadAndInOut(' + startSec + ', ' + endSec + ')').then(function (result) {
        if (result && result.indexOf('ERROR:') === 0) {
            setStatus(result.replace('ERROR:', ''), 'error');
        }
    });
}

// ─── Tumunu sec / kaldir ────────────────────────────────────────────────────────
function selectAll(value) {
    state.regions.forEach(function (r) { r.selected = value; });
    renderList();
}

// ─── ANALIZ ─────────────────────────────────────────────────────────────────────
async function startAnalysis() {
    if (state.analysisRunning || state.applyRunning) return;
    if (nodeError || !analyzer) {
        setStatus('Analiz yapilamiyor: ' + (nodeError || 'Node.js modulu yuklenemedi.'), 'error');
        return;
    }
    state.analysisRunning = true;
    setBtnLoading(els.btnAnalyze, els.spinnerAnalyze, els.btnAnalyzeLabel, true, 'Analiz ediliyor...');
    state.regions = [];
    renderList();

    try {
        var inPoint  = 0;
        var outPoint = 0;

        if (state.scope === 'inout') {
            setStatus('Sequence bilgisi aliniyor...', 'info');
            var seqInfoRaw = await evalScript('getSequenceInfo()');
            if (!seqInfoRaw || seqInfoRaw.indexOf('ERROR:') === 0) {
                throw new Error(seqInfoRaw ? seqInfoRaw.replace('ERROR:', '') : 'Sequence bilgisi alinamadi');
            }
            var seqInfo;
            try { seqInfo = JSON.parse(seqInfoRaw); }
            catch (e) { throw new Error('Sequence bilgisi parse edilemedi'); }
            if (!seqInfo.hasInOut) {
                throw new Error('In/Out bolgesi secili degil. Sequence uzerinde In/Out isaretleyin.');
            }
            inPoint  = seqInfo.inSec;
            outPoint = seqInfo.outSec;
        }

        setStatus('Medya yolu aliniyor...', 'info');
        var mediaPath = await evalScript('getMediaPath()');
        if (!mediaPath || mediaPath.indexOf('ERROR:') === 0) {
            throw new Error(mediaPath ? mediaPath.replace('ERROR:', '') : 'Medya yolu alinamadi');
        }

        setStatus('ffmpeg analiz yapiyor...', 'info');
        var segments = await analyzer.analyze(mediaPath, {
            threshold:   state.threshold,
            minDuration: state.minDurationMs / 1000,
            padding:     state.marginMs / 1000,
            inPoint:     inPoint,
            outPoint:    outPoint
        });

        state.regions = segments.map(function (s) {
            return { start: s.start, end: s.end, duration: s.duration, selected: true };
        });
        renderList();

        if (state.regions.length === 0) {
            setStatus('Sessiz bolge bulunamadi (esik ' + state.threshold + ' dB, min ' + state.minDurationMs + ' ms).', 'success');
        } else {
            setStatus(state.regions.length + ' sessiz bolge bulundu.', 'success');
        }
    } catch (err) {
        setStatus((err && err.message) ? err.message : String(err), 'error');
    } finally {
        state.analysisRunning = false;
        setBtnLoading(els.btnAnalyze, els.spinnerAnalyze, els.btnAnalyzeLabel, false, 'ANALIZ ET');
        updateCounts();
    }
}

// ─── UYGULA (backup + ripple delete) ────────────────────────────────────────────
async function applyChanges() {
    if (state.analysisRunning || state.applyRunning) return;

    var selected = state.regions.filter(function (r) { return r.selected; });
    if (selected.length === 0) {
        setStatus('Uygulanacak bolge secili degil.', 'warning');
        return;
    }

    state.applyRunning = true;
    els.btnAnalyze.disabled = true;
    setBtnLoading(els.btnApply, els.spinnerApply, els.btnApplyLabel, true, 'Uygulaniyor...');

    try {
        // Adim 1: Backup
        setStatus('Backup olusturuluyor...', 'info');
        var backupResult = await evalScript('createBackup()');
        if (!backupResult || backupResult.indexOf('ERROR:') === 0) {
            throw new Error('Backup olusturulamadi: ' + (backupResult || '').replace('ERROR:', ''));
        }
        var backupName = backupResult.replace('OK:', '');

        // Adim 2: Ripple delete — SONDAN BASA dogru (zaman kaymasini onlemek icin)
        var toDelete = selected.slice().sort(function (a, b) { return b.start - a.start; });
        var total = toDelete.length;

        for (var i = 0; i < toDelete.length; i++) {
            var region = toDelete[i];
            setStatus('Siliniyor: ' + (i + 1) + '/' + total + '...', 'info');
            var res = await evalScript('rippleDeleteRegion(' + region.start + ', ' + region.end + ')');
            if (!res || res.indexOf('ERROR:') === 0) {
                throw new Error('Ripple delete hatasi (' + (i + 1) + '. bolge): ' + (res || '').replace('ERROR:', ''));
            }
            // Premiere'in islemi tamamlamasi icin kisa gecikme
            await new Promise(function (r) { setTimeout(r, 200); });
        }

        // Adim 3: Onay
        state.regions = [];
        renderList();
        setStatus('✓ ' + total + ' bolge silindi. Backup: ' + backupName, 'success');
    } catch (err) {
        setStatus((err && err.message) ? err.message : String(err), 'error');
    } finally {
        state.applyRunning = false;
        els.btnAnalyze.disabled = false;
        setBtnLoading(els.btnApply, els.spinnerApply, els.btnApplyLabel, false, 'UYGULA');
        updateCounts();
    }
}

// ─── Ilk yukleme ──────────────────────────────────────────────────────────────
(function init() {
    els.valThreshold.textContent = state.threshold     + ' dB';
    els.valDuration.textContent  = state.minDurationMs + ' ms';
    els.valMargin.textContent    = state.marginMs      + ' ms';
    setScope('full');
    renderList();

    // Kunye: tiklayinca Instagram profilini varsayilan tarayicida ac
    var credit = document.getElementById('credit-link');
    if (credit) {
        credit.addEventListener('click', function () {
            try {
                if (csInterface && typeof csInterface.openURLInDefaultBrowser === 'function') {
                    csInterface.openURLInDefaultBrowser('https://www.instagram.com/furkanfuat.mp4/');
                }
            } catch (_) {}
        });
    }
    if (nodeError) {
        setStatus('UYARI: ' + nodeError + ' (Sliderlar calisir; analiz icin Node gerekli.)', 'error');
    } else {
        setStatus('Hazir. Bir sequence acin ve ANALIZ ET butonuna basin.', 'info');
    }
})();
