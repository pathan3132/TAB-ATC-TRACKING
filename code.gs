// ATC Transport Accounts - Apps Script backend
// First login: admin / admin123. Change it by running changePassword() once.
const DEFAULT_USER = 'admin', DEFAULT_PASS = 'admin123';

const SHEETS = {
  Users:    ['Username','PasswordHash','Name'],
  Vehicles: ['ID','VehicleNo','EngineNo','ChassisNo','OwnerName','OwnerContact'],
  Trips:    ['ID','Date','VehicleID','VehicleNo','Party','From','To','Freight','Chakkar'],
  Receipts: ['ID','TripID','Date','Amount','Mode','Note'],
  Expenses: ['ID','TripID','Date','Type','Amount','Remark']
};
const DATA_TABS = ['Vehicles','Trips','Receipts','Expenses'];

function sh_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(SHEETS[name]); sh.setFrozenRows(1);
    SHEETS[name].forEach((h, i) => { if (/Date|Contact|No$/.test(h)) sh.getRange(1, i + 1, sh.getMaxRows(), 1).setNumberFormat('@'); }); }
  if (SHEETS[name].length > sh.getLastColumn()) sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]); // adds new columns (e.g. Receipts.Note) to old sheets
  return sh;
}
const hash_ = s => Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'atc|' + s));
const out_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);

function users_() {
  const sh = sh_('Users');
  if (sh.getLastRow() < 2) sh.appendRow([DEFAULT_USER, hash_(DEFAULT_PASS), 'Admin']);
  return sh;
}

// Edit U and P below, then press Run in the editor. Works for a new user too.
function changePassword() {
  const U = 'admin', P = 'your_new_password';
  const sh = users_(), v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]).toLowerCase() === U) { sh.getRange(i + 1, 2).setValue(hash_(P)); return; }
  sh.appendRow([U, hash_(P), U]);
}

function login_(u, p) {
  const v = users_().getDataRange().getValues();
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]).toLowerCase() === String(u).toLowerCase().trim() && v[i][1] === hash_(p)) {
      purge_();
      const token = Utilities.getUuid();
      PropertiesService.getScriptProperties().setProperty('t_' + token, JSON.stringify({ name: v[i][2], exp: Date.now() + 30 * 864e5 }));
      return { ok: true, token: token, name: v[i][2] };
    }
  }
  return { ok: false, error: 'Incorrect username or password' };
}

// remove expired login tokens so Script Properties don't fill up
function purge_() {
  const P = PropertiesService.getScriptProperties(), all = P.getProperties();
  Object.keys(all).forEach(k => { if (k.indexOf('t_') === 0) { try { if (JSON.parse(all[k]).exp < Date.now()) P.deleteProperty(k); } catch (e) { P.deleteProperty(k); } } });
}

function auth_(token) {
  const raw = PropertiesService.getScriptProperties().getProperty('t_' + token);
  return !!raw && JSON.parse(raw).exp > Date.now();
}

function doPost(e) {
  try {
    const r = JSON.parse(e.postData.contents);
    if (r.action === 'login') return out_(login_(r.u, r.p));
    if (!auth_(r.token)) return out_({ ok: false, error: 'AUTH' });
    if (r.action === 'logout') { PropertiesService.getScriptProperties().deleteProperty('t_' + r.token); return out_({ ok: true }); }
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (r.action === 'getAll') return out_({ ok: true, data: getAll_() });
      if (DATA_TABS.indexOf(r.sheet) < 0) return out_({ ok: false, error: 'Unknown sheet' });
      const sh = sh_(r.sheet), head = SHEETS[r.sheet];
      if (r.action === 'add') {
        const id = 'I' + Date.now() + Math.floor(Math.random() * 100);
        sh.appendRow(head.map(h => h === 'ID' ? id : (r.data[h] === undefined ? '' : r.data[h])));
        return out_({ ok: true, id: id });
      }
      if (r.action === 'update') {
        const row = findRow_(sh, r.id);
        if (!row) return out_({ ok: false, error: 'Entry not found' });
        const cur = sh.getRange(row, 1, 1, head.length).getValues()[0];
        sh.getRange(row, 1, 1, head.length).setValues([head.map((h, i) => h !== 'ID' && r.data[h] !== undefined ? r.data[h] : cur[i])]);
        return out_({ ok: true });
      }
      if (r.action === 'delete') {
        const row = findRow_(sh, r.id);
        if (row) sh.deleteRow(row);
        if (r.sheet === 'Trips') { delWhere_('Receipts', 'TripID', r.id); delWhere_('Expenses', 'TripID', r.id); }
        return out_({ ok: true });
      }
      return out_({ ok: false, error: 'Unknown action' });
    } finally { lock.releaseLock(); }
  } catch (err) { return out_({ ok: false, error: String(err) }); }
}

function findRow_(sh, id) {
  const n = sh.getLastRow();
  if (n < 2) return 0;
  const i = sh.getRange(1, 1, n, 1).getValues().flat().map(x => String(x).trim()).indexOf(String(id).trim());
  return i > 0 ? i + 1 : 0;
}

function delWhere_(name, col, val) {
  const sh = sh_(name), c = SHEETS[name].indexOf(col), v = sh.getDataRange().getValues();
  for (let i = v.length - 1; i > 0; i--) if (String(v[i][c]).trim() === String(val).trim()) sh.deleteRow(i + 1);
}

function getAll_() {
  const tz = Session.getScriptTimeZone(), res = {};
  DATA_TABS.forEach(name => {
    const v = sh_(name).getDataRange().getValues(), head = v.shift();
    res[name] = v.filter(row => row.join('') !== '').map(row => {
      const o = {};
      head.forEach((h, i) => { o[h] = row[i] instanceof Date ? Utilities.formatDate(row[i], tz, 'yyyy-MM-dd') : row[i]; });
      ['ID', 'TripID', 'VehicleID'].forEach(k => { if (o[k] !== undefined) o[k] = String(o[k]).trim(); });
      return o;
    });
  });
  return res;
}
