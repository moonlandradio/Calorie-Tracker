// Calories — a simple, free calorie tracker. All data stays in this browser (localStorage).
{
// Refuse to run inside another site's frame (stops clickjacking tricks).
if (window.top !== window.self) {
  document.body.textContent = 'Open this app directly, not inside another page.';
  throw new Error('framed');
}
const $ = id => document.getElementById(id);
const KEY = 'kcal.v1';
const OFF = 'https://world.openfoodfacts.org';
const fmt = n => Math.round(n).toLocaleString();
const r1 = n => Math.round(n * 10) / 10;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const dkey = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const num = v => { const x = parseFloat(v); return isFinite(x) && x >= 0 ? x : 0; };

// ---------- validation ----------
// Everything from storage, backups and the food database passes through these,
// so bad or hostile data can't crash the app, fill storage or skew totals.
const MAX_FOODS = 5000, MAX_DAYS = 3660, MAX_ITEMS = 300;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
const clamp = (v, max) => Math.min(num(v), max);
const ID = /^[a-z0-9]{1,40}$/i, DAY = /^\d{4}-\d{2}-\d{2}$/, CODE = /^\d{6,14}$/;
const validCode = v => { const c = String(v ?? ''); return CODE.test(c) ? c : undefined; };
function cleanFood(f, id) {
  if (!isObj(f)) return null;
  const base = f.base === '100g' ? '100g' : 'serving';
  const out = { id, name: str(f.name, 120) || 'Food', brand: str(f.brand, 80), base,
    serving_g: clamp(f.serving_g, 5000) || null,
    kcal: clamp(f.kcal, base === '100g' ? 1000 : 20000), p: clamp(f.p, 5000), c: clamp(f.c, 5000), f: clamp(f.f, 5000),
    last: clamp(f.last, 1e14), uses: Math.floor(clamp(f.uses, 1e7)) };
  const code = validCode(f.code); if (code) out.code = code;
  if (f.lastUnit === 'g' || f.lastUnit === 'serving') { out.lastUnit = f.lastUnit; out.lastQty = clamp(f.lastQty, 100000); }
  return out;
}
function cleanEntry(e) {
  if (!isObj(e) || !ID.test(String(e.id))) return null;
  const out = { id: String(e.id), name: str(e.name, 120) || 'Food', amt: str(e.amt, 40),
    kcal: clamp(e.kcal, 50000), p: clamp(e.p, 5000), c: clamp(e.c, 5000), f: clamp(e.f, 5000), t: clamp(e.t, 1e14) };
  if (ID.test(String(e.foodId))) out.foodId = String(e.foodId);
  return out;
}
function cleanState(d) {
  const out = { goal: 2000, foods: {}, days: {}, lastBackup: 0 };
  if (!isObj(d)) return out;
  const g = num(d.goal); if (g >= 500 && g <= 20000) out.goal = Math.round(g);
  out.lastBackup = clamp(d.lastBackup, 1e14);
  if (isObj(d.foods)) for (const k of Object.keys(d.foods).slice(0, MAX_FOODS)) {
    if (!ID.test(k)) continue;
    const f = cleanFood(d.foods[k], k); if (f) out.foods[k] = f;
  }
  if (isObj(d.days)) for (const k of Object.keys(d.days).slice(-MAX_DAYS)) {
    if (!DAY.test(k) || !Array.isArray(d.days[k])) continue;
    const items = d.days[k].slice(0, MAX_ITEMS).map(cleanEntry).filter(Boolean);
    if (items.length) out.days[k] = items;
  }
  return out;
}

// ---------- state ----------
let S = cleanState(null);
try { const raw = localStorage.getItem(KEY); if (raw) S = cleanState(JSON.parse(raw)); } catch (e) {}
let cur = new Date();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('Couldn’t save — storage is full or blocked.'); }
}
// Ask the browser not to clear our data under storage pressure.
try { navigator.storage?.persist?.(); } catch (e) {}

// ---------- render ----------
const dayItems = () => S.days[dkey(cur)] || [];
const defaultKcal = f => f.base === '100g' ? f.kcal * (f.serving_g || 100) / 100 : f.kcal;
function render() {
  const items = dayItems();
  const t = items.reduce((a, x) => (a.k += x.kcal, a.p += x.p || 0, a.c += x.c || 0, a.f += x.f || 0, a), { k: 0, p: 0, c: 0, f: 0 });
  const left = S.goal - t.k;
  $('left').textContent = fmt(Math.abs(left));
  $('leftLbl').textContent = left >= 0 ? 'calories left' : 'calories over';
  $('barFill').style.width = Math.min(100, t.k / S.goal * 100) + '%';
  $('eaten').textContent = fmt(t.k) + ' eaten';
  $('goalTxt').textContent = 'Goal ' + fmt(S.goal);
  $('mp').textContent = Math.round(t.p) + 'g';
  $('mc').textContent = Math.round(t.c) + 'g';
  $('mf').textContent = Math.round(t.f) + 'g';

  const today = dkey(new Date()), k = dkey(cur);
  const y = new Date(); y.setDate(y.getDate() - 1);
  const label = k === today ? 'Today' : k === dkey(y) ? 'Yesterday' : cur.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  $('day').textContent = label;
  $('logTitle').textContent = (k === today ? "Today's" : label + "'s") + ' food';
  $('next').disabled = k >= today;

  const log = $('log'); log.textContent = '';
  if (!items.length) {
    const li = document.createElement('li'); li.className = 'empty';
    li.textContent = 'Nothing logged yet. Scan a barcode or add a food.'; log.append(li);
  }
  items.slice().reverse().forEach(x => {
    const li = document.createElement('li');
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = x.name;
    const sm = document.createElement('small'); sm.textContent = x.amt || ''; nm.append(sm);
    const kc = document.createElement('div'); kc.className = 'kc'; kc.textContent = fmt(x.kcal);
    const del = document.createElement('button'); del.textContent = '×';
    del.setAttribute('aria-label', 'Remove ' + x.name);
    del.onclick = () => removeEntry(x.id);
    li.append(nm, kc, del); log.append(li);
  });

  const rec = Object.values(S.foods).sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, 12);
  $('recentSec').hidden = !rec.length;
  const box = $('recent'); box.textContent = '';
  rec.forEach(f => {
    const b = document.createElement('button'); b.textContent = f.name;
    const sm = document.createElement('small'); sm.textContent = fmt(defaultKcal(f)) + ' kcal'; b.append(sm);
    b.onclick = () => openAmount(f);
    box.append(b);
  });

  const days = S.lastBackup ? Math.floor((Date.now() - S.lastBackup) / 864e5) : null;
  $('backupTxt').textContent = 'Your log is stored only on this phone. ' +
    (days === null ? 'Save a backup now and then (to Files or iCloud Drive).' : 'Last backup: ' + (days === 0 ? 'today.' : days + ' day' + (days === 1 ? '' : 's') + ' ago.'));
}

// ---------- entries ----------
function addEntry(e) {
  const k = dkey(cur);
  (S.days[k] = S.days[k] || []).push(e);
  save(); render();
  toast('Added ' + fmt(e.kcal) + ' kcal', () => removeEntry(e.id, true));
}
function removeEntry(id, silent) {
  const k = dkey(cur), list = S.days[k] || [], i = list.findIndex(x => x.id === id);
  if (i < 0) return;
  const [gone] = list.splice(i, 1);
  save(); render();
  if (!silent) toast('Removed ' + gone.name, () => { list.splice(i, 0, gone); save(); render(); });
}

// ---------- toast ----------
let tt;
function toast(msg, undo) {
  $('toastTxt').textContent = msg;
  $('toastBtn').hidden = !undo;
  $('toastBtn').onclick = () => { undo && undo(); $('toast').classList.remove('on'); };
  $('toast').classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 4500);
}

// ---------- sheets ----------
const open = id => $(id).classList.add('on');
const close = id => $(id).classList.remove('on');
document.querySelectorAll('.veil').forEach(v => v.addEventListener('click', e => {
  if (e.target === v) { close(v.id); if (v.id === 'scanSheet') stopCam(); }
}));
addEventListener('keydown', e => {
  if (e.key === 'Escape') { document.querySelectorAll('.veil.on').forEach(v => close(v.id)); stopCam(); }
});

// ---------- amount sheet ----------
let af = null;
function openAmount(f) {
  af = f;
  $('aName').textContent = f.name;
  const per = f.base === '100g' ? fmt(f.kcal) + ' kcal per 100 g' : fmt(f.kcal) + ' kcal per serving';
  $('aInfo').textContent = [f.brand, per, f.serving_g ? 'serving ' + r1(f.serving_g) + ' g' : ''].filter(Boolean).join(' · ');
  const u = $('aUnit'); u.textContent = '';
  const opts = f.serving_g ? [['serving', 'servings'], ['g', 'grams / ml']] : f.base === '100g' ? [['g', 'grams / ml']] : [['serving', 'servings']];
  opts.forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; u.append(o); });
  const lu = f.lastUnit && opts.some(o => o[0] === f.lastUnit) ? f.lastUnit : opts[0][0];
  u.value = lu;
  $('aQty').value = f.lastQty && f.lastUnit === lu ? f.lastQty : (lu === 'g' ? (f.serving_g || 100) : 1);
  calcAmount(); open('amtSheet');
}
function factor() {
  const q = num($('aQty').value), u = $('aUnit').value, f = af;
  const grams = u === 'g' ? q : q * (f.serving_g || 0);
  if (f.base === '100g') return grams / 100;
  return u === 'serving' ? q : (f.serving_g ? q / f.serving_g : 0);
}
function calcAmount() {
  const k = factor(), f = af;
  $('aKcal').textContent = fmt(f.kcal * k);
  $('aMac').textContent = 'P ' + r1((f.p || 0) * k) + 'g · C ' + r1((f.c || 0) * k) + 'g · F ' + r1((f.f || 0) * k) + 'g';
}
$('aQty').addEventListener('input', calcAmount);
$('aUnit').addEventListener('change', () => { $('aQty').value = $('aUnit').value === 'g' ? (af.serving_g || 100) : 1; calcAmount(); });
$('aClose').onclick = () => close('amtSheet');
$('aEdit').onclick = () => { close('amtSheet'); openFood(af); };
$('aAdd').onclick = () => {
  const k = factor(), f = af, q = clamp($('aQty').value, 100000), u = $('aUnit').value;
  if (!q) { $('aQty').focus(); return; }
  f.last = Date.now(); f.lastQty = q; f.lastUnit = u; f.uses = (f.uses || 0) + 1;
  S.foods[f.id] = f;
  addEntry(cleanEntry({ id: uid(), foodId: f.id, name: f.name, amt: u === 'g' ? r1(q) + ' g' : r1(q) + (q === 1 ? ' serving' : ' servings'),
    kcal: f.kcal * k, p: (f.p || 0) * k, c: (f.c || 0) * k, f: (f.f || 0) * k, t: Date.now() }));
  close('amtSheet');
};

// ---------- food sheet ----------
let ef = null, online = [];
function openFood(f, msg) {
  ef = f || null;
  $('fTitle').textContent = f && f.id && S.foods[f.id] ? 'Edit food' : f ? 'New food' : 'Add food';
  $('searchBox').hidden = !!f;
  $('fName').value = f?.name || ''; $('fBase').value = f?.base || 'serving';
  $('fServ').value = f?.serving_g ?? ''; $('fKcal').value = f?.kcal != null ? r1(f.kcal) : '';
  $('fP').value = f?.p != null ? r1(f.p) : ''; $('fC').value = f?.c != null ? r1(f.c) : ''; $('fF').value = f?.f != null ? r1(f.f) : '';
  $('fMsg').textContent = msg || ''; $('fMsg').className = 'msg';
  $('fSearch').value = ''; online = []; $('sMsg').textContent = ''; searchFoods();
  open('foodSheet');
}
function resultRow(f, onPick, sub) {
  const li = document.createElement('li'), b = document.createElement('button');
  const n = document.createElement('span'); n.textContent = f.name;
  if (sub) { const s2 = document.createElement('span'); s2.className = 'sub2'; s2.textContent = sub; n.append(s2); }
  const s = document.createElement('small'); s.textContent = fmt(defaultKcal(f)) + ' kcal';
  b.append(n, s); b.onclick = onPick; li.append(b); return li;
}
function searchFoods() {
  const q = $('fSearch').value.trim().toLowerCase();
  const list = Object.values(S.foods).filter(f => !q || (f.name + ' ' + (f.brand || '')).toLowerCase().includes(q))
    .sort((a, b) => (b.uses || 0) - (a.uses || 0)).slice(0, 30);
  const ul = $('fResults'); ul.textContent = '';
  list.forEach(f => ul.append(resultRow(f, () => { close('foodSheet'); openAmount(f); }, f.brand)));
  online.forEach(f => ul.append(resultRow(f, () => {
    const saved = Object.values(S.foods).find(x => x.code && x.code === f.code);
    const food = saved || f;
    S.foods[food.id] = food; save();
    close('foodSheet'); openAmount(food);
  }, [f.brand, 'Open Food Facts'].filter(Boolean).join(' · '))));
}
$('fSearch').addEventListener('input', () => { online = []; $('sMsg').textContent = ''; searchFoods(); });
$('fSearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onlineSearch(); } });
$('fOnline').onclick = onlineSearch;
async function onlineSearch() {
  const q = $('fSearch').value.trim();
  if (q.length < 2) { $('sMsg').textContent = 'Type a food name first, e.g. “greek yogurt”.'; $('fSearch').focus(); return; }
  $('fSearch').blur();
  $('sMsg').innerHTML = '<span class="spin"></span>'; $('sMsg').append('Searching Open Food Facts…');
  try {
    const url = OFF + '/cgi/search.pl?search_simple=1&action=process&json=1&page_size=25&search_terms=' + encodeURIComponent(q) +
      '&fields=code,product_name,brands,nutriments,serving_quantity';
    const j = await getJSON(url, 15000);
    online = (isObj(j) && Array.isArray(j.products) ? j.products.slice(0, 25) : []).map(offToFood).filter(Boolean);
    $('sMsg').textContent = online.length ? '' : 'No matches online. Enter it below instead.';
  } catch (e) {
    online = [];
    $('sMsg').textContent = navigator.onLine === false ? 'You’re offline. Enter it below instead.' : 'Search didn’t respond. Try again or enter it below.';
  }
  searchFoods();
}
$('addBtn').onclick = () => openFood(null);
$('fClose').onclick = () => close('foodSheet');
$('fSave').onclick = () => {
  const kcal = num($('fKcal').value), name = $('fName').value.trim();
  if (!$('fKcal').value) { $('fMsg').textContent = 'Enter the calories.'; $('fMsg').className = 'msg err'; $('fKcal').focus(); return; }
  const id = ef?.id || uid();
  const f = cleanFood(Object.assign({}, ef || {}, { name: name || 'Quick add', base: $('fBase').value,
    serving_g: $('fServ').value, kcal, p: $('fP').value, c: $('fC').value, f: $('fF').value }), id);
  close('foodSheet');
  if (name) { S.foods[f.id] = f; save(); }
  openAmount(f);
};

// ---------- goal ----------
$('goalBtn').onclick = () => { $('gIn').value = S.goal; open('goalSheet'); };
$('gClose').onclick = () => close('goalSheet');
$('gSave').onclick = () => { const g = num($('gIn').value); if (g >= 500 && g <= 20000) { S.goal = Math.round(g); save(); render(); } close('goalSheet'); };

// ---------- days ----------
$('prev').onclick = () => { cur.setDate(cur.getDate() - 1); render(); };
$('next').onclick = () => { if (dkey(cur) < dkey(new Date())) { cur.setDate(cur.getDate() + 1); render(); } };
// When the app comes back after midnight, jump to the new day.
let shown = dkey(new Date());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = dkey(new Date());
  if (now !== shown) { if (dkey(cur) === shown) cur = new Date(); shown = now; render(); }
});

// ---------- Open Food Facts ----------
async function getJSON(url, ms) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); }
  finally { clearTimeout(tm); }
}
function offToFood(p) {
  const n = isObj(p) && p.nutriments;
  if (!isObj(n)) return null;
  let kcal = n['energy-kcal_100g'];
  if ((kcal == null || kcal === '') && n['energy_100g'] != null) kcal = num(n['energy_100g']) / 4.184; // kJ → kcal
  if (kcal == null || kcal === '' || !isFinite(parseFloat(kcal))) return null;
  const code = validCode(p.code);
  return cleanFood({ code, name: str(p.product_name, 120) || 'Product ' + (code || ''), brand: str(p.brands, 400).split(',')[0],
    base: '100g', serving_g: p.serving_quantity, kcal, p: n.proteins_100g, c: n.carbohydrates_100g, f: n.fat_100g }, uid());
}
async function offLookup(code) {
  const j = await getJSON(OFF + '/api/v2/product/' + encodeURIComponent(code) + '.json?fields=code,product_name,brands,nutriments,serving_quantity', 10000);
  if (!isObj(j) || j.status !== 1 || !isObj(j.product)) return null;
  return offToFood(Object.assign({}, j.product, { code }));
}

// ---------- scanning ----------
let reader = null, scanning = false;
function getReader() {
  if (reader || !self.ZXing) return reader;
  const Z = ZXing, hints = new Map();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E, Z.BarcodeFormat.CODE_128]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  reader = new Z.BrowserMultiFormatReader(hints, 250);
  return reader;
}
function stopCam() { scanning = false; try { reader && reader.reset(); } catch (e) {} }
function scanMsg(t, err) { $('scanMsg').textContent = t; $('scanMsg').className = 'msg' + (err ? ' err' : ''); }
$('scanBtn').onclick = async () => {
  $('codeIn').value = ''; $('camBox').hidden = false;
  scanMsg('Starting camera…'); open('scanSheet');
  stopCam();
  const r = getReader();
  if (!r) { $('camBox').hidden = true; scanMsg('The scanner couldn’t load. Type the barcode number below.', true); return; }
  if (!navigator.mediaDevices?.getUserMedia) { camFail(); return; }
  try {
    scanning = true;
    await r.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } }, $('video'), res => {
      if (res && scanning) { stopCam(); navigator.vibrate?.(60); found(res.getText()); }
    });
    if (scanning) scanMsg('Point the camera at the barcode.');
  } catch (e) { camFail(e); }
};
function camFail(e) {
  stopCam(); $('camBox').hidden = true;
  scanMsg(e && e.name === 'NotAllowedError'
    ? 'Camera access is off. Allow it in Settings › Safari › Camera, or take a photo / type the number below.'
    : 'Live camera isn’t available. Take a photo of the barcode instead, or type its number.', true);
}
$('scanClose').onclick = () => { stopCam(); close('scanSheet'); };
$('photoBtn').onclick = () => $('photoIn').click();
$('photoIn').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  stopCam(); $('camBox').hidden = true; scanMsg('Reading barcode…');
  let code = null;
  try {
    if ('BarcodeDetector' in self) {
      const bd = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'] });
      const res = await bd.detect(await createImageBitmap(file));
      if (res[0]) code = res[0].rawValue;
    }
  } catch (err) {}
  if (!code && getReader()) {
    for (const size of [1400, 900, 2200]) {
      const url = URL.createObjectURL(await shrink(file, size));
      try { code = (await getReader().decodeFromImageUrl(url)).getText(); } catch (err) {}
      URL.revokeObjectURL(url);
      if (code) break;
    }
  }
  if (code) found(code);
  else scanMsg('Couldn’t read a barcode in that photo. Try again closer, with the lines sharp and well lit.', true);
};
$('codeGo').onclick = () => {
  const c = $('codeIn').value.replace(/\D/g, '');
  if (validCode(c)) { stopCam(); found(c); } else scanMsg('Enter the full 8–13 digit number under the barcode.', true);
};
$('codeIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('codeGo').click(); });

async function found(raw) {
  const code = validCode(String(raw ?? '').trim());
  if (!code) { scanMsg('That isn’t a food barcode. Scan the barcode on the packet, or type its number.', true); $('camBox').hidden = true; return; }
  const known = Object.values(S.foods).find(f => f.code === code);
  if (known) { close('scanSheet'); openAmount(known); return; }
  $('camBox').hidden = true;
  $('scanMsg').innerHTML = '<span class="spin"></span>'; $('scanMsg').append('Looking up ' + code + '…'); $('scanMsg').className = 'msg';
  let p = null, failed = false;
  try { p = await offLookup(code); } catch (e) { failed = true; }
  close('scanSheet');
  if (p) {
    S.foods[p.id] = p; save();
    openAmount(p);
  } else {
    openFood({ code, base: '100g', name: '' }, failed
      ? 'Couldn’t reach the food database (offline?). Enter it from the label — it’ll be remembered for barcode ' + code + '.'
      : 'Barcode ' + code + ' isn’t in Open Food Facts yet. Enter it from the label once and it’ll be remembered.');
  }
}

function shrink(file, max) {
  return new Promise(res => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(b => res(b || file), 'image/jpeg', 0.9);
    };
    img.onerror = () => { URL.revokeObjectURL(url); res(file); };
    img.src = url;
  });
}

// ---------- backup / restore ----------
$('exportBtn').onclick = async () => {
  const data = JSON.stringify({ app: 'calories', version: 1, exported: new Date().toISOString(), data: S }, null, 1);
  const name = 'calories-backup-' + dkey(new Date()) + '.json';
  const file = new File([data], name, { type: 'application/json' });
  let ok = false;
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); ok = true; }
  } catch (e) { if (e.name === 'AbortError') return; }
  if (!ok) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  S.lastBackup = Date.now(); save(); render();
  toast('Backup saved');
};
let pending = null;
$('importBtn').onclick = () => $('importIn').click();
$('importIn').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw 0;
    const j = JSON.parse(await file.text());
    const d = isObj(j) && isObj(j.data) ? j.data : j;
    if (!isObj(d) || !isObj(d.days) || !isObj(d.foods)) throw 0;
    pending = cleanState(d);
    const nd = Object.keys(pending.days).length;
    $('restoreTxt').textContent = 'This backup has ' + nd + ' day' + (nd === 1 ? '' : 's') + ' of logs and ' + Object.keys(pending.foods).length + ' saved foods. Merge keeps everything on this phone and adds what’s missing; Replace swaps it all for the backup.';
    open('restoreSheet');
  } catch (err) { toast('That file isn’t a Calories backup.'); }
};
$('rClose').onclick = () => { pending = null; close('restoreSheet'); };
$('rReplace').onclick = () => { if (!pending) return; const lb = S.lastBackup; S = pending; S.lastBackup = lb; done(); };
$('rMerge').onclick = () => {
  if (!pending) return;
  for (const id of Object.keys(pending.foods)) if (!own(S.foods, id)) S.foods[id] = pending.foods[id];
  for (const k of Object.keys(pending.days)) {
    const mine = own(S.days, k) ? S.days[k] : [], ids = new Set(mine.map(x => x.id));
    S.days[k] = mine.concat(pending.days[k].filter(x => !ids.has(x.id))).slice(0, MAX_ITEMS);
  }
  S = cleanState(S);
  done();
};
function done() { pending = null; save(); close('restoreSheet'); render(); toast('Backup restored'); }

// ---------- offline support ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

render();
}
