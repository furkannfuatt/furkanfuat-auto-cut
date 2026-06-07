/**
 * Furkan Fuat Auto Cut — Sessizlik Analizoru
 * Node.js modulu; CEP panel ortaminda (--enable-nodejs) calisir.
 *
 * FFmpeg silencedetect filtresiyle ses dosyasindaki sessiz bolgeleri tespit eder.
 * Donus formati: Array<{ start:number, end:number, duration:number }> (saniye)
 */

'use strict';

const { spawn, spawnSync } = require('child_process');
const path      = require('path');
const fs        = require('fs');
const os        = require('os');

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';

// ─────────────────────────────────────────────────────────────────────────────
//  FFmpeg yolu cozumleme: gomulu bin/ -> ffmpeg-static -> node_modules -> PATH
//  Platform + mimariye gore (win-x64 / mac-arm64 / mac-x64) secim yapar.
// ─────────────────────────────────────────────────────────────────────────────

function platformBinDirs() {
    // Mac'te Node x64 olarak calissa bile Apple Silicon'da gercek mimari arm64
    // olabilir; bu yuzden her iki Mac klasorunu de adaylara ekliyoruz.
    const root = path.join(__dirname, '..', 'bin');
    if (IS_WIN) {
        return [path.join(root, 'win-x64'), root];
    }
    if (IS_MAC) {
        const arm = path.join(root, 'mac-arm64');
        const x64 = path.join(root, 'mac-x64');
        // Onceligi gercek donanima ver
        const dirs = (process.arch === 'arm64') ? [arm, x64] : [x64, arm];
        dirs.push(root);
        return dirs;
    }
    // Linux vb. (CEP desteklemez ama zarar vermez)
    return [path.join(root, 'linux-x64'), root];
}

function ensureExecutable(p) {
    if (IS_WIN) return; // Windows'ta calistirma izni gerekmez
    try { fs.chmodSync(p, 0o755); } catch (_) {}
    // macOS Gatekeeper karantina bayragini kaldirmayi dene (indirilen binary'ler icin).
    if (IS_MAC) {
        try { spawnSync('xattr', ['-d', 'com.apple.quarantine', p], { stdio: 'ignore' }); } catch (_) {}
    }
}

function getFFmpegPath() {
    const exe = IS_WIN ? 'ffmpeg.exe' : 'ffmpeg';

    // 1. Pakete gomulu platform-spesifik binary (dagitim icin onerilen yol)
    for (const dir of platformBinDirs()) {
        const c = path.join(dir, exe);
        try { if (fs.existsSync(c)) { ensureExecutable(c); return c; } } catch (_) {}
    }

    // 2. ffmpeg-static npm paketi (gelistirici makinesinde npm install ile gelir)
    try {
        const result = require('ffmpeg-static');
        const p = typeof result === 'string' ? result : (result && (result.path || result.default));
        if (p && fs.existsSync(p)) { ensureExecutable(p); return p; }
    } catch (_) { /* paket yoksa devam */ }

    // 3. node_modules icindeki binary'yi dogrudan dene
    const manualCandidates = [
        path.join(__dirname, '..', 'node_modules', 'ffmpeg-static', exe),
        path.join(__dirname, '..', 'bin', exe)
    ];
    for (const c of manualCandidates) {
        try { if (fs.existsSync(c)) { ensureExecutable(c); return c; } } catch (_) {}
    }

    // 4. Sistem PATH'i (fallback)
    return exe;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Ana analiz fonksiyonu
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {string} filePath  Analiz edilecek medya dosyasi
 * @param {object} options
 *   threshold   {number} Sessizlik esigi (dB, negatif). Vars: -40
 *   minDuration {number} Min sessizlik suresi (saniye). Vars: 0.5
 *   padding     {number} Guvenli alan marji (saniye). Vars: 0.1
 *   inPoint     {number} In noktasi (saniye, opsiyonel)
 *   outPoint    {number} Out noktasi (saniye, opsiyonel)
 * @returns {Promise<Array<{start,end,duration}>>}
 */
async function analyze(filePath, options) {
    options = options || {};

    if (!filePath) throw new Error('filePath bos olamaz.');
    if (!fs.existsSync(filePath)) throw new Error('Dosya bulunamadi: ' + filePath);

    const threshold   = (options.threshold   !== undefined) ? options.threshold   : -40;
    const minDuration = (options.minDuration !== undefined) ? options.minDuration : 0.5;
    const padding     = (options.padding     !== undefined) ? options.padding     : 0.1;
    const inPoint     = (options.inPoint  !== undefined && options.inPoint  > 0)       ? options.inPoint  : 0;
    const outPoint    = (options.outPoint !== undefined && options.outPoint > inPoint) ? options.outPoint : 0;

    if (typeof threshold !== 'number'   || threshold   > 0)  throw new Error('threshold negatif bir dB degeri olmali (orn. -40).');
    if (typeof minDuration !== 'number' || minDuration <= 0) throw new Error('minDuration pozitif olmali.');
    if (typeof padding !== 'number'     || padding < 0)      throw new Error('padding negatif olamaz.');

    const output = await runFFmpegSilenceDetect(filePath, threshold, minDuration, inPoint, outPoint);

    let segments = parseFFmpegOutput(output);

    // KRITIK: -ss seek kullanildiginda ffmpeg zaman kodlari 0'dan baslar.
    // Gercek medya zamani = ffmpeg zamani + inPoint
    if (inPoint > 0) {
        segments = segments.map(function (seg) {
            return { start: seg.start + inPoint, end: seg.end + inPoint, duration: seg.duration };
        });
    }

    segments = applyPadding(segments, padding);

    segments = segments.filter(function (seg) {
        return seg.duration > 0 && seg.start >= 0 && seg.end > seg.start;
    });

    segments.sort(function (a, b) { return a.start - b.start; });

    return segments;
}

// ─────────────────────────────────────────────────────────────────────────────
//  FFmpeg calistirma
// ─────────────────────────────────────────────────────────────────────────────

function runFFmpegSilenceDetect(filePath, threshold, minDuration, inPoint, outPoint) {
    return new Promise(function (resolve, reject) {
        const ffmpegPath = getFFmpegPath();

        const args = ['-hide_banner', '-loglevel', 'info'];
        if (inPoint > 0) { args.push('-ss', String(inPoint)); }
        args.push('-i', filePath, '-vn');
        if (outPoint > inPoint) { args.push('-t', String(outPoint - inPoint)); }
        args.push('-af', 'silencedetect=noise=' + threshold + 'dB:d=' + minDuration, '-f', 'null', '-');

        let output  = '';
        let stderr  = '';
        let settled = false;

        function safeResolve(v) { if (!settled) { settled = true; resolve(v); } }
        function safeReject(e)  { if (!settled) { settled = true; reject(e);  } }

        let proc;
        try {
            proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
        } catch (spawnErr) {
            return safeReject(new Error('ffmpeg baslatilamadi: ' + spawnErr.message));
        }

        // silencedetect ciktisi stderr'e gider
        proc.stdout.on('data', function (d) { output += d.toString(); });
        proc.stderr.on('data', function (d) { const c = d.toString(); stderr += c; output += c; });

        proc.on('error', function (err) {
            if (err.code === 'ENOENT') {
                safeReject(new Error(
                    "ffmpeg bulunamadi ('" + ffmpegPath + "'). " +
                    "Kurulum betigini yeniden calistirin (Windows: install.ps1 / macOS: install.command) " +
                    "veya ffmpeg'i PATH'e ekleyin: https://ffmpeg.org"
                ));
            } else {
                safeReject(new Error('ffmpeg hatasi: ' + err.message));
            }
        });

        const timeoutId = setTimeout(function () {
            try { proc.kill(); } catch (_) {}
            safeReject(new Error('ffmpeg zaman asimi (15 dakika).'));
        }, 15 * 60 * 1000);

        proc.on('close', function (code) {
            clearTimeout(timeoutId);
            if (code !== 0 && output.indexOf('silence_') === -1) {
                const errLine = stderr.split('\n').filter(function (l) {
                    var lo = l.toLowerCase();
                    return lo.indexOf('no such file') !== -1 ||
                           lo.indexOf('invalid data') !== -1 ||
                           lo.indexOf('error') !== -1;
                })[0];
                safeReject(new Error('ffmpeg hatasi: ' + (errLine || ('cikis kodu ' + code))));
            } else {
                safeResolve(output);
            }
        });
    });
}

// ─────────────────────────────────────────────────────────────────────────────
//  Cikti ayristirma
// ─────────────────────────────────────────────────────────────────────────────

function parseFFmpegOutput(output) {
    const startRegex    = /silence_start:\s*(-?[\d.]+)/g;
    const endRegex      = /silence_end:\s*(-?[\d.]+)/g;
    const durationRegex = /silence_duration:\s*([\d.]+)/g;

    const starts = [], ends = [], durations = [];
    let m;

    while ((m = startRegex.exec(output))    !== null) starts.push(parseFloat(m[1]));
    while ((m = endRegex.exec(output))       !== null) ends.push(parseFloat(m[1]));
    while ((m = durationRegex.exec(output))  !== null) durations.push(parseFloat(m[1]));

    const segments = [];
    const count = Math.min(starts.length, ends.length);

    for (let i = 0; i < count; i++) {
        const start = starts[i];
        const end   = ends[i];
        if (isNaN(start) || isNaN(end)) continue;
        const duration = (durations[i] !== undefined) ? durations[i] : (end - start);
        segments.push({ start: Math.max(0, start), end: end, duration: duration });
    }

    return segments;
}

// ─────────────────────────────────────────────────────────────────────────────
//  Guvenli alan marji: her segmentin basini ve sonunu padding kadar daraltir
// ─────────────────────────────────────────────────────────────────────────────

function applyPadding(segments, padding) {
    if (!padding || padding <= 0) return segments;
    return segments.map(function (seg) {
        const start = seg.start + padding;
        const end   = seg.end   - padding;
        return { start: start, end: end, duration: end - start };
    });
}

module.exports = {
    analyze,
    getFFmpegPath,
    parseFFmpegOutput,
    applyPadding
};
