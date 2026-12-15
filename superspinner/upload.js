// SuperSpinner: file upload
(function () {
  'use strict';
  var root = document.getElementById('ss-upload');
  if (!root || !window.SuperSpinner) return;
  var SS = window.SuperSpinner;
  var $ = function (s) { return root.querySelector(s); };
  var drop = $('#up-drop'), fileIn = $('#up-files'), nuIn = $('#up-nu'), maIn = $('#up-ma'), unitSel = $('#up-unit'), nucSel = $('#up-nuc');
  var ttaChk = $('#up-tta'), runBtn = $('#up-run'), statusEl = $('#up-status'), canvas = $('#up-canvas'), noteEl = $('#up-note');
  var fitChk = $('#up-fit'), table = $('#up-table tbody'), notesEl = $('#up-notes'), esText = $('#up-es-text'), copyBtn = $('#up-copy'), esBox = $('#up-es');
  var spec = null, last = null, rawFiles = null, EOL = /\r\n|\r|\n/;
  var emptyTable = table.innerHTML, typed = { nu: false, ma: false };
  function status(t, cls) { statusEl.textContent = t; statusEl.className = 'ss-status' + (cls ? ' ' + cls : ''); }

  // readers
  function parseKeyValues(text, bes3t) {
    var p = {};
    text.split(EOL).forEach(function (line) {
      line = line.trim();
      if (!line) return;
      if (bes3t && /^[#*.\x1a]/.test(line)) return;
      var m = line.match(/^([A-Za-z0-9_]+)\s+(.*)$/); if (!m) return;
      var k = m[1], v = m[2].trim();
      if (v.length > 1 && v[0] === "'" && v[v.length - 1] === "'") v = v.slice(1, -1);
      else if (/^[-+0-9.eE]+$/.test(v) && !isNaN(parseFloat(v))) v = parseFloat(v);
      p[k] = v;
    });
    return p;
  }
  function readArray(buffer, fmt, little) {
    var dv = new DataView(buffer), size = { f8: 8, f4: 4, i4: 4, i2: 2, i1: 1 }[fmt], n = Math.floor(buffer.byteLength / size), out = new Float64Array(n);
    for (var i = 0; i < n; i++) {
      var o = i * size;
      out[i] = fmt === 'f8' ? dv.getFloat64(o, little) : fmt === 'f4' ? dv.getFloat32(o, little) : fmt === 'i4' ? dv.getInt32(o, little) : fmt === 'i2' ? dv.getInt16(o, little) : dv.getInt8(o);
    }
    return out;
  }
  function loadBES3T(dscText, dtaBuf, xgfBuf) {
    var p = parseKeyValues(dscText, true);
    var fmt = { D: 'f8', F: 'f4', I: 'i4', S: 'i2', C: 'i1' }[String(p.IRFMT || 'D').split(',')[0].trim()] || 'f8';
    var little = !String(p.BSEQ || 'BIG').toUpperCase().startsWith('BIG');
    var raw = readArray(dtaBuf, fmt, little);
    var xpts = parseInt(p.XPTS || raw.length, 10), ypts = parseInt(p.YPTS || 1, 10) || 1;
    var chans = String(p.IKKF || 'REAL').toUpperCase().split(','), stride = 0, warn = [];
    chans.forEach(function (c) { stride += c.trim() === 'CPLX' ? 2 : 1; });
    if (stride > 1) raw = raw.filter(function (v, i) { return i % stride === 0; });
    if (chans.length > 1) warn.push('first of ' + chans.length + ' channels used');
    if (ypts > 1) warn.push('2D file, first slice used');
    var B;
    if (String(p.XTYP || 'IDX').toUpperCase() === 'IGD') {
      if (!xgfBuf) throw new Error('this file has a non-linear field axis; drop the .XGF file as well');
      B = readArray(xgfBuf, 'f8', little);
    } else {
      var xmin = +p.XMIN || 0, xwid = +p.XWID || 1; B = new Float64Array(xpts);
      for (var k = 0; k < xpts; k++) B[k] = xmin + xwid * k / Math.max(xpts - 1, 1);
    }
    var xunit = String(p.XUNI || 'G').replace(/'/g, '').trim(), f = { G: 0.1, GAUSS: 0.1, KG: 100, MT: 1, T: 1000 }[xunit.toUpperCase()];
    if (!f) throw new Error('the x axis is in ' + xunit + ', so this is not a field sweep');
    var B_mT = Array.from(B).map(function (b) { return b * f; });
    var y = ypts > 1 ? Array.from(raw.slice(0, xpts)) : Array.from(raw);
    if (y.length !== B_mT.length) { var n = Math.min(y.length, B_mT.length); y = y.slice(0, n); B_mT = B_mT.slice(0, n); }
    var nu = p.MWFQ != null ? +p.MWFQ / 1e9 : null, ma = p.B0MA != null ? +p.B0MA * 1000 : null;
    return { B_mT: B_mT, y: y, nu_GHz: nu, modamp_mT: ma, title: String(p.TITL || ''), params: p, warn: warn, kind: 'Bruker BES3T' };
  }
  function loadESP(parText, spcBuf) {
    var p = {};
    parText.split(EOL).forEach(function (line) { var m = line.trim().match(/^(\S+)\s+(.*)$/); if (m) { var v = m[2].trim(); p[m[1]] = /^[-+0-9.eE]+$/.test(v) && !isNaN(parseFloat(v)) ? parseFloat(v) : v; } });
    if (/time-sweep|endor/i.test(String(p.JEX || ''))) throw new Error('this is ' + (/endor/i.test(p.JEX) ? 'an ENDOR' : 'a time') + ' sweep, not a field sweep');
    var dos = 'DOS' in p, flags = parseInt(p.JSS || 0, 10), cplx = (flags >> 4) & 1, twoD = (flags >> 12) & 1, warn = [];
    var y = Array.from(readArray(spcBuf, dos ? 'f4' : 'i4', dos));
    if (cplx) y = y.filter(function (v, i) { return i % 2 === 0; });
    var ny = twoD ? +(p.REY || p.SSY || 1) : 1;
    if (ny > 1) { y = y.slice(0, Math.floor(y.length / ny)); warn.push('2D file, first slice used'); }
    var n = y.length, B = new Array(n), k;
    if (twoD && 'XXLB' in p && 'XXWI' in p) for (k = 0; k < n; k++) B[k] = +p.XXLB + (+p.XXWI) * k / Math.max(n - 1, 1);
    else if ('GST' in p && 'GSI' in p) for (k = 0; k < n; k++) B[k] = +p.GST + (+p.GSI) * k / Math.max(n - 1, 1);
    else { var c = +(p.HCF != null ? p.HCF : (p.GST || 0)), sw = +(p.HSW != null ? p.HSW : (p.GSI || 50)); for (k = 0; k < n; k++) B[k] = c - sw / 2 + sw * k / Math.max(n - 1, 1); }
    return { B_mT: B.map(function (b) { return b / 10; }), y: y, nu_GHz: typeof p.MF === 'number' ? p.MF : null, modamp_mT: typeof p.RMA === 'number' ? p.RMA / 10 : null, params: p, warn: warn, kind: 'Bruker ESP/WinEPR' };
  }
  function headerFreq(s) {
    if (/mod/i.test(s)) return null;
    var m = s.match(/(?:MWFQ|freq\w*)[^\d]*([0-9.]+(?:e[+-]?\d+)?)\s*([kMG]?Hz)?/i); if (!m) return null;
    var v = parseFloat(m[1]), w = (m[2] || '').toLowerCase();
    if (w) v *= { hz: 1e-9, khz: 1e-6, mhz: 1e-3, ghz: 1 }[w]; else if (v > 1e6) v /= 1e9; else if (v > 1e3) v /= 1e3;
    return v >= 1 && v < 400 ? v : null;
  }
  function loadASCII(text, unit) {
    var rows = [], nu = null, warn = [], lines = text.split(EOL);
    var comma = lines.some(function (l) { return /^\s*[-+]?\d+,\d+(e[-+]?\d+)?[\s;]+[-+]?\d/i.test(l); }) && !lines.some(function (l) { return /^\s*[-+]?\d+\.\d+/.test(l); });
    lines.forEach(function (line) {
      var s = line.trim(); if (!s) return;
      if (nu == null) nu = headerFreq(s);
      var toks = (comma ? s.replace(/,/g, '.').split(/[\s;]+/) : s.split(/[,\s;]+/)).filter(function (t) { return t !== ''; }), vals = [];
      for (var i = 0; i < toks.length; i++) { var f = Number(toks[i]); if (!isFinite(f) && !/^[-+]?nan$/i.test(toks[i])) return; vals.push(f); }
      if (vals.length >= 2) rows.push(vals);
    });
    if (!rows.length) throw new Error('no numeric rows found in the text file');
    var c0 = 0;
    if (rows.length > 2 && rows.every(function (r, i) { return r.length >= 3 && r[0] === rows[0][0] + i; }) && rows[0][0] <= 1) { c0 = 1; warn.push('first column read as an index'); }
    var B = rows.map(function (r) { return r[c0]; }), y = rows.map(function (r) { return r[c0 + 1]; });
    var bmax = range(B)[1], u = (unit || '').toUpperCase();
    if (!u) u = bmax > 1500 ? 'G' : (bmax < 3 ? 'T' : 'MT');
    return { B_mT: B.map(function (b) { return u === 'G' ? b / 10 : (u === 'T' ? b * 1000 : b); }), y: y, nu_GHz: nu, modamp_mT: null, warn: warn, kind: 'text (' + (u === 'MT' ? 'mT' : u) + ')' };
  }
  function range(a) { var lo = Infinity, hi = -Infinity; for (var i = 0; i < a.length; i++) { if (a[i] < lo) lo = a[i]; if (a[i] > hi) hi = a[i]; } return [lo, hi]; }
  function check(s) {
    var n = s.y.length, B = [], y = [];
    for (var i = 0; i < n; i++) if (isFinite(s.B_mT[i]) && isFinite(s.y[i])) { B.push(s.B_mT[i]); y.push(s.y[i]); }
    if (n - y.length > 0.02 * n) throw new Error((n - y.length) + ' of ' + n + ' points are not numbers');
    if (y.length < n) s.warn.push((n - y.length) + ' non-numeric point' + (n - y.length > 1 ? 's' : '') + ' skipped');
    if (y.length < 50) throw new Error('only ' + y.length + ' points; at least 50 are needed');
    var rb = range(B), ry = range(y);
    if (!(rb[1] > rb[0])) throw new Error('the field axis does not change');
    if (!(ry[1] > ry[0])) throw new Error('the spectrum is flat');
    s.B_mT = B; s.y = y;
  }
  function clearResults() {
    last = null; table.innerHTML = emptyTable; notesEl.innerHTML = ''; noteEl.textContent = ''; esBox.hidden = true;
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  }
  function readFile(f, asText) { return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(r.result); }; r.onerror = function () { rej(new Error('could not read ' + f.name)); }; if (asText) r.readAsText(f, 'latin1'); else r.readAsArrayBuffer(f); }); }

  async function ingest(files, again) {
    rawFiles = files;
    var byExt = {}; files.forEach(function (f) { var m = f.name.match(/\.([^.]+)$/); byExt[(m ? m[1] : '').toLowerCase()] = f; });
    var s, used = files;
    if (byExt.dsc && byExt.dta) s = loadBES3T(await readFile(byExt.dsc, true), await readFile(byExt.dta, false), byExt.xgf ? await readFile(byExt.xgf, false) : null);
    else if (byExt.par && byExt.spc) s = loadESP(await readFile(byExt.par, true), await readFile(byExt.spc, false));
    else if (byExt.dsc || byExt.dta) throw new Error('Bruker BES3T needs both the .DSC and the .DTA file; drop them together');
    else if (byExt.par || byExt.spc) throw new Error('Bruker ESP needs both the .par and the .spc file; drop them together');
    else if (byExt.mat) throw new Error('.mat is not supported in the browser; export the field and spectrum as two-column text');
    else { used = [files[0]]; s = loadASCII(await readFile(files[0], true), unitSel.value); if (files.length > 1) s.warn.push('only the first of ' + files.length + ' files is used'); }
    check(s);
    s.name = used.map(function (f) { return f.name; }).join(' + ');
    spec = s;
    if (!again) {
      if (s.nu_GHz) { nuIn.value = s.nu_GHz.toFixed(5); typed.nu = false; } else if (!typed.nu) nuIn.value = '';
      if (s.modamp_mT) { maIn.value = s.modamp_mT.toFixed(3); typed.ma = false; } else if (!typed.ma) maIn.value = '';
    }
    var rb = range(s.B_mT);
    status(s.name + ': ' + s.kind + ', ' + s.B_mT.length + ' points, ' + rb[0].toFixed(1) + '–' + rb[1].toFixed(1) + ' mT' +
      (s.nu_GHz ? ', ν = ' + s.nu_GHz.toFixed(4) + ' GHz' : (nuIn.value ? ', frequency not in file: using ' + nuIn.value + ' GHz' : ', frequency not in file: enter it below')) +
      (s.modamp_mT ? ', ModAmp ' + s.modamp_mT.toFixed(3) + ' mT' : '') + '.' + (s.warn.length ? ' Note: ' + s.warn.join('; ') + '.' : ''));
    runBtn.disabled = false;
  }
  function handleFiles(list, again) {
    var files = Array.from(list || []); if (!files.length) return;
    clearResults();
    ingest(files, again).catch(function (e) { status('Could not read the file: ' + e.message, 'bad'); runBtn.disabled = true; spec = null; });
  }
  fileIn.addEventListener('change', function () { handleFiles(fileIn.files); fileIn.value = ''; });
  var chooseBtn = $('#up-choose'), exampleBtn = $('#up-example');
  if (chooseBtn) chooseBtn.addEventListener('click', function () { fileIn.click(); });
  drop.addEventListener('click', function (e) { if (e.target === fileIn) return; fileIn.click(); });
  if (exampleBtn) exampleBtn.addEventListener('click', function () {
    status('Loading the example…'); clearResults();
    fetch('superspinner/example_CuII.txt').then(function (r) { if (!r.ok) throw new Error('example file not found'); return r.text(); })
      .then(function (text) { return ingest([new File([text], 'example_CuII.txt', { type: 'text/plain' })]); })
      .catch(function (e) { status('Could not load the example: ' + e.message, 'bad'); });
  });
  ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('hot'); }); });
  ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('hot'); }); });
  drop.addEventListener('drop', function (e) { handleFiles(e.dataTransfer.files); });
  unitSel.addEventListener('change', function () { if (rawFiles) handleFiles(rawFiles, true); });
  nuIn.addEventListener('input', function () { typed.nu = nuIn.value !== ''; });
  maIn.addEventListener('input', function () { typed.ma = maIn.value !== ''; });

  // nucleus choices
  SS.NUCLEI.forEach(function (n) { var o = document.createElement('option'); o.value = n; o.textContent = n; nucSel.appendChild(o); });

  // analyse
  async function analyse() {
    if (!spec) return;
    var nu = parseFloat(nuIn.value);
    if (!(nu > 1 && nu < 400)) { status('Enter the microwave frequency in GHz.', 'bad'); nuIn.focus(); return; }
    runBtn.disabled = true;
    try {
      if (!SS.isReady()) await SS.load(status);
      status('Analyzing…');
      var s = { B_mT: spec.B_mT, y: spec.y, nu_GHz: nu };
      var ma = parseFloat(maIn.value), opt = { tta: ttaChk.checked ? 8 : 1, modamp: ma > 0 ? ma : 0, hintNuc: nucSel.value || null };
      var res = await SS.predict(s, opt);
      var fit = SS.reconstruct(res.pr, nu, ma > 0 ? ma : 0.1);
      last = { pre: res.pre, pr: res.pr, fit: fit, nu: nu, name: spec.name };
      render();
      status('Done: ' + res.pr.passes + ' forward pass' + (res.pr.passes > 1 ? 'es' : '') + ' in ' + res.pr.ms.toFixed(0) + ' ms.', 'ok');
    } catch (e) {
      console.error(e); status('Analysis failed: ' + (e && e.message || e), 'bad');
    } finally { runBtn.disabled = false; }
  }
  function pm(v, s, d) { return v.toFixed(d) + ' ± ' + s.toFixed(d); }
  function render() {
    if (!last) return;
    var pr = last.pr, m = SS.meta(), i, tr = [];
    SS.renderPlot(canvas, last.pre, pr, last.fit, fitChk.checked);
    var pn = pr.nucP[pr.nucIdx];
    tr.push('<tr><th>Center</th><td>' + pr.nucName + (pr.hinted ? ' (given)' : ' (' + Math.round(100 * pn) + '%)') + '</td></tr>');
    tr.push('<tr><th>Family</th><td>' + pr.famName + ' (' + Math.round(100 * Math.max.apply(null, pr.famP)) + '%)</td></tr>');
    for (i = 0; i < 3; i++) tr.push('<tr><th>g<sub>' + (i + 1) + '</sub></th><td>' + pm(pr.g[i], pr.gs[i], 4) + ' <span class="src">' + pr.gsrc[i] + '</span></td></tr>');
    if (pr.nucName !== 'none') for (i = 0; i < 3; i++) tr.push('<tr><th>A<sub>' + (i + 1) + '</sub> / MHz</th><td>' + pm(pr.A[i], pr.As[i], 0) + ' <span class="src">' + pr.asrc[i] + '</span></td></tr>');
    tr.push('<tr><th>Gaussian / Lorentzian FWHM / mT</th><td>' + pr.lwG.toFixed(3) + ' / ' + pr.lwL.toFixed(3) + '</td></tr>');
    tr.push('<tr><th>g-strain</th><td>' + pr.gS.map(function (v) { return v.toFixed(4); }).join(', ') + '</td></tr>');
    tr.push('<tr><th>H-strain / MHz</th><td>' + pr.HS.map(function (v) { return v.toFixed(0); }).join(', ') + '</td></tr>');
    if (pr.nucName !== 'none') tr.push('<tr><th>A-strain / MHz</th><td>' + pr.AS.map(function (v) { return v.toFixed(0); }).join(', ') + '</td></tr>');
    if (pr.shfName !== 'none' && pr.nshf > 0 && Math.max.apply(null, pr.shfP) > 0.5) tr.push('<tr><th>Ligand superhyperfine</th><td>' + pr.nshf + ' × ' + pr.shfName + ' (' + Math.round(100 * Math.max.apply(null, pr.shfP)) + '%)</td></tr>');
    var imps = []; pr.imp.forEach(function (p, k) { if (p >= 0.3) imps.push(m.impurity_names[k] + ' (p = ' + p.toFixed(2) + ')'); });
    tr.push('<tr><th>Secondary species</th><td>' + (imps.length ? imps.join('; ') : 'none detected (max p = ' + Math.max.apply(null, pr.imp).toFixed(2) + ')') + '</td></tr>');
    tr.push('<tr><th>Estimated SNR</th><td>' + (pr.snr < 10 ? pr.snr.toFixed(1) : Math.round(pr.snr)) + '</td></tr>');
    tr.push('<tr><th>Confidence</th><td>grade ' + pr.quality.grade + '</td></tr>');
    table.innerHTML = tr.join('');
    notesEl.innerHTML = pr.quality.notes.length ? pr.quality.notes.map(function (n) { return '<div class="note">' + n + '</div>'; }).join('') : '<div class="note ok">No acquisition warnings.</div>';
    noteEl.textContent = last.name + ' · window ' + ((SS.constants.B0 + last.pre.lo * SS.constants.DB) * last.nu / SS.constants.NU_REF).toFixed(1) + '–' + ((SS.constants.B0 + last.pre.hi * SS.constants.DB) * last.nu / SS.constants.NU_REF).toFixed(1) + ' mT · ' + Math.round(100 * last.pre.coverage) + '% of the canonical range covered';
    esText.textContent = SS.toEasySpin(pr);
    esBox.hidden = false;
  }
  runBtn.addEventListener('click', analyse);
  fitChk.addEventListener('change', render);
  window.addEventListener('resize', render);
  copyBtn.addEventListener('click', function () { navigator.clipboard && navigator.clipboard.writeText(esText.textContent).then(function () { copyBtn.textContent = 'Copied'; setTimeout(function () { copyBtn.textContent = 'Copy'; }, 1500); }); });

})();
