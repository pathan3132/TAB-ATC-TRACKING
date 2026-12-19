const API_URL = 'https://script.google.com/macros/s/AKfycbyt33CsF4JOI7-EfZi9IxfcdMs6w8bdLySnZjmDnOdSOo0xFFLGaQbSuA48Q5QbvSQ/exec';

let ME = JSON.parse(localStorage.getItem('atc_me') || 'null');
let D = { Vehicles: [], Trips: [], Receipts: [], Expenses: [] };
let CUR = { p: 'home' }, FM = null;

const $ = s => document.querySelector(s);
const n = v => Number(v) || 0;
const sum = (a, k) => a.reduce((s, x) => s + n(x[k]), 0);
const inr = v => '₹' + n(v).toLocaleString('en-IN');
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let tt; const msg = (t, err) => { const m = $('#toast'); clearTimeout(tt); if (!t) return m.classList.remove('show'); m.textContent = t; m.className = 'show' + (err ? ' err' : ''); tt = setTimeout(() => m.classList.remove('show'), err ? 4500 : 2200); };
const byDate = a => [...a].sort((x, y) => (x.Date < y.Date ? 1 : -1));

// ---------- field definitions: [key, label, type, required, options] ----------
const F = {
  Vehicles: { t: 'Vehicle', f: [['VehicleNo', 'Vehicle number', 'text', 1], ['EngineNo', 'Engine number'], ['ChassisNo', 'Chassis number'], ['OwnerName', 'Owner name', 'text', 1], ['OwnerContact', 'Owner contact', 'tel']] },
  Trips: { t: 'Trip', f: [['Date', 'Date', 'date', 1], ['VehicleID', 'Vehicle', 'vehicle', 1], ['Party', 'Party name', 'text', 1], ['From', 'From', 'text', 1], ['To', 'To', 'text', 1], ['Freight', 'Freight amount (₹)', 'number', 1], ['Chakkar', 'Chakkar (round) - pichli trip ke saath jodna ho to chuno', 'chakkar']] },
  Expenses: { t: 'Expense', f: [['Date', 'Date', 'date', 1], ['Type', 'Expense type (type or tap)', 'combo', 1, ['Diesel', 'FASTag', 'Driver Payment', 'Driver Bhatta', 'Repair', 'Toll', 'Loading', 'Unloading', 'Police/RTO', 'Other']], ['Amount', 'Amount (₹)', 'number', 1], ['Remark', 'Remark (optional)']] },
  Receipts: { t: 'Payment', f: [['Date', 'Date', 'date', 1], ['Amount', 'Amount received (₹)', 'number', 1], ['Mode', 'Mode', 'select', 1, ['Cash', 'UPI', 'Bank Transfer', 'Cheque']], ['Note', 'Note (optional) - advance, part payment...', 'combo', 0, ['Advance', 'Part payment', 'Final payment', 'Balance']]] }
};

function field([k, l, t, r, o], v) {
  const rq = r ? ' required' : '';
  if (t === 'vehicle') o = D.Vehicles.map(x => [x.ID, x.VehicleNo + ' - ' + x.OwnerName]);
  if (t === 'chakkar') { o = [['', 'New chakkar (alag hisab)'], ...groupCk().slice(0, 40).map(c => [c.key, c.legs[0].VehicleNo + ' | ' + chain(c.legs) + ' | ' + c.last])]; t = 'select'; }
  if (t === 'combo') {
    const opts = k === 'Type' ? [...new Set([...o, ...D.Expenses.map(x => x.Type)])].filter(Boolean) : o;
    return `<label>${l}<input name="${k}" value="${esc(v)}" autocomplete="off" placeholder="Type here or tap below"${rq}></label><div class="chips">${opts.map(x => `<button type="button" class="chip pick${x === v ? ' on' : ''}" data-act="pick" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>`;
  }
  if (t === 'select' || t === 'vehicle') return `<label>${l}<select name="${k}"${rq}>${t === 'vehicle' ? '<option value="">Select vehicle</option>' : ''}${o.map(x => { const [a, b] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(a)}"${a === v ? ' selected' : ''}>${esc(b)}</option>`; }).join('')}</select></label>`;
  return `<label>${l}<input name="${k}" type="${t || 'text'}" value="${esc(v)}"${rq}${t === 'number' ? ' inputmode="decimal" min="0" step="any"' : ''}></label>`;
}
const fields = (sheet, row = {}) => F[sheet].f.map(f => field(f, row[f[0]] ?? (f[0] === 'Date' ? today() : ''))).join('');

// ---------- data ----------
async function api(action, extra = {}) {
  const res = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ action, token: ME && ME.token, ...extra }) });
  let j; try { j = await res.json(); } catch (e) { throw new Error('Server error. Redeploy the Apps Script as a new version.'); }
  if (!j.ok) throw new Error(j.error);
  return j;
}
function fail(err) {
  if (err.message === 'AUTH') return showLogin('Session expired. Please sign in again.');
  msg(err.message === 'Failed to fetch' ? 'Check your internet connection' : err.message, true);
}
async function save(sheet, id, data) {
  if (id) { await api('update', { sheet, id, data }); Object.assign(D[sheet].find(x => x.ID === id), data); }
  else { const j = await api('add', { sheet, data }); D[sheet].push({ ID: j.id, ...data }); }
}
async function del(sheet, id) {
  await api('delete', { sheet, id });
  D[sheet] = D[sheet].filter(x => x.ID !== id);
  if (sheet === 'Trips') { D.Receipts = D.Receipts.filter(x => x.TripID !== id); D.Expenses = D.Expenses.filter(x => x.TripID !== id); }
}
function calc(t) {
  const R = D.Receipts.filter(x => x.TripID === t.ID), E = D.Expenses.filter(x => x.TripID === t.ID);
  const rec = sum(R, 'Amount'), spent = sum(E, 'Amount');
  return { R, E, rec, spent, due: n(t.Freight) - rec, profit: n(t.Freight) - spent };
}

// ---------- chakkar (round = many trips of one vehicle) ----------
const ck = t => t.Chakkar || t.ID;
const cmpD = (x, y) => (x.Date > y.Date ? 1 : x.Date < y.Date ? -1 : 0);
function chain(legs) { let s = ''; legs.forEach((t, i) => { s += i && legs[i - 1].To === t.From ? ' → ' + t.To : (i ? '  •  ' : '') + t.From + ' → ' + t.To; }); return s; }
function groupCk(trips = D.Trips) {
  const g = {}; trips.forEach(t => (g[ck(t)] = g[ck(t)] || []).push(t));
  return Object.entries(g).map(([key, legs]) => { legs.sort(cmpD); return { key, legs, last: legs[legs.length - 1].Date, a: agg(legs) }; }).sort((x, y) => (x.last < y.last ? 1 : x.last > y.last ? -1 : 0));
}
function ckCard(c) {
  const a = c.a, f = c.legs[0];
  return `<button class="card tap" data-act="ock" data-id="${esc(c.key)}"><div class="top"><span class="vno">${esc(f.VehicleNo)}</span><b>${inr(a.freight)}</b></div><div class="route">${esc(chain(c.legs))}</div><div class="top tpl"><span>${a.n} trips | Expenses <b>${inr(a.spent)}</b></span><b class="${plCls(a.profit)}">${plWord(a.profit)} ${inr(Math.abs(a.profit))}</b></div><div class="top"><small>Chakkar | ${esc(f.Date)} to ${esc(c.last)}</small><span class="chip ${a.due > 0 ? 'red' : 'green'}">${a.due > 0 ? 'Due ' + inr(a.due) : 'Settled'}</span></div></button>`;
}
const ckList = lim => { const g = groupCk().slice(0, lim); return g.map(c => c.legs.length > 1 ? ckCard(c) : tripCard(c.legs[0])).join(''); };

// ---------- screens ----------
function tripCard(t) {
  const c = calc(t);
  return `<button class="card tap" data-act="open" data-id="${t.ID}"><div class="top"><span class="vno">${esc(t.VehicleNo)}</span><b>${inr(t.Freight)}</b></div><div class="route">${esc(t.From)} → ${esc(t.To)}</div><div class="top tpl"><span>Expenses <b>${inr(c.spent)}</b></span><b class="${c.profit < 0 ? 'red' : 'green'}">${c.profit < 0 ? 'Loss' : 'Profit'} ${inr(Math.abs(c.profit))}</b></div><div class="top"><small>${esc(t.Party)} | ${esc(t.Date)}</small><span class="chip ${c.due > 0 ? 'red' : 'green'}">${c.due > 0 ? 'Due ' + inr(c.due) : 'Settled'}</span></div></button>`;
}

// ---------- period (month / all time) + accounting helpers ----------
let PER = today().slice(0, 7);                       // 'YYYY-MM' or 'all'
const inPer = t => PER === 'all' || String(t.Date).startsWith(PER);
const mLabel = m => new Date(m + '-01T00:00').toLocaleString('en-IN', { month: 'long', year: 'numeric' });
const shiftM = (m, d) => { const [y, mo] = m.split('-').map(Number), x = new Date(y, mo - 1 + d, 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); };
const perName = () => PER === 'all' ? 'All time' : mLabel(PER);
const plWord = v => v < 0 ? 'Loss' : 'Profit';
const plCls = v => v < 0 ? 'red' : 'green';
function agg(trips) {
  const cs = trips.map(calc), freight = sum(trips, 'Freight'), spent = cs.reduce((s, c) => s + c.spent, 0), rec = cs.reduce((s, c) => s + c.rec, 0);
  return { n: trips.length, freight, spent, rec, due: cs.reduce((s, c) => s + Math.max(c.due, 0), 0), profit: freight - spent, cs };
}
function perBar() {
  const all = PER === 'all';
  return `<div class="chips" style="margin:12px 0 8px"><button class="chip pick${all ? '' : ' on'}" data-act="pmode" data-m="${all ? today().slice(0, 7) : PER}">Monthly</button><button class="chip pick${all ? ' on' : ''}" data-act="pmode" data-m="all">All time</button></div>` +
    (all ? '' : `<div class="card top" style="padding:4px 8px"><button class="x pn" data-act="pshift" data-d="-1" aria-label="Previous month">‹</button><b>${mLabel(PER)}</b><button class="x pn" data-act="pshift" data-d="1" aria-label="Next month">›</button></div>`);
}
function hero(a) {
  return `<div class="hero"><small>${perName()} ${plWord(a.profit)}</small><b style="color:${a.profit < 0 ? '#ff9a9a' : '#7ff0b0'}">${inr(Math.abs(a.profit))}</b>
    <div class="row"><div><small>Freight</small><b>${inr(a.freight)}</b></div><div><small>Expenses</small><b>${inr(a.spent)}</b></div><div><small>Trips</small><b>${a.n}</b></div></div></div>`;
}
function monthRows(trips) {
  const g = {}; trips.forEach(t => { const k = String(t.Date).slice(0, 7); (g[k] = g[k] || []).push(t); });
  const ks = Object.keys(g).sort().reverse();
  return ks.length ? ks.map(k => { const a = agg(g[k]); return `<button class="card tap" data-act="pset" data-m="${k}"><div class="top"><b>${mLabel(k)}</b><b class="${plCls(a.profit)}">${plWord(a.profit)} ${inr(Math.abs(a.profit))}</b></div><small>${a.n} trips | Freight ${inr(a.freight)} | Expenses ${inr(a.spent)}</small></button>`; }).join('') : '<p class="empty">No trips yet.</p>';
}

function rHome() {
  const orph = [...D.Receipts, ...D.Expenses].filter(x => !D.Trips.some(t => t.ID === x.TripID)).length;
  const warn = orph ? `<div class="card warn">${orph} expense/payment entries are not linked to any trip. Check the TripID column in your Google Sheet.</div>` : '';
  const pt = D.Trips.filter(inPer), a = agg(pt);
  const vrows = D.Vehicles.map(v => ({ v, a: agg(pt.filter(t => t.VehicleID === v.ID)) })).sort((x, y) => y.a.profit - x.a.profit)
    .map(({ v, a }) => `<button class="card tap" data-act="ov" data-id="${v.ID}"><div class="top"><span class="vno">${esc(v.VehicleNo)}</span><b class="${a.n ? plCls(a.profit) : ''}">${a.n ? plWord(a.profit) + ' ' + inr(Math.abs(a.profit)) : '-'}</b></div><small style="margin-top:6px">${a.n} trips | Freight ${inr(a.freight)} | Expenses ${inr(a.spent)}</small></button>`).join('');
  $('#home').innerHTML = `<div class="bar"><button class="btn a" data-act="add" data-s="Trips">+ New Trip</button><button class="btn" data-act="add" data-s="Vehicles">+ Add Vehicle</button></div>
  ${warn}${perBar()}${hero(a)}
  <div class="stats"><div><small>Due from parties</small><b class="red">${inr(a.due)}</b></div><div><small>Vehicles</small><b>${D.Vehicles.length}</b></div></div>
  <h2>Vehicle-wise hisab (${perName()})</h2>${vrows || '<p class="empty">No vehicles yet.</p>'}
  ${PER === 'all' ? `<h2>Month-wise hisab</h2>${monthRows(D.Trips)}` : ''}
  <h2>Recent trips / chakkar</h2>${D.Trips.length ? ckList(8) : '<p class="empty">No trips yet. Tap "New Trip" to start.</p>'}`;
}

function rVehicles() {
  $('#vehicles').innerHTML = `<div class="bar"><button class="btn a" data-act="add" data-s="Vehicles">+ Add Vehicle</button></div>` +
    (D.Vehicles.length ? D.Vehicles.map(v => { const vt = D.Trips.filter(t => t.VehicleID === v.ID), a = agg(vt); return `<div class="card"><div class="top"><span class="vno">${esc(v.VehicleNo)}</span><small>${vt.length} trips</small></div>
    <small style="margin-top:6px">Engine: ${esc(v.EngineNo) || '-'} | Chassis: ${esc(v.ChassisNo) || '-'}</small>
    <div>Owner: <b>${esc(v.OwnerName)}</b> ${v.OwnerContact ? `<a href="tel:${esc(v.OwnerContact)}">${esc(v.OwnerContact)}</a>` : ''}</div>
    ${vt.length ? `<div style="margin-top:6px">Total ${plWord(a.profit)}: <b class="${plCls(a.profit)}">${inr(Math.abs(a.profit))}</b></div>` : ''}
    <div class="acts"><button class="btn" data-act="ov" data-id="${v.ID}">Hisab</button><button class="btn o" data-act="edit" data-s="Vehicles" data-id="${v.ID}">Edit</button><button class="btn o d" data-act="del" data-s="Vehicles" data-id="${v.ID}">Delete</button></div></div>`; }).join('') : '<p class="empty">No vehicles yet.</p>');
}

function rVehicle(id) {
  const v = D.Vehicles.find(x => x.ID === id);
  if (!v) return go('vehicles');
  const vt = D.Trips.filter(t => t.VehicleID === id), pt = vt.filter(inPer), a = agg(pt);
  const by = {}; a.cs.forEach(c => c.E.forEach(e => { const k = e.Type || 'Other'; by[k] = (by[k] || 0) + n(e.Amount); }));
  const exp = Object.entries(by).sort((x, y) => y[1] - x[1]).map(([k, val]) => `<div class="card entry"><span>${esc(k)}</span><b>${inr(val)}</b></div>`).join('');
  $('#vehicle').innerHTML = `<div class="bar"><button class="btn o" data-go="vehicles">Back</button><button class="btn o" data-act="edit" data-s="Vehicles" data-id="${v.ID}">Edit</button></div>
  <span class="vno">${esc(v.VehicleNo)}</span><small class="sub" style="margin-top:6px">Owner: ${esc(v.OwnerName)}</small>
  ${perBar()}${hero(a)}
  <div class="sum" style="margin-top:12px">
    <div class="r"><span>Freight</span><b>${inr(a.freight)}</b></div>
    <div class="r"><span>Received from parties</span><span>${inr(a.rec)}</span></div>
    <div class="r"><span>Balance due</span><b>${inr(a.due)}</b></div>
    <div class="r"><span>Total expenses</span><span>${inr(a.spent)}</span></div>
    <div class="r big"><span>${plWord(a.profit)}</span><span${a.profit < 0 ? ' style="color:#ff9a9a"' : ''}>${inr(Math.abs(a.profit))}</span></div>
  </div>
  <h2>Expense breakdown</h2>${exp || '<p class="empty">No expenses in this period.</p>'}
  ${PER === 'all' ? `<h2>Month-wise hisab</h2>${monthRows(vt)}` : ''}
  <h2>Trips (${perName()})</h2>${pt.length ? byDate(pt).map(tripCard).join('') : '<p class="empty">No trips in this period.</p>'}`;
}

function rChakkar(key) {
  const legs = D.Trips.filter(t => ck(t) === key).sort(cmpD);
  if (!legs.length) return go('trips');
  const a = agg(legs), last = legs[legs.length - 1];
  const by = {}; a.cs.forEach(c => c.E.forEach(e => { const k = e.Type || 'Other'; by[k] = (by[k] || 0) + n(e.Amount); }));
  const exp = Object.entries(by).sort((x, y) => y[1] - x[1]).map(([k, val]) => `<div class="card entry"><span>${esc(k)}</span><b>${inr(val)}</b></div>`).join('');
  $('#chakkar').innerHTML = `<div class="bar"><button class="btn o" data-go="trips">Back</button><button class="btn a" data-act="leg" data-id="${last.ID}">+ Next leg / wapsi</button></div>
  <span class="vno">${esc(legs[0].VehicleNo)}</span>
  <h2 style="margin-top:8px">${esc(chain(legs))}</h2><small class="sub">${a.n} trips | ${esc(legs[0].Date)} to ${esc(last.Date)}</small>
  <div class="hero"><small>Chakkar ${plWord(a.profit)}</small><b style="color:${a.profit < 0 ? '#ff9a9a' : '#7ff0b0'}">${inr(Math.abs(a.profit))}</b>
    <div class="row"><div><small>Freight</small><b>${inr(a.freight)}</b></div><div><small>Expenses</small><b>${inr(a.spent)}</b></div><div><small>Trips</small><b>${a.n}</b></div></div></div>
  <div class="sum" style="margin-top:12px">
    <div class="r"><span>Total freight</span><b>${inr(a.freight)}</b></div>
    <div class="r"><span>Received from parties</span><span>${inr(a.rec)}</span></div>
    <div class="r"><span>Balance due</span><b>${inr(a.due)}</b></div>
    <div class="r"><span>Total expenses</span><span>${inr(a.spent)}</span></div>
    <div class="r big"><span>${plWord(a.profit)}</span><span${a.profit < 0 ? ' style="color:#ff9a9a"' : ''}>${inr(Math.abs(a.profit))}</span></div>
  </div>
  <h2>Chakkar expense breakdown</h2>${exp || '<p class="empty">No expenses yet.</p>'}
  <h2>Trips in this chakkar</h2>${legs.map(tripCard).join('')}`;
}

function rTrips() {
  $('#trips').innerHTML = `<div class="bar"><button class="btn a" data-act="add" data-s="Trips">+ New Trip</button></div>` +
    (D.Trips.length ? ckList(1000) : '<p class="empty">No trips yet.</p>');
}

function rTrip(id) {
  const t = D.Trips.find(x => x.ID === id);
  if (!t) return go('trips');
  const c = calc(t);
  const list = (s, rows, line) => rows.length ? byDate(rows).map(r => `<div class="card entry"><div>${line(r)}</div><div class="ea"><button class="x" data-act="edit" data-s="${s}" data-id="${r.ID}" aria-label="Edit">✎</button><button class="x" data-act="del" data-s="${s}" data-id="${r.ID}" aria-label="Delete">✕</button></div></div>`).join('') : '<p class="empty">No entries yet.</p>';
  $('#trip').innerHTML = `<div class="bar"><button class="btn o" data-go="trips">Back</button><button class="btn o" data-act="edit" data-s="Trips" data-id="${t.ID}">Edit trip</button><button class="btn o d" data-act="del" data-s="Trips" data-id="${t.ID}">Delete</button></div>
  <span class="vno">${esc(t.VehicleNo)}</span>
  <h2 style="margin-top:8px">${esc(t.From)} to ${esc(t.To)}</h2><small class="sub">${esc(t.Party)} | ${esc(t.Date)}</small>
  <div class="sum" style="margin-top:12px">
    <div class="r"><span>Freight</span><b>${inr(t.Freight)}</b></div>
    <div class="r"><span>Received from party</span><span>${inr(c.rec)}</span></div>
    <div class="r"><span>Balance due from party</span><b>${inr(c.due)}</b></div>
    <div class="r"><span>Total expenses</span><span>${inr(c.spent)}</span></div>
    <div class="r big"><span>Profit</span><span>${inr(c.profit)}</span></div>
  </div>
  <div class="two" style="margin-top:14px"><button class="btn a big" data-act="add" data-s="Expenses" data-trip="${t.ID}">+ Expense</button><button class="btn big" data-act="add" data-s="Receipts" data-trip="${t.ID}">+ Payment received</button></div>
  <button class="btn o big" style="width:100%;margin-top:10px" data-act="leg" data-id="${t.ID}">↩ Wapsi / next trip (isi chakkar me)</button>
  ${(() => { const cg = groupCk(D.Trips.filter(x => ck(x) === ck(t)))[0]; return cg.legs.length > 1 ? `<button class="card tap" style="margin-top:10px" data-act="ock" data-id="${esc(ck(t))}"><div class="top"><b>Pura chakkar (${cg.legs.length} trips)</b><b class="${plCls(cg.a.profit)}">${plWord(cg.a.profit)} ${inr(Math.abs(cg.a.profit))}</b></div><small>${esc(chain(cg.legs))}</small></button>` : ''; })()}
  <h2>Expenses</h2>${list('Expenses', c.E, r => `<b>${inr(r.Amount)}</b> ${esc(r.Type)}<small>${esc(r.Date)}</small>`)}
  <h2>Payments received</h2>${list('Receipts', c.R, r => `<b>${inr(r.Amount)}</b> ${esc(r.Mode)}<small>${esc(r.Date)}${r.Note ? ' | ' + esc(r.Note) : ''}</small>`)}`;
}

function rForm() {
  const { sheet, id } = FM, row = id ? (() => { const r = D[sheet].find(x => x.ID === id); return sheet === 'Trips' ? { ...r, Chakkar: ck(r) } : r; })() : (FM.prefill || {});
  if (sheet === 'Trips' && !D.Vehicles.length) { $('#formv').innerHTML = '<h2>Add a vehicle first</h2><p class="empty">A trip needs a vehicle.</p><div class="bar"><button class="btn a" data-act="add" data-s="Vehicles">Add vehicle</button></div>'; return; }
  $('#formv').innerHTML = `<h2>${id ? 'Edit' : 'New'} ${F[sheet].t.toLowerCase()}</h2><form class="card" id="ff">${fields(sheet, row)}<button>Save</button><button type="button" class="btn o" data-act="back" style="margin-top:8px;width:100%">Cancel</button></form>`;
}

// ---------- navigation ----------
const R = { home: rHome, vehicles: rVehicles, vehicle: rVehicle, trips: rTrips, trip: rTrip, chakkar: rChakkar, form: rForm };
function go(p, a) {
  CUR = { p, a };
  document.querySelectorAll('.page').forEach(x => x.hidden = x.id !== (p === 'form' ? 'formv' : p));
  const tab = p === 'trip' || p === 'chakkar' ? 'trips' : p === 'vehicle' ? 'vehicles' : p === 'form' ? FM.nav : p;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.go === tab));
  window.scrollTo(0, 0);
  R[p](a);
}
function openForm(sheet, id, trip, prefill) {
  const from = CUR.p === 'form' ? { p: 'home' } : { ...CUR };
  FM = { sheet, id, trip, prefill, back: from, nav: ({ trip: 'trips', chakkar: 'trips', vehicle: 'vehicles' })[from.p] || from.p };
  go('form');
}

document.addEventListener('click', async e => {
  const b = e.target.closest('[data-act],[data-go]');
  if (!b) return;
  if (b.dataset.go) return go(b.dataset.go);
  const { act, s, id, trip, m, d } = b.dataset;
  if (act === 'pick') { const i = b.parentElement.previousElementSibling.querySelector('input'); i.value = b.dataset.v; i.dispatchEvent(new Event('input', { bubbles: true })); i.focus(); }
  else if (act === 'open') go('trip', id);
  else if (act === 'ov') go('vehicle', id);
  else if (act === 'ock') go('chakkar', id);
  else if (act === 'leg') { const t = D.Trips.find(x => x.ID === id); openForm('Trips', undefined, undefined, { Date: today(), VehicleID: t.VehicleID, From: t.To, To: t.From, Chakkar: ck(t) }); }
  else if (act === 'pmode' || act === 'pset') { PER = m; R[CUR.p](CUR.a); }
  else if (act === 'pshift') { PER = shiftM(PER, +d); R[CUR.p](CUR.a); }
  else if (act === 'add') openForm(s, undefined, trip);
  else if (act === 'edit') openForm(s, id);
  else if (act === 'back') go(FM.back.p, FM.back.a);
  else if (act === 'del') {
    if (s === 'Vehicles' && D.Trips.some(t => t.VehicleID === id)) return msg('This vehicle has trips. Delete those trips first.', true);
    const note = s === 'Trips' ? 'All its expenses and payments will be deleted too. ' : '';
    if (!confirm(note + 'Delete this entry?')) return;
    try { await del(s, id); s === 'Trips' ? go('trips') : R[CUR.p](CUR.a); } catch (err) { fail(err); }
  }
});

document.addEventListener('submit', async e => {
  const f = e.target;
  if (f.id === 'lf') return;
  e.preventDefault();
  const btn = f.querySelector('button:not([type=button])'), data = Object.fromEntries(new FormData(f));
  btn.disabled = true;
  try {
    if (f.classList.contains('tf')) {            // inline entry on trip page
      data.TripID = f.dataset.trip;
      await save(f.dataset.sheet, null, data);
      rTrip(CUR.a); msg('Saved');
      return;
    }
    const { sheet, id } = FM;                      // vehicle / trip form
    if (sheet === 'Vehicles') {
      ['VehicleNo', 'EngineNo', 'ChassisNo'].forEach(k => data[k] = (data[k] || '').toUpperCase().trim());
      if (D.Vehicles.some(v => v.VehicleNo === data.VehicleNo && v.ID !== id)) { msg('This vehicle number already exists', true); btn.disabled = false; return; }
    }
    if (sheet === 'Trips') {
      data.VehicleNo = D.Vehicles.find(v => v.ID === data.VehicleID).VehicleNo;
      data.Chakkar = data.Chakkar || 'C' + Date.now();
      if (D.Trips.some(x => ck(x) === data.Chakkar && x.VehicleID !== data.VehicleID && x.ID !== id)) { msg('Ye chakkar kisi aur gaadi ka hai. Same gaadi chuno.', true); btn.disabled = false; return; }
    }
    if (sheet === 'Expenses' || sheet === 'Receipts') { if (!id) data.TripID = FM.trip; ['Type', 'Note', 'Remark'].forEach(k => { if (data[k] !== undefined) data[k] = data[k].trim(); }); }
    await save(sheet, id, data);
    if (sheet === 'Vehicles' && id) for (const t of D.Trips.filter(t => t.VehicleID === id && t.VehicleNo !== data.VehicleNo)) await save('Trips', t.ID, { VehicleNo: data.VehicleNo });
    msg('Saved');
    if (sheet === 'Trips' && !id) go('trip', D.Trips[D.Trips.length - 1].ID); else go(FM.back.p, FM.back.a);
  } catch (err) { fail(err); btn.disabled = false; }
});

// ---------- login ----------
function showLogin(err) {
  ME = null; localStorage.removeItem('atc_me');
  $('#app').hidden = true; $('#login').hidden = false; $('#lerr').textContent = err || '';
}
$('#lf').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = e.target.querySelector('button'), f = Object.fromEntries(new FormData(e.target));
  btn.disabled = true; btn.textContent = 'Signing in...'; $('#lerr').textContent = '';
  try {
    const j = await api('login', f);
    ME = { token: j.token, name: j.name };
    localStorage.setItem('atc_me', JSON.stringify(ME));
    e.target.reset(); start();
  } catch (err) { $('#lerr').textContent = err.message === 'Failed to fetch' ? 'Check your internet connection' : err.message; }
  btn.disabled = false; btn.textContent = 'Sign in';
});
$('#refresh').onclick = async () => { try { msg('Refreshing...'); D = (await api('getAll')).data; R[CUR.p](CUR.a); msg(`Loaded ${D.Trips.length} trips, ${D.Expenses.length} expenses, ${D.Receipts.length} payments`); } catch (e) { fail(e); } };
$('#logout').onclick = async () => { try { await api('logout'); } catch (e) {} showLogin(); };

async function start() {
  $('#login').hidden = true; $('#app').hidden = false;
  try { msg('Loading...'); D = (await api('getAll')).data; msg(''); go('home'); } catch (err) { fail(err); }
}

// ---------- PWA ----------
let promptEv;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); promptEv = e; $('#install').hidden = false; });
$('#install').onclick = async () => { if (promptEv) { promptEv.prompt(); promptEv = null; $('#install').hidden = true; } };
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

if (ME) start(); else showLogin();

// chip highlight while typing
document.addEventListener('input', e => {
  const c = e.target.closest('label')?.nextElementSibling;
  if (c && c.classList.contains('chips')) c.querySelectorAll('.pick').forEach(x => x.classList.toggle('on', x.dataset.v.toLowerCase() === e.target.value.trim().toLowerCase()));
});
