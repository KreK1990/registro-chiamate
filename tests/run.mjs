// Controlli automatici dell'app, da lanciare prima di pubblicare (cartella tests: npm install
// la prima volta, poi npm test). Apre l'app in Chrome/Edge (playwright-core usa il browser
// installato) con un Firebase finto in memoria (fake-firebase.js) e dati di prova: niente
// rete verso Firebase, Netlify, Nominatim o le mappe, nessun dato reale.
// I PDF di prova (conferma d'ordine, export del portale) contengono dati di clienti e testo
// coperto da copyright: stanno FUORI dal repository, in ../../test-fixtures; se mancano quei
// controlli vengono saltati.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
const window_prospectCalls = [];

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..');
const fixtures = path.resolve(site, '..', 'test-fixtures');
const pdfjsDir = path.join(here, 'node_modules', 'pdfjs-dist', 'build');
const show = process.argv.includes('--show');
// --shots: salva le schermate del telefono in una cartella temporanea (per guardarle)
const shotsDir = process.argv.includes('--shots') ? fs.mkdtempSync(path.join(os.tmpdir(), 'registro-shots-')) : null;

// ---------- dati di prova (date relative a oggi) ----------
// data locale (come l'app): con toISOString tra mezzanotte e le 2 il giorno sarebbe quello prima
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const year = new Date().getFullYear();
const month = String(new Date().getMonth() + 1).padStart(2, '0');
function seedData() {
  return {
    contacts: [
      { id: 'c1', nome: 'Mario', cognome: 'Rossi', professione: 'Architetto', cellulare: '333 1234567', azienda: 'Studio Rossi', via: 'Via Roma 1', citta: 'Torino', email: 'mario@studiorossi.it', tag: 'vip' },
      { id: 'c2', nome: 'Mario', cognome: 'Rossi', professione: 'Architetto', cellulare: '+39 3331234567', email: '', note: 'conosciuto in fiera', followUp: daysAgo(-5) + 'T10:00' },
      { id: 'c3', nome: 'Laura', cognome: 'Bianchi', professione: 'Ingegnere', telefono: '011 555555', azienda: 'Studio Rossi', via: 'Via Roma 1', citta: 'Torino', email: 'info@studiorossi.it' },
      { id: 'c4', nome: 'Paolo', cognome: 'Verdi', professione: 'Impresa', cellulare: '347 7654321', email: 'info@verdi.it' },
    ],
    calls: [
      { id: 'k1', contactId: 'c1', data: daysAgo(40), esito: 'Interessato', note: 'prima chiamata', progetto: '', createdAt: 1 },
      { id: 'k2', contactId: 'c2', data: daysAgo(20), esito: 'Appuntamento fissato', appuntamento: daysAgo(18) + 'T15:00', note: '', progetto: '', progetti: ['p1'], createdAt: 2 },
      { id: 'k3', contactId: 'c4', data: daysAgo(100), esito: 'Da richiamare', note: '', progetto: '', createdAt: 3 },
    ],
    projects: [
      { id: 'p1', codice: '4800001', nome: 'Residenza Aurora', via: 'Via Po 10', citta: 'Torino', importoOfferta: 100000, probabilita: 50, chiusuraPrevista: `${year}-12`,
        partecipanti: [{ contactId: 'c1', ruolo: 'Progettazione architettonica' }, { contactId: 'c2', ruolo: 'Direzione lavori' }, { contactId: 'c4', ruolo: 'Impresa esecutrice' }],
        fasi: { richiesta: daysAgo(90), offertaPresentata: daysAgo(40) }, createdAt: 1, updatedAt: 1 },
      { id: 'p2', codice: '4800002', nome: 'Uffici Beta', via: 'Corso Francia 5', citta: 'Torino', importoOfferta: 60000, importoDeliberato: 50000,
        partecipanti: [{ contactId: 'c3', ruolo: 'Progettazione strutturale' }],
        fasi: { richiesta: daysAgo(200), offertaPresentata: daysAgo(150), confermaOrdine: `${year}-${month}-01` },
        ordini: [{ id: 'o1', data: `${year}-${month}-02`, numero: '2000001', importo: 20000, consegna: '' }], createdAt: 2, updatedAt: 2 },
      { id: 'p3', codice: '4800003', nome: 'Villa Gamma', via: 'Via Asti 3', citta: 'Alba', importoOfferta: 30000, importoDeliberato: 30000,
        partecipanti: [], fasi: { richiesta: `${year - 1}-01-10`, offertaPresentata: `${year - 1}-02-10`, confermaOrdine: `${year - 1}-03-01` },
        ordini: [{ id: 'o2', data: `${year - 1}-11-01`, numero: '2000002', importo: 10000, consegna: daysAgo(3) },
                 { id: 'o3', data: `${year - 1}-11-02`, numero: '2000003', importo: 20000, consegna: daysAgo(-10) }], createdAt: 3, updatedAt: 3 },
    ],
    // confermata l'anno scorso, tutta ordinata: non cambia le cifre del forecast di quest'anno
    settings: [{ id: 's1', budget: { [year]: 200000 } }],
    portale: [{ id: 'ps1', pid: '9000002', stato: 'seguito', nota: 'richiamare a novembre', seguitoIl: 1, aggiornatoIl: 1, dati: {
      id: '9000002', titolo: 'Palazzina di 8 alloggi', comune: 'Alba', indirizzo: 'Corso Italia 5 12051 Alba ( CN )', nuovaCostruzione: true, fase: 'Esecuzione', unita: 8, soggetti: [] } }],
    forecastStorico: [],
    portaleImport: [{ id: '9000001', pid: '9000001', scartato: false, nuovo: true, importatoIl: 1, dati: {
      id: '9000001', titolo: 'Nuovo complesso residenziale di 24 alloggi', comune: 'Torino', indirizzo: 'Via Nizza 100', nuovaCostruzione: true,
      fase: 'Progettazione', intervento: 'Nuova costruzione', unita: 24,
      descrizione: 'Realizzazione di un edificio residenziale. '.repeat(30) + 'FINE DESCRIZIONE',
      soggetti: [
        { ruolo: 'Progettazione architettonica', nome: 'Studio Associato Esempio', altro: [], tel: ['011 1111111', '011 2222222'], email: ['studio@esempio.it', 'altro@esempio.it'], via: 'Via Garibaldi 3', citta: 'Torino', web: 'www.esempio.it' },
        { ruolo: 'Committente', nome: 'Immobiliare Prova Srl', altro: [], tel: [], email: ['prova@immobiliare.it'], via: '', citta: 'Milano', web: '' },
      ] } }],
  };
}
// copia di backup gia' presente sul "server" (per il ripristino)
const backupKey = daysAgo(1);
const backupData = {
  version: 2, uid: 'test-user', createdAt: new Date().toISOString(),
  collections: {
    contacts: [{ id: 'c1', nome: 'Mario', cognome: 'Rossi', cellulare: '333 1234567' }, { id: 'c9', nome: 'Gina', cognome: 'Neri' }],
    calls: [{ id: 'k9', contactId: 'c9', data: daysAgo(3), esito: 'Interessato', note: 'dal backup' }],
    projects: [], settings: [{ id: 's1', budget: { [year]: 123000 } }], portale: [], forecastStorico: [],
  },
};

// ---------- piccolo server statico ----------
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = u.startsWith('/__fixtures/') ? path.join(fixtures, u.slice(12)) : path.join(site, u);
  if (!file.startsWith(site) && !file.startsWith(fixtures)) { res.writeHead(403); return res.end(); }
  fs.readFile(file, (err, body) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(body);
  });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------- browser ----------
const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => fs.existsSync(p));
if (!exe) { console.error('Chrome o Edge non trovato.'); process.exit(2); }
const browser = await chromium.launch({ executablePath: exe, headless: !show });

let results = [], errors = [];
const backupStore = new Map();
const backupCalls = [];

async function openApp({ width = 1280, height = 900 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block', locale: 'it-IT', timezoneId: 'Europe/Rome',
    geolocation: { latitude: 45.07, longitude: 7.68 }, permissions: ['geolocation', 'clipboard-read', 'clipboard-write'] });   // il telefono "e'" a Torino
  await ctx.addInitScript(seed => { window.__seed = seed; window.alert = m => { (window.__alerts = window.__alerts || []).push(String(m)); }; }, seedData());
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const fake = fs.readFileSync(path.join(here, 'fake-firebase.js'), 'utf8');
  await page.route('https://www.gstatic.com/firebasejs/**', r => r.fulfill({ contentType: 'text/javascript', body: r.request().url().includes('firebase-app-compat') ? fake : '' }));
  await ctx.route(/outlook\.office\.com/, r => r.fulfill({ contentType: 'text/html', body: '<p>outlook finto</p>' }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ contentType: 'text/css', body: '' }));
  await page.route(/tile\.openstreetmap\.org/, r => r.fulfill({ status: 204, body: '' }));
  // posizioni finte: qualche comune riconoscibile, tutto il resto ad Alba
  await page.route(/nominatim\.openstreetmap\.org/, r => {
    const q = (new URL(r.request().url()).searchParams.get('q') || '').toLowerCase();
    const at = /collegno/.test(q) ? [45.08, 7.57] : /casale/.test(q) ? [45.13, 8.45] : /torino/.test(q) ? [45.07, 7.68] : [44.70, 8.03];
    r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ lat: String(at[0]), lon: String(at[1]) }]) });
  });
  // percorsi finti: tempo = distanza in linea d'aria x 1,3 a 60 km/h
  await page.route(/router\.project-osrm\.org/, r => {
    const pts = new URL(r.request().url()).pathname.split('/').pop().split(';').map(s => s.split(',').map(Number));
    const km = (a, b) => { const R = 6371, t = x => x * Math.PI / 180, dLa = t(b[1] - a[1]), dLo = t(b[0] - a[0]); const h = Math.sin(dLa / 2) ** 2 + Math.cos(t(a[1])) * Math.cos(t(b[1])) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    if (/\/route\//.test(r.request().url())) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', routes: [{ geometry: { coordinates: pts } }] }) });
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 'Ok', durations: pts.map(a => pts.map(b => Math.round(km(a, b) * 1.3 * 60))), distances: pts.map(a => pts.map(b => Math.round(km(a, b) * 1300))) }) });
  });
  await page.route(/google\.com\/maps|maps\.google/, r => r.fulfill({ contentType: 'text/html', body: '' }));
  await page.route(/cdnjs\.cloudflare\.com\/ajax\/libs\/pdf\.js\/3\.11\.174\/(pdf(\.worker)?)\.min\.js/, r => {
    const name = /pdf\.worker/.test(r.request().url()) ? 'pdf.worker.min.js' : 'pdf.min.js';
    r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(pdfjsDir, name)) });
  });
  // URL dei file di Storage del Firebase finto: un'immagine qualsiasi
  await page.route('https://example.test/**', r => r.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }));
  await page.route('**/.netlify/functions/suggest*', r => r.fulfill({ contentType: 'application/json', body: '{}' }));
  await page.route('**/.netlify/functions/prospect-background*', r => { window_prospectCalls.push(r.request().postDataJSON()); r.fulfill({ status: 202, body: '' }); });
  await page.route('**/.netlify/functions/backups*', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams.get('date');
    backupCalls.push(req.method() + (q ? ' ' + q : ''));
    if (req.method() === 'POST' && new URL(req.url()).searchParams.get('pulisci') === 'contenitori') { backupCalls[backupCalls.length - 1] = 'POST pulisci'; return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ pulite: 2 }) }); }
    if (req.method() === 'POST') {
      const snap = await page.evaluate(() => { const out = {}; ['contacts', 'calls', 'projects', 'settings', 'portale', 'forecastStorico'].forEach(c => out[c] = window.__fake.docs(c)); return out; });
      const key = `${iso(new Date())}_${String(Date.now()).slice(-6)}`;
      backupStore.set(key, { version: 2, collections: snap });
      return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ date: key, counts: {} }) });
    }
    if (q) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(backupStore.get(q)) });
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ backups: [...backupStore.keys()].sort().reverse() }) });
  });
  await page.goto(base + '/crm-chiamate-standalone.html');
  await page.waitForFunction(() => typeof contacts !== 'undefined' && contacts.length > 0 && projects.length > 0);
  return { ctx, page };
}

// --solo=testo: solo i test con quel testo nel nome (prova veloce; diversi test usano i dati dei precedenti, quindi il giro completo resta quello che conta)
const solo = (process.argv.find(x => x.startsWith('--solo=')) || '').slice(7);
async function test(name, fn) {
  if (solo && !name.includes(solo)) return;
  const before = errors.length;
  const t0 = Date.now();
  try {
    await fn();
    const errs = errors.slice(before);
    if (errs.length) throw new Error('errori nella pagina:\n    ' + errs.join('\n    '));
    results.push([true, name]); console.log(`  ok   ${name} (${Date.now() - t0} ms)`);
  } catch (e) {
    results.push([false, name]); console.log(`  FAIL ${name}\n       ${String(e.message || e).split('\n').join('\n       ')}`);
  }
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }
const show_ = (page, v, extra = '') => page.evaluate(([v, extra]) => { eval(extra); view = v; renderMain(); return document.getElementById('main').innerText; }, [v, extra]);
const settle = page => page.waitForTimeout(50);
// Sul telefono le fasi senza data (tranne quella da fare) restano chiuse: si aprono toccandole, come fa l'utente.
const apriFase = async (page, key) => { const li = page.locator(`#main .timeline li.later:not(.open):has([data-phase="${key}"])`); if (await li.count()) { await li.click({ position: { x: 40, y: 8 } }); await page.waitForSelector(`#main [data-phase="${key}"]`, { state: 'visible' }); } };

console.log('Registro Chiamate - controlli automatici');
let { ctx, page } = await openApp();

await test('tutte le pagine si aprono senza errori', async () => {
  const views = ['agenda', 'contactsList', 'call', 'followup', 'appt', 'projects', 'map', 'forecast', 'table', 'dashboard', 'settings', 'portal', 'dups', 'new', 'import', 'projectForm', 'segnalati', 'noMeet', 'avanz', 'prospect', 'contenitori'];
  for (const v of views) {
    const txt = await show_(page, v);
    await settle(page);
    expect(txt.trim().length > 20, `pagina "${v}" vuota`);
  }
  await show_(page, 'detail', "selectedId='c1'");
  await show_(page, 'projectDetail', "selectedProjectId='p1'");
  await show_(page, 'projectDetail', "selectedProjectId='p2'");
  for (const id of ['navAgenda', 'navContacts', 'navProjects', 'navForecast', 'navDashboard', 'navSettings']) { await page.click('#' + id).catch(() => page.evaluate(id => document.getElementById(id).click(), id)); await settle(page); }
});

await test('forecast: ponderato, budget e fatturato', async () => {
  const txt = await show_(page, 'forecast');
  expect(txt.includes('50.000'), 'manca il ponderato 50.000 (100.000 x 50%)');
  expect(txt.includes('200.000'), 'manca il budget 200.000');
  expect(txt.includes('20.000'), 'manca il fatturato reale 20.000 (ordine del mese)');
  expect(txt.includes('30.000'), 'manca il confermato da spedire 30.000 (50.000 deliberato - 20.000 ordinato)');
});

await test('Oggi -> Da fare: offerta da sollecitare', async () => {
  const txt = await show_(page, 'agenda');
  expect(txt.includes('Residenza Aurora'), 'l\'offerta presentata 40 giorni fa non compare tra quelle da sollecitare');
});

await test('registrare una chiamata', async () => {
  await page.waitForFunction(() => appSettings && appSettings.attivitaV2);   // la conversione iniziale delle attivita' aggiunge documenti: si conta dopo
  const n0 = await page.evaluate(() => window.__fake.docs('calls').length);
  await show_(page, 'detail', "selectedId='c4'");
  await page.fill('#callNote', 'chiamata di prova');
  await page.selectOption('#callEsito', 'Interessato');
  await page.click('#saveCallBtn');
  await page.waitForFunction(n => window.__fake.docs('calls').length === n + 1, n0);
  const k = await page.evaluate(() => window.__fake.docs('calls').find(c => c.note === 'chiamata di prova'));
  expect(k && k.contactId === 'c4' && k.esito === 'Interessato', 'chiamata salvata male: ' + JSON.stringify(k));
});

await test('doppioni: trova Mario Rossi e unisce', async () => {
  const txt = await show_(page, 'dups');
  expect(/Possibili doppioni \(1\)/.test(txt), 'atteso 1 gruppo di doppioni:\n' + txt.slice(0, 400));
  expect(!txt.includes('Bianchi'), 'Bianchi (email info@ con cognome diverso, telefono dello studio) non e\' un doppione');
  await page.click('[data-dup-merge]');
  await page.waitForFunction(() => !window.__fake.docs('contacts').some(c => c.id === 'c2'));
  const st = await page.evaluate(() => ({ c1: window.__fake.docs('contacts').find(c => c.id === 'c1'), k2: window.__fake.docs('calls').find(c => c.id === 'k2'), p1: window.__fake.docs('projects').find(p => p.id === 'p1') }));
  expect(st.c1, 'il contatto tenuto (c1, con piu\' dati) e\' sparito');
  expect(st.k2.contactId === 'c1', 'la chiamata del doppione non e\' passata al contatto tenuto');
  expect(st.c1.note === 'conosciuto in fiera', 'nota del doppione non riportata');
  expect(st.c1.followUp, 'follow-up del doppione non riportato');
  const pc = st.p1.partecipanti.map(x => x.contactId);
  expect(pc.filter(x => x === 'c1').length === 1 && !pc.includes('c2'), 'partecipanti del progetto non uniti: ' + pc.join(','));
  expect(/Possibili doppioni \(0\)/.test(await show_(page, 'dups')), 'il gruppo e\' ancora proposto dopo l\'unione');
});

await test('ripristino da una copia', async () => {
  backupStore.clear(); backupCalls.length = 0;
  backupStore.set(backupKey, backupData);
  await show_(page, 'settings', 'backupList=null; loadBackupList()');
  await page.waitForSelector(`[data-restore="${backupKey}"]`);
  await page.click(`[data-restore="${backupKey}"]`);
  await page.click(`[data-restore-yes="${backupKey}"]`);
  await page.waitForFunction(() => /Ripristino (completato|non riuscito)/.test(document.getElementById('restoreMsg')?.textContent || restoreMsg));
  const msg = await page.evaluate(() => restoreMsg);
  expect(msg.startsWith('Ripristino completato'), msg);
  expect(backupCalls.indexOf("POST") >= 0 && backupCalls.indexOf("POST") < backupCalls.indexOf("GET " + backupKey), 'manca la copia di sicurezza prima del ripristino: ' + backupCalls.join(', '));
  const safe = backupStore.get([...backupStore.keys()].find(k => k !== backupKey));
  expect(safe && safe.collections.contacts.some(c => c.id === 'c4'), 'la copia di sicurezza non contiene i dati di prima');
  const st = await page.evaluate(() => ({ c: window.__fake.docs('contacts').map(c => c.id).sort().join(','), k: window.__fake.docs('calls').map(c => c.id).join(','), p: window.__fake.docs('projects').length, s: window.__fake.docs('settings')[0] }));
  expect(st.c === 'c1,c9' && st.k === 'k9' && st.p === 0, 'dati dopo il ripristino diversi dalla copia: ' + JSON.stringify(st));
  expect(st.s.budget[year] === 123000, 'impostazioni non ripristinate');
  await page.waitForFunction(() => contacts.length === 2);
});

await ctx.close();
({ ctx, page } = await openApp());

await test('foto del cantiere: riduzione, caricamento, nota, eliminazione', async () => {
  await show_(page, 'projectDetail', "selectedProjectId='p1'");
  // foto finta 4000x3000 creata nel browser
  await page.evaluate(async () => {
    const cv = document.createElement('canvas'); cv.width = 4000; cv.height = 3000;
    const g = cv.getContext('2d'); for (let i = 0; i < 400; i++) { g.fillStyle = `hsl(${i * 37 % 360},60%,${30 + i % 40}%)`; g.fillRect((i * 97) % 4000, (i * 53) % 3000, 300, 200); }
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.95));
    await addProjectPhotos(projects.find(p => p.id === 'p1'), [new File([blob], 'IMG_0001.JPG', { type: 'image/jpeg', lastModified: new Date('2026-09-20T10:00:00').getTime() })]);
    renderMain();
  });
  let st = await page.evaluate(() => ({ foto: window.__fake.docs('projects').find(p => p.id === 'p1').foto, files: [...window.__fake.files.keys()] }));
  expect(st.foto && st.foto.length === 1, 'foto non registrata nel progetto');
  const f = st.foto[0];
  expect(f.w === 2560 && f.h === 1920, `dimensioni ${f.w}x${f.h} (attese 2560x1920)`);
  expect(f.data === '2026-09-20', 'data della foto: ' + f.data);
  expect(st.files.includes(f.path) && st.files.includes(f.thumb), 'file non caricati su Storage');
  await page.waitForSelector('#fotoCard [data-foto-open]');
  if (shotsDir) { await page.waitForTimeout(300); await (await page.$('#fotoCard')).screenshot({ path: path.join(shotsDir, 'foto-scheda.png') }); }
  await page.click('#fotoCard [data-foto-open]');
  await page.waitForSelector('#fotoViewer #fvNota');
  if (shotsDir) { await page.waitForTimeout(300); await page.screenshot({ path: path.join(shotsDir, 'foto-visore.png') }); }
  await page.fill('#fvNota', 'getto solaio');
  await page.press('#fvNota', 'Tab');
  await page.waitForFunction(() => (window.__fake.docs('projects').find(p => p.id === 'p1').foto[0] || {}).nota === 'getto solaio');
  await page.click('[data-fv="del"]');
  await page.click('[data-fv="del-yes"]');
  await page.waitForFunction(() => !document.getElementById('fotoViewer'));
  const pdoc = () => window.__fake.docs('projects').find(p => p.id === 'p1');
  st = await page.evaluate(() => { const p = window.__fake.docs('projects').find(p => p.id === 'p1'); return { n: p.foto.length, trash: (p.cestino || []).length, files: window.__fake.files.size }; });
  expect(st.n === 0 && st.trash === 1 && st.files === 2, 'foto non spostata nel cestino: ' + JSON.stringify(st));
  // ripristino dal cestino della scheda
  await show_(page, 'projectDetail', "selectedProjectId='p1'");
  await page.click('.trash-card summary');
  await page.click('[data-trash-restore]');
  await page.waitForFunction(() => { const p = window.__fake.docs('projects').find(p => p.id === 'p1'); return p.foto.length === 1 && !(p.cestino || []).length; });
  // eliminata di nuovo e scaduti i 30 giorni: il file viene cancellato davvero
  await page.waitForFunction(() => (projects.find(p => p.id === 'p1').foto || []).length === 1);
  await page.evaluate(async () => { await deletePhoto('p1', projects.find(p => p.id === 'p1').foto[0].id); });
  await page.waitForFunction(() => (window.__fake.docs('projects').find(p => p.id === 'p1').cestino || []).length === 1);
  await page.evaluate(async d => { const p = projects.find(p => p.id === 'p1'); await db.collection('projects').doc('p1').update({ cestino: p.cestino.map(t => ({ ...t, eliminatoIl: d })) }); }, daysAgo(31));
  await page.waitForFunction(d => projects.find(p => p.id === 'p1').cestino[0].eliminatoIl === d, daysAgo(31));
  await page.evaluate(async () => { trashPurged = false; await purgeTrash(); });
  st = await page.evaluate(() => ({ trash: (window.__fake.docs('projects').find(p => p.id === 'p1').cestino || []).length, files: window.__fake.files.size }));
  expect(st.trash === 0 && st.files === 0, 'cestino non svuotato dopo 30 giorni: ' + JSON.stringify(st));
  // qualita' alta da Impostazioni
  await show_(page, 'settings');
  await page.check('input[name=fotoQ][value=alta]');
  await page.waitForFunction(() => fotoQualita() === 'alta');
});

const orderPdf = path.join(fixtures, 'conferma-ordine.pdf');
await test('conferma d\'ordine da PDF', async () => {
  if (!fs.existsSync(orderPdf)) { console.log('       (saltato: manca ' + orderPdf + ')'); return; }
  const r = await page.evaluate(async () => {
    await loadPdfJs();
    const doc = await pdfjsLib.getDocument({ url: '/__fixtures/conferma-ordine.pdf' }).promise;
    let lines = [];
    for (let i = 1; i <= doc.numPages; i++) lines = lines.concat(pdfItemsToLines((await (await doc.getPage(i)).getTextContent()).items));
    return parseOrderConfirmation(lines);
  });
  expect(r.confermaOrdine && r.numero === '2078251', 'numero ordine: ' + r.numero);
  expect(r.data === '2026-10-05', 'data: ' + r.data);
  expect(r.progetto === '4840879', 'progetto: ' + r.progetto);
  expect(r.consegna === '2026-10-13', 'consegna: ' + r.consegna);
  expect(r.totaleMerce === 1201.09 && r.trasporto === 290 && r.imponibile === 1491.09, `importi: merce ${r.totaleMerce}, trasporto ${r.trasporto}, imponibile ${r.imponibile}`);
  expect(r.righe && r.righe.length === 1 && r.righe[0].qta === 11 && r.righe[0].um === 'PZ' && r.righe[0].totale === 1201.09, 'righe: ' + JSON.stringify(r.righe));
  expect(r.righe[0].descrizione === 'Isokorb® XT K-O-M1-V1-REI120-CV35-LR145-X120-H160-7.2', 'descrizione: ' + r.righe[0].descrizione);
  const cat = await page.evaluate(r => [articleCategory(r).label, articleMeters(r), articleMeters({ ...r, descrizione: 'Isokorb T Q-VV1-L500-H200' })], r.righe[0]);
  expect(cat[0] === 'Isokorb XT tipo K' && cat[1] === 11 && cat[2] === 5.5, 'categoria/metri: ' + JSON.stringify(cat));
  const pid = await page.evaluate(() => projects[0].id);
  await page.evaluate(([pid, righe]) => db.collection('projects').doc(pid).update({ ordini: [...(projects.find(p => p.id === pid).ordini || []), { id: 'oart', data: todayISO(), numero: '2078251', importo: 1201.09, righe }] }), [pid, r.righe]);
  await page.waitForFunction(pid => (projects.find(p => p.id === pid).ordini || []).some(o => o.id === 'oart'), pid);
  const txt = await show_(page, 'dashboard', "dashboardSubView='projects'; dashProjPeriod='year'");
  expect(/Articoli venduti[\s\S]*11 m[\s\S]*Isokorb XT tipo K/.test(txt), 'Dashboard: articoli venduti mancanti');
  // Bole: kg di ferro dalla sigla (diametro, altezza, pioli, listello)
  const bole = await page.evaluate(() => { const rr = parseOrderLines(['Pos. Codice articolo Qtà. U.m. Prezzo unitario Totale netto', '10 1056928', 'BOLE O/U 12-330-2/450', '150-200-100', 'Prezzo netto 14 PZ 50,00 700,00', '20 1056983', 'BOLE O/U 14-330-2/405', '150-170-85', 'Prezzo netto 96 PZ 60,00 5.760,00', 'Totale merce 6.460,00']); return { rr, cat: rr.map(r => articleCategory(r).label), kg: rr.map(r => Math.round(articleKg(r) * 10) / 10) }; });
  expect(bole.rr.length === 2 && bole.cat[0] === 'Bole O/U Ø12' && bole.cat[1] === 'Bole O/U Ø14', 'Bole lette male: ' + JSON.stringify(bole));
  expect(bole.kg[0] === 13.7 && bole.kg[1] === 123.1, 'peso Bole: ' + JSON.stringify(bole.kg));
  await page.evaluate(([pid, righe]) => db.collection('projects').doc(pid).update({ ordini: [...(projects.find(p => p.id === pid).ordini || []), { id: 'obole', data: todayISO(), numero: '9', importo: 6460, righe }] }), [pid, bole.rr]);
  await page.waitForFunction(pid => (projects.find(p => p.id === pid).ordini || []).some(o => o.id === 'obole'), pid);
  const txt2 = await show_(page, 'dashboard', "dashboardSubView='projects'; dashProjPeriod='year'");
  expect(/Ferro Bole\s*137 kg/.test(txt2) && /Metri lineari\s*11 m/.test(txt2), 'Dashboard: kg delle Bole mancanti');
  // Isokorb tipo S / SK: elementi puntuali, a pezzi e fuori dai metri lineari
  await page.evaluate(pid => db.collection('projects').doc(pid).update({ ordini: [...(projects.find(p => p.id === pid).ordini || []), { id: 'os', data: todayISO(), numero: '11', importo: 848.12, righe: [{ codice: '1300001', descrizione: 'Isokorb® T_S-N-R0-D16-2.0', qta: 26, um: 'PZ', prezzo: 32.62, totale: 848.12 }] }] }), pid);
  await page.waitForFunction(pid => (projects.find(p => p.id === pid).ordini || []).some(o => o.id === 'os'), pid);
  const txt3 = await show_(page, 'dashboard', "dashboardSubView='projects'; dashProjPeriod='year'");
  expect(/Metri lineari\s*11 m/.test(txt3) && /Isokorb S\s*26 pz/.test(txt3) && /Isokorb T tipo S[\s\S]*26 pz/.test(txt3) && !/T_S/.test(txt3), 'tipo S non trattato come elemento puntuale:\n' + txt3.slice(txt3.indexOf('Articoli venduti'), txt3.indexOf('Articoli venduti') + 700));
  expect(await page.evaluate(() => articleVariant({ descrizione: 'Isokorb® T_S-N-R0-D16-2.0' })) === 'N-R0-D16-2.0', 'variante del tipo S');
  // Tronsole: solo nel valore, niente metri ne' dettaglio
  await page.evaluate(pid => db.collection('projects').doc(pid).update({ ordini: [...(projects.find(p => p.id === pid).ordini || []), { id: 'otr', data: todayISO(), numero: '12', importo: 300, righe: [{ codice: '1400001', descrizione: 'Tronsole T-B-L-25', qta: 40, um: 'PZ', prezzo: 7.5, totale: 300 }] }] }), pid);
  await page.waitForFunction(pid => (projects.find(p => p.id === pid).ordini || []).some(o => o.id === 'otr'), pid);
  const txt4 = await show_(page, 'dashboard', "dashboardSubView='projects'; dashProjPeriod='year'");
  expect(/Metri lineari\s*11 m/.test(txt4) && /Tronsole: 300,00\s€ compresi nel valore merce/.test(txt4) && !/Tronsole T/.test(txt4) && /Valore merce\s*8\.809,21/.test(txt4), 'Tronsole non escluse:\n' + txt4.slice(txt4.indexOf('Articoli venduti'), txt4.indexOf('Articoli venduti') + 500));
  // dettaglio per classe M1...M14 e prezzi medi
  await page.evaluate(pid => db.collection('projects').doc(pid).update({ ordini: [...(projects.find(p => p.id === pid).ordini || []), { id: 'om4', data: todayISO(), numero: '10', importo: 650, righe: [{ codice: '1215190', descrizione: 'Isokorb® XT K-O-M4-V1-REI120-CV35-LR145-X120-H180-7.2', qta: 5, um: 'PZ', prezzo: 130, totale: 650 }] }] }), pid);
  await page.waitForFunction(pid => (projects.find(p => p.id === pid).ordini || []).some(o => o.id === 'om4'), pid);
  await show_(page, 'dashboard', "dashboardSubView='projects'; dashProjPeriod='year'");
  await page.click('[data-sold-cat="Isokorb XT tipo K"] > summary');
  const det = await page.evaluate(() => document.querySelector('[data-sold-cat="Isokorb XT tipo K"]').innerText);
  expect(/media 115,69 €\/pz/.test(det) && /M1[\s\S]*11 pz[\s\S]*109,19 €\/pz/.test(det) && /M4[\s\S]*5 pz[\s\S]*130,00 €\/pz/.test(det) && /da 109,19 € a 130,00 €/.test(det), 'dettaglio M1/M4 o prezzi medi sbagliati:\n' + det);
  expect(det.indexOf('M1') < det.indexOf('M4'), 'classi non in ordine');
  await page.waitForFunction(() => soldOpen.has('Isokorb XT tipo K'));   // l'apertura si registra con l'evento toggle, che arriva poco dopo
  await page.evaluate(() => renderMain());
  expect(await page.$('[data-sold-cat="Isokorb XT tipo K"][open]'), 'la categoria aperta si richiude al ridisegno');
  const grp = await page.evaluate(() => document.querySelector('[data-sold-cat="gruppo:Bole"] > summary').innerText);
  expect(/Bole[\s\S]*110 elementi[\s\S]*2 diametri[\s\S]*137 kg/.test(grp), 'gruppo Bole: ' + grp);
  await page.click('[data-sold-cat="gruppo:Bole"] > summary');
  expect(await page.isVisible('[data-sold-cat="Bole O/U Ø14"] > summary'), 'dentro il gruppo mancano i diametri');
  if (shotsDir) {
    await page.click('[data-sold-cat="Bole O/U Ø14"] > summary');
    await page.waitForTimeout(300); await (await page.$('#soldArticles')).screenshot({ path: path.join(shotsDir, 'articoli-pc.png') });
    const vs = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
    await (await page.$('#soldArticles')).screenshot({ path: path.join(shotsDir, 'articoli-telefono.png') });
    await page.setViewportSize(vs);
  }
});

const portalPdf = path.join(fixtures, 'portale.pdf');
await test('PDF del portale: lettura e importazione', async () => {
  if (!fs.existsSync(portalPdf)) { console.log('       (saltato: manca ' + portalPdf + ')'); return; }
  await show_(page, 'portal');
  await page.evaluate(async () => {
    const blob = await (await fetch('/__fixtures/portale.pdf')).blob();
    await loadPortalPdf(new File([blob], 'portale.pdf', { type: 'application/pdf' }));
  });
  const st = await page.evaluate(() => {
    const docs = window.__fake.docs('portaleImport');
    const d = docs.map(x => x.dati);
    return { n: docs.length, nc: d.filter(x => /nuova costruzione/i.test(x.categoria || x.tipo || JSON.stringify(x))).length, via: d.filter(x => x.via || x.indirizzo).length, alerts: window.__alerts || [], txt: document.getElementById('main').innerText.slice(0, 300) };
  });
  expect(!st.alerts.length, 'avviso: ' + st.alerts.join(' | '));
  expect(st.n === 895, `cantieri importati: ${st.n} (attesi 894 dal PDF + 1 gia' presente, che non va tolto)`);
  expect(st.via >= 700, `cantieri con indirizzo: ${st.via} (attesi ~740)`);
  // filtro per regione (il PDF e' del Piemonte)
  await show_(page, 'portal', "portalTab='esamina'");
  const regs = await page.$$eval('#pfRegione option', o => o.map(x => x.textContent));
  expect(regs.includes('Piemonte'), 'regioni proposte: ' + regs.join(', '));
  const cnt = await page.evaluate(() => { portalFilters.regione = 'Piemonte'; const a = portalFiltered(portalExamRows()).length; portalFilters.regione = 'Liguria'; const b = portalFiltered(portalExamRows()).length; portalFilters.regione = ''; return [a, b]; });
  expect(cnt[0] > 300 && cnt[1] === 0, 'conteggi per regione (Piemonte, Liguria): ' + cnt.join(', '));
  // ordine per importo materiale stimato: decrescente, senza unita' in fondo
  await page.selectOption('#pfOrdine', 'vol');
  const vols = await page.evaluate(() => portalFiltered(portalExamRows()).map(r => r.vol));
  const bad = vols.findIndex((v, i) => i && (v ?? -1) > (vols[i - 1] ?? -1));
  expect(bad < 0 && vols[0] > 0, 'ordine per importo sbagliato alla posizione ' + bad + ': ' + vols.slice(0, 8).join(', '));
  expect((await page.inputValue('#pfOrdine')) === 'vol', 'la scelta dell\'ordine non resta selezionata');
  await page.evaluate(() => { portalFilters.ordine = 'prio'; });
  // secondo PDF: si aggiunge, non toglie e non duplica; scartati e posizioni restano
  const pid = await page.evaluate(() => { const d = window.__fake.docs('portaleImport').find(x => x.id !== '9000001'); window.__fake.put('portaleImport', d.id, { ...d, scartato: true, geo: { lat: 45, lng: 7, a: 'x' } }); return d.id; });
  await page.evaluate(async () => {
    const blob = await (await fetch('/__fixtures/portale.pdf')).blob();
    await loadPortalPdf(new File([blob], 'portale-bis.pdf', { type: 'application/pdf' }));
  });
  const st2 = await page.evaluate(pid => { const docs = window.__fake.docs('portaleImport'); const d = docs.find(x => x.id === pid); return { n: docs.length, nuovi: docs.filter(x => x.nuovo).length, scartato: d.scartato, geo: !!d.geo, old: docs.some(x => x.id === '9000001'), meta: appSettings.portaleImport }; }, pid);
  expect(st2.n === 895 && st2.old, 'il secondo PDF ha tolto o duplicato cantieri: ' + st2.n);
  expect(st2.scartato && st2.geo, 'il secondo PDF ha perso scartato o posizione: ' + JSON.stringify({ s: st2.scartato, g: st2.geo }));
  expect(st2.nuovi === 0 && st2.meta.nuovi === 0 && st2.meta.files.length === 2, 'nuovi/metadati dopo il secondo PDF: ' + JSON.stringify({ nuovi: st2.nuovi, meta: st2.meta }));
});

// telefono: niente deve uscire dalla larghezza dello schermo
await ctx.close();
({ ctx, page } = await openApp({ width: 390, height: 844 }));
// Chrome di prova: la posizione simulata va letta una volta prima che la Mappa la segua, altrimenti le
// letture successive scadono (solo nel browser di test)
await page.evaluate(() => new Promise(r => navigator.geolocation.getCurrentPosition(r, r, { timeout: 5000 })));
await test('telefono: nessuna pagina piu\' larga dello schermo', async () => {
  const bad = [];
  const pages = [['agenda'], ['contenitori'], ['contactsList'], ['call'], ['detail', "selectedId='c1'"], ['projects'], ['projectDetail', "selectedProjectId='p1'"], ['forecast'], ['fatt'], ['dashboard'], ['settings'], ['portal'], ['table'], ['appt'], ['followup'], ['dashboard', "dashboardDrilldown=null; dashboardSubView='report'"], ['map'], ['deliveries', "delTab='fatt'"], ['deliveries', "delTab='consegne'"], ['regali'], ['segnalati'], ['sop', "sopEdit={ id:'new', prefill:{}, back:{ view:'appt', tab:'navAppt' } }"], ['rete']];
  for (const [v, extra] of pages) {
    await show_(page, v, extra || '');
    await settle(page);
    if (v === 'rete') await page.waitForFunction(() => !document.getElementById('reteGraph') || document.querySelector('#reteGraph canvas'), null, { timeout: 20000 }).catch(() => {});   // la mappa della rete si disegna dopo aver caricato d3
    if (v === 'map') await page.waitForSelector('#mapBox .leaflet-tile', { state: 'attached', timeout: 15000 }).catch(() => {});   // con i riquadri, non a caso prima o dopo che compaiano
    const w = await page.evaluate(() => {
      const vw = document.documentElement.clientWidth, out = [];
      document.querySelectorAll('#main *').forEach(el => {
        const r = el.getBoundingClientRect();
        const map = el.closest('.leaflet-container');   // i riquadri della mappa sporgono per natura: li taglia il suo contenitore (che resta controllato)
        if (map && map !== el && getComputedStyle(map).overflowX === 'hidden') return;
        if (r.width && r.right > vw + 1 && !el.closest('.table-wrap, .map-embed, .plan-scroll, [style*="overflow"]')) out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} (destra ${Math.round(r.right)} > ${vw})`);
      });
      return out.slice(0, 3);
    });
    if (w.length) bad.push(`${v}: ${w.join(', ')}`);
    if (shotsDir) {
      // la pagina scorre dentro #main: per la schermata intera si sblocca l'altezza
      await page.evaluate(() => { for (let el = document.getElementById('main'); el; el = el.parentElement) { el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.overflow = 'visible'; } });
      await page.screenshot({ path: path.join(shotsDir, `${v}.png`), fullPage: true });
      await page.evaluate(() => { for (let el = document.getElementById('main'); el; el = el.parentElement) el.removeAttribute('style'); });
    }
  }
  expect(!bad.length, bad.join('\n'));
  if (shotsDir) console.log('       schermate in ' + shotsDir);
});

await test('mappa: cantieri del portale seguiti e da valutare', async () => {
  await page.evaluate(() => { mapFilters.portaleEsame = false; mapFilters.portaleSeguiti = true; });
  await show_(page, 'map');
  await page.waitForSelector('.map-mk.dm.seguito', { timeout: 15000 });
  expect(!(await page.$('.map-mk.dm.esame')), 'i cantieri da valutare non devono comparire con il filtro spento');
  await page.check('[data-map-filter="portaleEsame"]');
  await page.waitForSelector('.map-mk.dm.esame', { timeout: 15000 });
  const g = await page.evaluate(() => ({ imp: (window.__fake.docs('portaleImport').find(d => d.id === '9000001') || {}).geo, seg: (window.__fake.docs('portale').find(d => d.id === 'ps1') || {}).geo }));
  expect(g.imp && g.imp.lat && g.seg && g.seg.a === 'Corso Italia 5, Alba', 'posizioni non salvate: ' + JSON.stringify(g));
  // nel test tutti gli indirizzi hanno la stessa posizione: segnaposto sovrapposti, clic diretto
  await page.$eval('.map-mk.dm.seguito', el => el.parentElement.click());
  await page.waitForSelector('.map-pop [data-portal-goto]');
  expect((await page.textContent('.map-pop')).includes('richiamare a novembre'), 'manca la nota nel fumetto');
  await page.click('.map-pop [data-portal-goto]');
  await page.waitForFunction(() => view === 'portal' && portalTab === 'seguiti');
  // pulsante fisso per tornare alla mappa
  await page.waitForSelector('#mapReturnBtn');
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'torna-alla-mappa.png') });
  await page.click('#mapReturnBtn');
  await page.waitForFunction(() => view === 'map' && !document.getElementById('mapReturnBtn'));
  await page.$eval('#navAgenda', b => b.click());
  expect(!(await page.$('#mapReturnBtn')), 'il pulsante resta anche cambiando sezione');
  await page.evaluate(() => { mapFilters.portaleEsame = false; });
});

await test('consegne: elenco, posticipa, consegnato, annulla', async () => {
  await page.$eval('#navDeliveries', b => b.click());
  const txt = await page.evaluate(() => document.getElementById('main').innerText);
  expect(txt.includes('In ritardo') && txt.includes('Villa Gamma') && txt.includes('Senza data di consegna'), 'sezioni mancanti:\n' + txt.slice(0, 500));
  expect((await page.textContent('#delBadge')).trim() === '1', 'badge del menu: ' + (await page.textContent('#delBadge')));
  const o = id => page.evaluate(id => window.__fake.docs('projects').find(p => p.id === 'p3').ordini.find(x => x.id === id), id);
  const p3 = () => page.evaluate(() => window.__fake.docs('projects').find(p => p.id === 'p3'));
  await page.click('[data-del-key="p3|o2"] [data-del-mode="post"]');
  await page.click('[data-del-plus="7"]');
  await page.click('[data-del-save="post"]');
  await page.waitForFunction(() => window.__fake.docs('projects').find(p => p.id === 'p3').ordini.find(x => x.id === 'o2').rinvii === 1);
  let r = await o('o2');
  expect(r.consegna === daysAgo(-4) && r.consegnaIniziale === daysAgo(3), 'posticipo: ' + JSON.stringify(r));
  await page.click('[data-del-key="p3|o3"] [data-del-mode="done"]');
  await page.click('[data-del-save="done"]');
  await page.waitForFunction(() => !!window.__fake.docs('projects').find(p => p.id === 'p3').ordini.find(x => x.id === 'o3').consegnatoIl);
  expect((await p3()).fasi.merceCantiere === iso(new Date()), 'la fase "Merce arrivata in cantiere" non e\' stata compilata');
  await page.waitForSelector('[data-del-key="p3|o3"] [data-del-undo]', { state: 'attached' });
  await page.$eval('[data-del-key="p3|o3"] [data-del-undo]', b => b.click());
  await page.waitForFunction(() => !window.__fake.docs('projects').find(p => p.id === 'p3').ordini.find(x => x.id === 'o3').consegnatoIl);
  expect(!(await p3()).fasi.merceCantiere, 'annullando la consegna la fase doveva tornare vuota');
  // la modifica dalla scheda progetto conserva i rinvii
  await show_(page, 'projectDetail', "selectedProjectId='p3'");
  await page.click('[data-order-edit="o2"]');
  await page.click('#ordSaveBtn');
  await page.waitForFunction(() => !orderEdit);
  r = await o('o2');
  expect(r.rinvii === 1 && r.consegnaIniziale, 'la modifica dell\'ordine ha perso i rinvii');
});

await test('chiamata senza risposta: follow-up proposto dopo 7 giorni', async () => {
  await show_(page, 'detail', "selectedId='c4'");
  await page.selectOption('#callEsito', 'Nessuna risposta');
  expect(await page.inputValue('#callFollowUpDate') === daysAgo(-7) && await page.inputValue('#callFollowUpTime') === '09:00', 'follow-up non proposto: ' + await page.inputValue('#callFollowUpDate'));
  await page.selectOption('#callEsito', 'Interessato');
  expect(await page.inputValue('#callFollowUpDate') === '', 'cambiando esito il follow-up proposto doveva sparire');
  await page.selectOption('#callEsito', 'Filtrato dalla segreteria');
  await page.fill('#callNote', 'segreteria');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => window.__fake.docs('calls').some(k => k.note === 'segreteria'));
  await page.waitForFunction(d => (window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).followUp === d + 'T09:00', daysAgo(-7));
});

await test('contatto spento: in grigio, fuori dai follow-up, riattivabile', async () => {
  await show_(page, 'detail', "selectedId='c4'");
  await page.click('#offBtn');
  await page.selectOption('#offMotivo', 'In pensione');
  await page.click('#offConfirmBtn');
  await page.waitForFunction(() => !!(window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).spento);
  const c = await page.evaluate(() => window.__fake.docs('contacts').find(c => c.id === 'c4'));
  expect(c.spento.motivo === 'In pensione' && !c.followUp, 'dati del contatto spento: ' + JSON.stringify(c));
  await page.waitForSelector('#offReactivateBtn');
  const list = await show_(page, 'contactsList');
  expect(await page.$('.card.contact-off[data-contact-id="c4"]'), 'nell\'elenco contatti non e\' in grigio');
  await page.evaluate(() => window.__fake.put('contacts', 'c4', { ...window.__fake.docs('contacts').find(c => c.id === 'c4'), followUp: '2020-01-01T09:00' }));
  await page.waitForFunction(() => contacts.find(c => c.id === 'c4').followUp === '2020-01-01T09:00');
  const agenda = await show_(page, 'agenda');
  expect(!/Verdi Paolo/.test(agenda.split('Follow-up da fare')[1].split('Da fare')[0]), 'il contatto spento compare tra i follow-up');
  await show_(page, 'detail', "selectedId='c4'");
  await page.click('#offReactivateBtn');
  await page.waitForFunction(() => !(window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).spento);
});

await test('sopralluoghi: pianifica dal progetto, agenda, mappa, esito, elimina', async () => {
  await show_(page, 'projectDetail', "selectedProjectId='p1'");
  await page.click('[data-sop-project="p1"]');
  await page.waitForSelector('#sopDate');
  await page.fill('#sopDate', daysAgo(-1));
  await page.selectOption('#sopTime', '10:00');
  await page.fill('#sopNote', 'verificare i balconi');
  await page.click('#sopSaveBtn');
  await page.waitForFunction(() => window.__fake.docs('sopralluoghi').length === 1);
  await page.waitForFunction(() => view === 'projectDetail');
  const s = (await page.evaluate(() => window.__fake.docs('sopralluoghi')))[0];
  expect(s.projectId === 'p1' && s.quando === daysAgo(-1) + 'T10:00' && s.durata === 10, 'sopralluogo salvato male: ' + JSON.stringify(s));
  expect((await page.textContent('#main')).includes('verificare i balconi'), 'non compare nella scheda progetto');
  // agenda per pianificare: mostra gli impegni della settimana e un clic sceglie giorno e ora
  await show_(page, 'appt', "apptSubView='list'");
  await page.click('#main [data-sop-new]');
  await page.waitForSelector('.planner .plan-grid');
  await page.fill('#sopDate', daysAgo(-1));
  await page.$eval('#sopDate', i => i.dispatchEvent(new Event('change', { bubbles: true })));
  await page.waitForSelector('.planner .plan-ev.sop');
  await page.$eval(`.planner [data-plan-day="${daysAgo(-1)}"][data-plan-time="14:00"]`, s => s.click());
  expect(await page.inputValue('#sopTime') === '14:00' && await page.inputValue('#sopDate') === daysAgo(-1), 'il clic sull\'agenda non ha scelto giorno e ora');
  expect(await page.$('.planner .plan-ev.new'), 'manca il nuovo impegno tratteggiato');
  expect((await page.textContent('.planner .plan-ev.sop')).includes('Via Po 10, Torino'), 'manca l\'indirizzo sotto il nome');
  await page.$eval('.planner .plan-ev.sop', el => el.click());
  const info = await page.textContent('.planner .plan-info');
  expect(await page.isVisible('.planner .plan-info') && info.includes('Via Po 10, Torino · Vedi su Maps') && info.includes('verificare i balconi'), 'scheda dell\'impegno: ' + info);
  expect(await page.evaluate(() => view) === 'sop', 'toccare un impegno non deve uscire dal modulo');
  // trascinamento: impegno gia' fissato (con conferma) e blocco "questo"
  const drag = async (fromSel, toSel) => {
    await page.$eval(fromSel, el => el.scrollIntoView({ block: 'center' }));
    const a = await page.locator(fromSel).boundingBox();
    await page.mouse.move(a.x + 10, a.y + 5); await page.mouse.down();
    await page.mouse.move(a.x + 14, a.y + 12, { steps: 3 });
    await page.$eval(toSel, el => el.scrollIntoView({ block: 'nearest' }));
    const b = await page.locator(toSel).boundingBox();
    await page.mouse.move(b.x + 10, b.y + 5, { steps: 8 }); await page.mouse.up();
  };
  await drag('.planner .plan-ev.sop', `.planner [data-plan-day="${daysAgo(-1)}"][data-plan-time="12:00"]`);
  expect((await page.textContent('.planner .plan-info')).includes('Spostare'), 'manca la conferma dello spostamento');
  await page.click('.planner [data-plan-move]');
  await page.waitForFunction(d => window.__fake.docs('sopralluoghi').some(s => s.quando === d + 'T12:00'), daysAgo(-1));
  await drag('.planner .plan-ev.new', `.planner [data-plan-day="${daysAgo(-1)}"][data-plan-time="16:00"]`);
  expect(await page.inputValue('#sopTime') === '16:00', 'trascinare "questo" doveva cambiare l\'ora del modulo: ' + await page.inputValue('#sopTime'));
  await page.selectOption('#sopTime', '14:00');
  await page.$eval('#sopTime', i => i.dispatchEvent(new Event('change', { bubbles: true })));
  if (shotsDir) await (await page.$('.planner')).screenshot({ path: path.join(shotsDir, 'agenda-pianifica.png') });
  await page.click('#sopBackBtn');
  // anche negli appuntamenti delle chiamate
  await show_(page, 'detail', "selectedId='c1'");
  expect(await page.$('#callApptWrap .planner .plan-grid'), 'manca l\'agenda nel modulo dell\'appuntamento');
  // cantiere non presente tra i progetti, oggi piu' tardi
  await page.evaluate(d => window.__fake.put('sopralluoghi', 'sx', { quando: d + 'T23:59', durata: 60, projectId: '', titolo: 'Cantiere di prova', via: 'Via Milano 3', citta: 'Bra', note: '' }), daysAgo(0));
  await page.waitForFunction(() => sops.length === 2);
  const agenda = await show_(page, 'agenda');
  expect(agenda.includes('Cantiere di prova'), 'il sopralluogo di oggi non compare in Oggi');
  expect((await page.textContent('#sidebarToday')).includes('Cantiere di prova'), 'non compare nel riepilogo laterale');
  const appt = await show_(page, 'appt', "apptSubView='list'");
  expect(appt.includes('Residenza Aurora') && appt.includes('Cantiere di prova'), 'non compaiono negli Appuntamenti');
  await show_(page, 'appt', "apptSubView='calendar'; apptWeekOffset=0");
  expect(await page.$('.appt-chip.sop'), 'non compare nel calendario settimanale');
  await page.evaluate(() => { mapFilters.portaleSeguiti = false; });
  await show_(page, 'map');
  await page.waitForSelector('.map-mk.sop', { timeout: 15000 });
  // apertura dal calendario, esito ed eliminazione
  await show_(page, 'appt', "apptSubView='list'");
  await page.click('#main [data-sop-id="sx"] .sop-tag');   // sul titolo: al centro della scheda c'e' il link alla mappa
  await page.waitForSelector('#sopNoteDopo');
  await page.fill('#sopNoteDopo', 'getto previsto a novembre');
  await page.click('#sopSaveBtn');
  await page.waitForFunction(() => (window.__fake.docs('sopralluoghi').find(s => s.id === 'sx') || {}).noteDopo === 'getto previsto a novembre');
  await page.waitForFunction(() => view === 'appt');
  await page.click('#main [data-sop-id="sx"] .sop-tag');   // sul titolo: al centro della scheda c'e' il link alla mappa
  await page.click('#sopDelBtn');
  await page.click('#sopDelYes');
  await page.waitForFunction(() => !window.__fake.docs('sopralluoghi').some(s => s.id === 'sx'));
  await page.evaluate(() => { mapFilters.portaleSeguiti = true; });
});

await test('suggerisci quando: incastra il sopralluogo prima dell\'appuntamento a Casale', async () => {
  // primo giorno lavorativo da domani in poi, appuntamento alle 16 a Casale
  const D = await page.evaluate(() => { for (let i = 2; i < 9; i++) { const d = addDaysISO(todayISO(), i), w = new Date(d + 'T12:00:00').getDay(); if (w && w !== 6) return d; } });
  await page.evaluate(D => {
    window.__fake.put('contacts', 'c5', { nome: 'Test', cognome: 'Casale', via: 'Via Roma 5', citta: 'Casale Monferrato' });
    window.__fake.put('calls', 'k5', { contactId: 'c5', data: todayISO(), esito: 'Appuntamento fissato', appuntamento: D + 'T16:00', note: '' });
  }, D);
  await page.waitForFunction(() => calls.some(k => k.id === 'k5'));
  await show_(page, 'appt', "apptSubView='list'");
  await page.click('#main [data-sop-new]');
  await page.waitForSelector('#sopVia');
  await page.fill('#sopTitolo', 'Prova Corso Lione');
  await page.fill('#sopVia', 'Corso Lione 10');
  await page.fill('#sopCitta', 'Torino');
  expect(await page.inputValue('#sopDur') === '10', 'durata predefinita del sopralluogo: ' + await page.inputValue('#sopDur'));
  await page.click('[data-trip-run]');
  await page.waitForSelector('.trip-opt', { timeout: 30000 });
  const txt = await page.textContent('.trip-list');
  expect(txt.includes('Casale Test alle 16:00'), 'nessun suggerimento prima dell\'appuntamento a Casale:\n' + txt);
  const picks = await page.$$eval('.trip-opt', b => b.map(x => x.dataset.tripPick));
  const mine = picks.find(p => p.startsWith(D + '|'));
  expect(mine, 'manca il giorno dell\'appuntamento a Casale (' + D + ') tra i suggerimenti: ' + picks.join(', '));
  const t = mine.split('|')[1];
  expect(t < '16:00' && t > '13:00', 'orario suggerito poco sensato: ' + t);
  await page.click(`.trip-opt[data-trip-pick="${mine}"]`);
  expect(await page.inputValue('#sopDate') === D && await page.inputValue('#sopTime') === t, 'il suggerimento non ha compilato data e ora');
  if (shotsDir) await (await page.$('.trip-box')).screenshot({ path: path.join(shotsDir, 'suggerisci-quando.png') });
  await page.click('#sopBackBtn');
});

await test('fasi: in attesa di Michael, file allegato alla fase dalla timeline e da Oggi', async () => {
  await page.evaluate(d => window.__fake.put('projects', 'p4', { codice: '4800004', nome: 'Torre Delta', via: 'Via Roma 9', citta: 'Torino', partecipanti: [], fasi: { richiesta: d }, createdAt: 4, updatedAt: 4 }), daysAgo(10));
  await page.waitForFunction(() => projects.some(p => p.id === 'p4'));
  let txt = await show_(page, 'agenda');
  expect(await page.$('#waitingCard[open]') && /In attesa di Michael \/ Claudia\s*1/.test(await page.textContent('#waitingCard')) && txt.includes('Torre Delta') && txt.includes('attesa da Michael da 10 giorni'), 'manca il promemoria:\n' + txt.slice(0, 1500));
  const file = name => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 prova') });
  let [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#main [data-phase-attach="p4|propostaTecnica"]')]);
  await fc.setFiles(file('proposta-tecnica.pdf'));
  await page.waitForFunction(() => (window.__fake.docs('projects').find(p => p.id === 'p4').fasi || {}).propostaTecnica, null, { timeout: 15000 }).catch(async e => { throw new Error('passo 1 (proposta): ' + JSON.stringify(await page.evaluate(() => ({ p4: window.__fake.docs('projects').find(p => p.id === 'p4'), files: [...window.__fake.files.keys()], notice: document.getElementById('noticeBar').innerText, view })))); });
  let p4 = await page.evaluate(() => window.__fake.docs('projects').find(p => p.id === 'p4'));
  expect(p4.fasi.propostaTecnica === daysAgo(0) && (p4.allegati || []).some(a => a.tag === 'propostaTecnica' && a.nome === 'proposta-tecnica.pdf'), 'file o fase non registrati: ' + JSON.stringify(p4));
  await page.waitForFunction(() => (projects.find(p => p.id === 'p4').fasi || {}).propostaTecnica);   // l'app riceve l'aggiornamento un attimo dopo
  txt = await show_(page, 'agenda');
  expect(!(await page.textContent('#waitingCard')).includes('Torre Delta'), 'dopo l\'arrivo la commessa non deve essere piu\' in attesa');
  expect(await page.$('#waitingCard:not([open])'), 'senza commesse in attesa il riquadro deve restare chiuso');
  await show_(page, 'projectDetail', "selectedProjectId='p4'");
  expect((await page.textContent('#main .timeline')).includes('proposta-tecnica.pdf'), 'il file non compare sotto la fase');
  // anche se si e' appena spostato un impegno nell'agenda di un altro modulo (il suo blocco dei ridisegni non vale qui)
  expect(await page.evaluate(() => { plannerHold = Date.now() + 5000; return !!plannerHoldBox && !plannerHoldBox.isConnected; }), 'manca il blocco dell\'agenda spostata nel test dei sopralluoghi');
  [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#main [data-phase-attach="p4|offertaEconomica"]')]);
  await fc.setFiles(file('offerta.pdf'));
  await page.waitForFunction(() => (window.__fake.docs('projects').find(p => p.id === 'p4').fasi || {}).offertaEconomica, null, { timeout: 15000 }).catch(async e => { throw new Error('passo 2 (offerta): ' + JSON.stringify(await page.evaluate(() => ({ p4: window.__fake.docs('projects').find(p => p.id === 'p4'), notice: document.getElementById('noticeBar').innerText, view })))); });
  p4 = await page.evaluate(() => window.__fake.docs('projects').find(p => p.id === 'p4'));
  expect(p4.allegati.length === 2 && p4.allegati.some(a => a.tag === 'offertaEconomica'), 'offerta non allegata: ' + JSON.stringify(p4.allegati));
  await page.waitForFunction(() => document.querySelector('#main .timeline') && document.querySelector('#main .timeline').textContent.includes('offerta.pdf'), null, { timeout: 15000 }).catch(async e => { throw new Error('passo 3 (timeline): ' + JSON.stringify(await page.evaluate(() => ({ view, can: canAutoRender(), hold: plannerHold - Date.now(), glob: (projects.find(p => p.id === 'p4') || {}).fasi })))); });
});

await test('fasi: PDF della conferma d\'ordine sulla timeline, data dell\'ordine e modulo compilato', async () => {
  await page.evaluate(d => window.__fake.put('projects', 'pco', { codice: '4800077', nome: 'Torre Conferma', via: 'Via Roma 9', citta: 'Torino', partecipanti: [], fasi: { richiesta: d }, createdAt: 4, updatedAt: 4 }), daysAgo(60));
  await page.waitForFunction(() => projects.some(p => p.id === 'pco'));
  await show_(page, 'projectDetail', "selectedProjectId='pco'");
  const it = iso => iso.split('-').reverse().join('.'), doc = () => page.evaluate(() => window.__fake.docs('projects').find(p => p.id === 'pco'));
  const pdf = (nome, prog, num, data) => ({ name: nome, mimeType: 'application/pdf', buffer: Buffer.from(fakeLinesPdf(["Conferma d'ordine", 'Ordine nr. ' + num, 'Data ' + it(data), 'Progetto nr. ' + prog, 'Totale merce 1.234,50']), 'latin1') });
  const allega = async f => { await apriFase(page, 'confermaOrdine'); const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click('#main [data-phase-attach="pco|confermaOrdine"]')]).catch(async e => { throw new Error(f.name + ': ' + e.message.split('\n')[0] + ' ' + await page.evaluate(() => JSON.stringify({ view, notice: document.getElementById('noticeBar').innerText, n: document.querySelectorAll('[data-phase-attach="pco|confermaOrdine"]').length }))); }); await fc.setFiles(f); };
  const avviso = re => page.waitForFunction(s => new RegExp(s).test(document.getElementById('noticeBar').innerText), re, { timeout: 15000 }).catch(async () => { throw new Error(`avviso "${re}" non comparso: ` + await page.evaluate(() => document.getElementById('noticeBar').innerText)); });
  // di un altro progetto: non si allega da solo
  await allega(pdf('altro.pdf', '4899999', '555', daysAgo(3)));
  await avviso('progetto 4899999');
  expect(!((await doc()).allegati || []).length && !(await doc()).fasi.confermaOrdine, 'PDF di un altro progetto allegato senza chiedere');
  // il suo: allegato, fase con la data dell'ordine, modulo compilato; salvando l'ordine il PDF non si allega due volte
  await allega(pdf('conferma.pdf', '4800077', '777', daysAgo(5)));
  await page.waitForSelector('#ordNumero', { timeout: 15000 });
  let d = await doc();
  expect(d.fasi.confermaOrdine === daysAgo(5) && d.allegati.length === 1 && d.allegati[0].tag === 'confermaOrdine', 'allegato o data della fase: ' + JSON.stringify([d.fasi, d.allegati]));
  expect(await page.inputValue('#ordNumero') === '777' && await page.inputValue('#ordImporto') === '1.234,50' && await page.inputValue('#ordData') === daysAgo(5) && !(await page.$('#ordAttachPdf')) && !/non sembra una conferma/.test(await page.textContent('.pdf-info')), 'modulo dell\'ordine non compilato');
  expect((await page.textContent('#main .timeline')).includes('conferma.pdf'), 'il PDF non compare sotto la fase');
  if (shotsDir) { const vs = page.viewportSize(); await page.setViewportSize({ width: 1280, height: 1500 }); await page.screenshot({ path: path.join(shotsDir, 'fase-conferma-ordine.png') }); await page.setViewportSize(vs); }
  await page.click('#ordSaveBtn');
  await page.waitForFunction(() => (projects.find(p => p.id === 'pco').ordini || []).length === 1 && !document.getElementById('ordNumero'));
  d = await doc();
  expect(d.ordini[0].importo === 1234.5 && d.allegati.length === 1, 'ordine o allegati dopo il salvataggio: ' + JSON.stringify([d.ordini, d.allegati]));
  // lo stesso file non si ripete; un PDF che non e' una conferma si allega e basta, senza toccare la data
  await allega(pdf('conferma.pdf', '4800077', '777', daysAgo(5)));
  await avviso('già allegato');
  await allega({ name: 'firmata.pdf', mimeType: 'application/pdf', buffer: Buffer.from(fakeLinesPdf(['Documento firmato']), 'latin1') });
  await page.waitForFunction(() => document.querySelector('#main .timeline')?.textContent.includes('firmata.pdf'), null, { timeout: 15000 });
  d = await doc();
  expect(d.allegati.length === 2 && d.fasi.confermaOrdine === daysAgo(5) && !(await page.$('#ordNumero')), 'secondo allegato: ' + JSON.stringify([d.fasi, d.allegati]));
  await page.evaluate(async () => { hideNotice(); await db.collection('projects').doc('pco').delete(); });
  await page.waitForFunction(() => !projects.some(p => p.id === 'pco'));
});

await test('ordini gia\' salvati con il simbolo del marchio letto male: si vede ®', async () => {
  await page.evaluate(d => window.__fake.put('projects', 'pae', { codice: '4990009', nome: 'Torre Marchio', partecipanti: [], fasi: { richiesta: d, confermaOrdine: d }, createdAt: 9, updatedAt: 9,
    ordini: [{ id: 'oae', data: d, numero: '77', importo: 100, righe: [{ codice: '1211119', descrizione: 'IsokorbÆ T K-M7-V1-H220', qta: 5, um: 'PZ', prezzo: 10, totale: 50 }], verifica: { righe: [{ codice: '1211119', descrizione: '', qta: 9, um: 'PZ', prezzo: 10 }], file: 'x.pdf', il: d, recuperi: [] } }] }), daysAgo(5));
  await page.waitForFunction(() => projects.some(p => p.id === 'pae'));
  const txt = await show_(page, 'deliveries');
  expect(/4 pz Isokorb® T K-M7-V1-H220/.test(txt) && !txt.includes('Æ'), 'marchio in Consegne:\n' + txt.slice(0, 600));
  expect(await page.evaluate(() => articleCategory(projects.find(p => p.id === 'pae').ordini[0].righe[0]).label) === 'Isokorb T tipo K', 'categoria dell\'articolo');
  await page.evaluate(() => db.collection('projects').doc('pae').delete());
  await page.waitForFunction(() => !projects.some(p => p.id === 'pae'));
});

await test('progetti: in corso (prima i confermati), conclusi, persi; la ricerca segnala gli altri gruppi', async () => {
  const d = daysAgo(30), P = { zz5: ['4990005', {}], zz4: ['4990004', { confermaOrdine: d }], zz3: ['4990003', {}], zz2: ['4990002', { confermaOrdine: d, cantiereFinito: d }], zz1: ['4990001', {}, 'persa'], zz6: ['4990006', { confermaOrdine: d }] };
  await page.evaluate(([P, d]) => Object.entries(P).forEach(([id, [codice, f, esito]]) => window.__fake.put('projects', id, { codice, nome: 'Gruppo ' + id, partecipanti: [], fasi: { richiesta: d, ...f }, ...(esito ? { esito } : {}), createdAt: 9, updatedAt: 9 })), [P, d]);
  await page.waitForFunction(() => projects.filter(p => p.id.startsWith('zz')).length === 6);
  await show_(page, 'projects', "projectsSearch='gruppo zz'; projectsPhaseFilter='open'");
  const ids = () => page.evaluate(() => [...document.querySelectorAll('#projList [data-project-id]')].map(x => x.dataset.projectId).join());
  expect(await ids() === 'zz4,zz6,zz3,zz5', 'in corso: prima i confermati, poi per numero: ' + await ids());
  const txt = await page.innerText('#projList');
  expect(/1 in Conclusi · 1 in Persi[\s\S]*Con ordine confermato \(2\)[\s\S]*Senza conferma d'ordine \(2\)/.test(txt), 'titoli o risultati negli altri gruppi:\n' + txt);
  expect(await page.evaluate(() => document.querySelectorAll('.subnav [data-proj-group]').length) === 3 && !(await page.$('#projPhaseFilter')), 'i gruppi devono essere tre');
  await page.click('.subnav [data-proj-group="done"]'); expect(await ids() === 'zz2', 'conclusi: ' + await ids());
  await page.click('#projList [data-proj-group="lost"]'); expect(await ids() === 'zz1', 'persi, dal risultato della ricerca: ' + await ids());
  await page.evaluate(() => { projectsSearch = ''; projectsPhaseFilter = 'open'; renderMain(); return Promise.all(projects.filter(p => p.id.startsWith('zz')).map(p => db.collection('projects').doc(p.id).delete())); });
  await page.waitForFunction(() => !projects.some(p => p.id.startsWith('zz')));
});

await test('verifica della merce: ordine firmato e conferma a confronto, merce rimasta fino al viaggio che la porta', async () => {
  // offerta firmata "ristampata": caratteri sostituiti, la P sparita, il 7 che nel pie' di pagina non c'e'
  const dec = await page.evaluate(() => {
    const piede = PDF_PIEDE.map(r => r.join('').replace(/\*/g, 'x')), righe = ['Progetto nr. 4800055', "Prezzi indicati nell'offerta", '10 1211117', 'Isokorb T K', 'Prezzo|100|PZ|11,00|1.100,00', 'Sconto extra|-10,00|%|1.100,00|-110,00', 'Prezzo netto|100|PZ|9,90|990,00', 'Totale merce|990,00'];
    const tab = new Map(), cod = c => { if (!tab.has(c)) tab.set(c, String.fromCharCode(0x2200 + tab.size)); return tab.get(c); }, items = [];
    [...righe, ...piede.map(t => t + '  ')].forEach((t, i) => { let x = 20; [...t].forEach(c => { if (c === '|') { x += 30; return; } if (c !== 'P') items.push({ str: cod(c), width: 5, transform: [1, 0, 0, 1, x, 800 - i * 12] }); x += 5; }); });
    const l = pdfDecifra(items); return l && { r: parseOrderConfirmation(l), l };
  });
  expect(dec && dec.r.tipo === 'offerta' && dec.r.progetto === '4800055' && dec.r.totaleMerce === 990 && dec.r.righe.length === 1 && dec.r.righe[0].codice === '1211117' && dec.r.righe[0].qta === 100 && dec.r.righe[0].um === 'PZ' && dec.r.righe[0].prezzo === 9.9, 'offerta ristampata: ' + JSON.stringify(dec));
  expect(await page.evaluate(() => pdfDecifra([...'Un testo qualsiasi che non ha niente a che vedere con il documento atteso, lungo abbastanza'].map((c, i) => ({ str: c, width: 5, transform: [1, 0, 0, 1, i * 5, 100] })))) === null, 'un testo estraneo non va decifrato');

  await page.evaluate(d => window.__fake.put('projects', 'pme', { codice: '4800055', nome: 'Torre Merce', via: 'Via Roma 9', citta: 'Torino', partecipanti: [], fasi: { richiesta: d }, createdAt: 4, updatedAt: 4 }), daysAgo(60));
  await page.waitForFunction(() => projects.some(p => p.id === 'pme'));
  await show_(page, 'projectDetail', "selectedProjectId='pme'");
  const it = iso => iso.split('-').reverse().join('.'), doc = () => page.evaluate(() => window.__fake.docs('projects').find(p => p.id === 'pme'));
  const eur = n => n.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.'), tot = a => eur(a.reduce((s, x) => s + x[1] * 10, 0));
  const file = (name, righe) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(fakeLinesPdf(righe), 'latin1') });
  const art = (a, netto) => a.flatMap(([c, q, d], i) => [`${(i + 1) * 10} ${c}`, `Isokorb T ${d}`, ...(netto ? [`Prezzo ${q} PZ 11,00 ${eur(q * 11)}`] : []), `Prezzo netto ${q} PZ 10,00 ${eur(q * 10)}`]);
  const conferma = (name, num, data, a) => file(name, ["Conferma d'ordine", 'Ordine nr. ' + num, 'Data ' + it(data), 'Progetto nr. 4800055', 'Pos. Codice articolo', ...art(a), 'Totale merce ' + tot(a)]);
  const offerta = (name, prog, a) => file(name, ['Schoeck', 'Offerta nr. 20900001', 'Data ' + it(daysAgo(20)), 'Progetto nr. ' + prog, 'Pos. Codice articolo', ...art(a, true), 'Totale merce ' + tot(a)]);
  const scegli = async (sel, files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 5000 }), page.click(sel)]); await fc.setFiles(files); };
  // insieme: conferma e ordine firmato -> confronto prima di salvare
  await scegli('#ordPdfBtn', [offerta('firmata.pdf', '4800055', [['1211111', 100, 'K-M7'], ['1211112', 24, 'K-M9'], ['1211113', 40, 'D-MM2']]), conferma('conferma.pdf', '901', daysAgo(10), [['1211111', 75, 'K-M7'], ['1211112', 24, 'K-M9'], ['1211113', 30, 'D-MM2']])]);
  await page.waitForSelector('.pdf-info .merce-tab', { timeout: 15000 });
  let txt = await page.innerText('.pdf-info .merce-box');
  expect(/1211111\s+100\s+75\s+25/.test(txt) && /1211113\s+40\s+30\s+10/.test(txt) && !txt.includes('1211112'), 'confronto prima di salvare:\n' + txt);
  await page.click('#ordSaveBtn');
  await page.waitForSelector('.order-item .merce-warn');
  let d = await doc();
  expect(d.ordini[0].verifica.righe.length === 3 && d.ordini[0].verifica.righe[0].qta === 100 && d.ordini[0].importo === 1290, 'ordine salvato: ' + JSON.stringify(d.ordini));
  await page.waitForFunction(() => (window.__fake.docs('projects').find(p => p.id === 'pme').allegati || []).length === 2, null, { timeout: 15000 });
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'verifica-merce-telefono.png'), fullPage: true });
  // promemoria in Oggi e in Consegne
  txt = await show_(page, 'agenda');
  expect(/Merce rimasta da caricare \(1\)[\s\S]*Torre Merce[\s\S]*25 pz Isokorb T K-M7[\s\S]*10 pz Isokorb T D-MM2/.test(txt), 'manca in Oggi:\n' + txt.slice(0, 1500));
  txt = await show_(page, 'deliveries');
  expect(/Merce rimasta da caricare[\s\S]*Torre Merce[\s\S]*25 pz[\s\S]*ordine n° 901/.test(txt), 'manca in Consegne:\n' + txt.slice(0, 900));
  // senza un ordine successivo non si segna per sbaglio
  await page.click('.merce-card [data-merce="carica"]'); await page.click('[data-merce="salva-carica"]');
  expect(/Scegli l'ordine/.test(await page.textContent('[data-merce-err]')) && !(await doc()).ordini[0].verifica.recuperi.length, 'recupero salvato senza scegliere l\'ordine');
  await page.click('[data-merce="chiudi"]');
  // ordine nuovo: avviso, e i pezzi in piu' della sua conferma coprono da soli una parte del mancante
  await show_(page, 'projectDetail', "selectedProjectId='pme'");
  await scegli('#ordPdfBtn', [conferma('conferma2.pdf', '902', daysAgo(2), [['1211111', 45, 'K-M7'], ['1211112', 5, 'K-M9']]), offerta('firmata2.pdf', '4800055', [['1211111', 20, 'K-M7'], ['1211112', 5, 'K-M9']])]);
  await page.waitForSelector('.merce-nuovo', { timeout: 15000 });
  expect(/25 pz Isokorb T K-M7/.test(await page.innerText('.merce-nuovo')) && !(await page.$('#ordRecupera')), 'avviso sull\'ordine nuovo');
  await page.click('#ordSaveBtn');
  await page.waitForFunction(() => (projects.find(p => p.id === 'pme').ordini || []).length === 2 && !document.getElementById('ordNumero'));
  d = await doc();
  let o1 = d.ordini.find(o => o.numero === '901'), o2 = d.ordini.find(o => o.numero === '902');
  expect(o1.verifica.recuperi.length === 1 && o1.verifica.recuperi[0].qta === 25 && o1.verifica.recuperi[0].con === o2.id, 'recupero automatico: ' + JSON.stringify(o1.verifica.recuperi));
  const resta = () => page.evaluate(() => merceRimasta(projects.find(p => p.id === 'pme')).map(x => [x.o.numero, x.v.resta.map(y => [y.codice, y.resta])]));
  expect(JSON.stringify(await resta()) === '[["901",[["1211113",10]]]]', 'merce ancora da caricare: ' + JSON.stringify(await resta()));
  // il resto segnato a mano, prima in parte
  await page.click(`[data-merce-key="pme|${o1.id}"] [data-merce="carica"]`);
  await page.fill('[data-merce-q="1211113"]', '12'); await page.click('[data-merce="salva-carica"]');
  expect(/più pezzi di quelli rimasti/.test(await page.textContent('[data-merce-err]')), 'accettati piu\' pezzi di quelli rimasti');
  await page.fill('[data-merce-q="1211113"]', '4'); await page.click('[data-merce="salva-carica"]');
  await page.waitForFunction(() => { const v = merceRimasta(projects.find(p => p.id === 'pme')); return v.length === 1 && v[0].v.resta[0].resta === 6; });
  await page.click(`[data-merce-key="pme|${o1.id}"] [data-merce="carica"]`);
  await page.selectOption('[data-merce-con]', ''); await page.click('[data-merce="salva-carica"]');
  await page.waitForFunction(() => !merceRimasta(projects.find(p => p.id === 'pme')).length);
  expect(!(await show_(page, 'deliveries')).includes('Merce rimasta da caricare'), 'il promemoria resta anche a merce sistemata');
  // eliminando l'ordine che l'aveva portata, la merce torna da caricare
  await page.evaluate(id => { const p = projects.find(p => p.id === 'pme'); return saveProjectOrders(p, p.ordini.filter(o => o.id !== id)); }, o2.id);
  await page.waitForFunction(() => projects.find(p => p.id === 'pme').ordini.length === 1);
  expect(JSON.stringify(await resta()) === '[["901",[["1211111",25],["1211113",4]]]]', 'dopo l\'eliminazione: ' + JSON.stringify(await resta()));
  // quantita' corrette a mano; poi offerta di un altro progetto rifiutata
  await show_(page, 'projectDetail', "selectedProjectId='pme'");
  await page.click(`[data-merce-key="pme|${o1.id}"] [data-merce="mano"]`);
  await page.fill('[data-merce-q="1211111"]', '75'); await page.fill('[data-merce-q="1211113"]', '30'); await page.click('[data-merce="salva-mano"]');
  await page.waitForFunction(() => /Merce completa: tutti i 3/.test(document.querySelector('.order-item').innerText));
  await page.click(`[data-merce-key="pme|${o1.id}"] [data-merce="togli"]`);
  await page.waitForSelector('[data-merce="scegli"]'); await page.click('[data-merce="scegli"]');
  await scegli('[data-merce="pdf"]', [offerta('altra.pdf', '4899999', [['1211111', 100, 'K-M7']])]);
  await page.waitForFunction(() => /progetto 4899999/.test((document.querySelector('.merce-box .pdf-warn') || {}).textContent || ''), null, { timeout: 15000 });
  expect(!(await doc()).ordini[0].verifica, 'confronto salvato con l\'offerta di un altro progetto');
  await page.evaluate(async () => { merceForm = null; hideNotice(); await db.collection('projects').doc('pme').delete(); });
  await page.waitForFunction(() => !projects.some(p => p.id === 'pme'));
  // tutti e due insieme sulla fase "Conferma d'ordine": modulo compilato con il confronto; l'offerta non diventa un ordine
  await page.evaluate(d => window.__fake.put('projects', 'pme', { codice: '4800055', nome: 'Torre Merce', partecipanti: [], fasi: { richiesta: d }, createdAt: 4, updatedAt: 4 }), daysAgo(60));
  await page.waitForFunction(() => projects.some(p => p.id === 'pme'));
  await show_(page, 'projectDetail', "selectedProjectId='pme'");
  await apriFase(page, 'confermaOrdine');
  await scegli('#main [data-phase-attach="pme|confermaOrdine"]', [offerta('firmata.pdf', '4800055', [['1211111', 100, 'K-M7']]), conferma('conferma.pdf', '903', daysAgo(3), [['1211111', 90, 'K-M7']])]);
  await page.waitForSelector('.pdf-info .merce-tab', { timeout: 15000 });
  expect(await page.inputValue('#ordNumero') === '903' && /1211111\s+100\s+90\s+10/.test(await page.innerText('.pdf-info .merce-tab')), 'confronto dalla timeline');
  await page.click('#ordSaveBtn');
  await page.waitForFunction(() => { const p = projects.find(p => p.id === 'pme'); return (p.ordini || []).length === 1 && merceRimasta(p).length === 1; });
  expect((await doc()).allegati.length === 2, 'allegati ripetuti salvando: ' + JSON.stringify((await doc()).allegati));
  await page.evaluate(async () => { merceForm = null; hideNotice(); await db.collection('projects').doc('pme').delete(); });
  await page.waitForFunction(() => !projects.some(p => p.id === 'pme'));
});

await test('cosa fare in zona e la mia posizione sulla mappa', async () => {
  await page.evaluate(() => {
    const s = window.__fake.docs('portale').find(d => d.id === 'ps1'); window.__fake.put('portale', 'ps1', { ...s, geo: { lat: 44.70, lng: 8.03, a: 'Corso Italia 5, Alba', v: GEO_V } });
    const i = window.__fake.docs('portaleImport').find(d => d.id === '9000001'); window.__fake.put('portaleImport', '9000001', { ...i, geo: { lat: 45.07, lng: 7.68, a: 'Torino', v: GEO_V } });
  });
  await show_(page, 'agenda', 'startPortalImport()');
  await page.waitForFunction(() => portalImport && portalImport.get('9000001') && portalImport.get('9000001').geo && portalSaved.get('9000002') && portalSaved.get('9000002').geo);
  await show_(page, 'agenda');
  await page.fill('#zonePlace', 'Alba');
  await page.click('[data-zone-place]');
  await page.waitForFunction(() => /Giro di[\s\S]*?da Alba/.test(document.querySelector('.zone-card').innerText));
  let txt = await page.textContent('.zone-card');
  expect(txt.includes('Palazzina di 8 alloggi') && !txt.includes('Nuovo complesso residenziale'), 'cantieri vicino ad Alba:\n' + txt);
  expect(/Giro di 1 tappa/.test(txt), 'riepilogo del giro:\n' + txt);
  const href = await page.getAttribute('.zone-sum a.btn', 'href');
  expect(href.includes('origin=44.7,8.03') && href.includes('destination=44.7,8.03') && href.includes('travelmode=driving'), 'link del giro: ' + href);
  await page.click('[data-zone-here]');
  await page.waitForFunction(() => /Giro di[\s\S]*?dalla tua posizione/.test(document.querySelector('.zone-card').innerText));
  txt = await page.textContent('.zone-card');
  expect(txt.includes('Nuovo complesso residenziale') && txt.includes('Residenza Aurora') && !txt.includes('Palazzina di 8 alloggi'), 'cantieri vicino a Torino:\n' + txt);
  expect(/Giro di 2 tappe/.test(txt) && txt.includes('dalla partenza') && txt.includes('dalla tappa 1'), 'tappe del giro:\n' + txt);
  await page.waitForFunction(() => document.querySelectorAll('#zoneMap .zone-pin').length === 3 && document.querySelector('#zoneMap .leaflet-interactive'));
  await page.click('.zone-route [data-zone-drop]');
  await page.waitForFunction(() => /Giro di 1 tappa/.test(document.querySelector('.zone-card').innerText) && /Altri cantieri nel raggio \(1\)/.test(document.querySelector('.zone-card').innerText));
  await page.click('.zone-others summary');
  await page.click('.zone-others [data-zone-add]');
  await page.waitForFunction(() => /Giro di 2 tappe/.test(document.querySelector('.zone-card').innerText));
  if (shotsDir) await (await page.$('.zone-card')).screenshot({ path: path.join(shotsDir, 'cosa-fare-in-zona.png') });
  await page.click('.zone-card [data-zone-map]');
  await page.waitForFunction(() => view === 'map');
  await page.waitForSelector('.me-dot', { timeout: 15000 });
});

await test('indirizzi: aprono la posizione su Maps, non le indicazioni', async () => {
  await show_(page, 'detail', "selectedId='c1'");
  const href = await page.getAttribute('#main a.addr-link[href*="google.com/maps"]', 'href');
  expect(href.startsWith('https://www.google.com/maps/search/?api=1&query=') && !href.includes('/dir/') && /Vedi su Maps/.test(await page.textContent('#main a.addr-link[href*="google.com/maps"]')), 'link indirizzo: ' + href);
});

await test('contatto: salva nella rubrica del telefono (vCard)', async () => {
  await show_(page, 'detail', "selectedId='c1'");
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#vcardBtn')]);
  const txt = fs.readFileSync(await dl.path(), 'utf8');
  expect(dl.suggestedFilename() === 'Rossi Mario.vcf', 'nome del file: ' + dl.suggestedFilename());
  for (const l of ['BEGIN:VCARD', 'N:Rossi;Mario;;;', 'FN:Mario Rossi', 'ORG:Studio Rossi', 'TITLE:Architetto', 'TEL;TYPE=CELL,VOICE:333 1234567', 'EMAIL;TYPE=INTERNET,WORK:mario@studiorossi.it', 'ADR;TYPE=WORK:;;Via Roma 1;Torino;;;Italia', 'END:VCARD'])
    expect(txt.includes(l + '\r\n'), 'manca nel vCard: ' + l + '\n' + txt);
});

await test('mail di presentazione: firma richiesta, poi Outlook con destinatario, oggetto e testo', async () => {
  await show_(page, 'detail', "selectedId='c1'");
  await page.click('[data-mail-pres="c1"]');
  expect((await page.textContent('#noticeBar')).includes('manca la tua firma'), 'senza firma doveva chiedere di impostarla');
  await show_(page, 'settings');
  await page.fill('#mpFirma', 'Geom. Prova Test');
  await page.press('#mpFirma', 'Tab');
  await page.waitForFunction(() => (appSettings.mailPres || {}).firma === 'Geom. Prova Test');
  // predefinita l'app di posta (mailto:, Outlook desktop)
  await show_(page, 'detail', "selectedId='c1'");
  await page.evaluate(() => { window.__mailto = []; mailGo = u => window.__mailto.push(u); });
  await page.click('[data-mail-pres="c1"]');
  const mt = await page.evaluate(() => window.__mailto[0] || '');
  expect(mt.startsWith('mailto:mario%40studiorossi.it?subject=SCH%C3%96CK%20Isokorb'), 'app di posta: ' + mt);
  expect((await page.textContent('[data-mail-pres-app="c1"]')).includes('Outlook web'), 'il link piccolo deve offrire Outlook web');
  await page.evaluate(() => { const m = window.__fake.docs('calls').find(k => k.contactId === 'c1' && k.sottotipo === 'presentazione'); if (m) db.collection('calls').doc(m.id).delete(); });
  // Outlook web scelto in Impostazioni
  await show_(page, 'settings');
  await page.selectOption('#mpApp', 'web');
  await page.waitForFunction(() => (appSettings.mailPres || {}).app === 'web');
  await show_(page, 'detail', "selectedId='c1'");
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('[data-mail-pres="c1"]')]);
  const u = new URL(pop.url());
  expect(u.hostname === 'outlook.office.com' && u.searchParams.get('to') === 'mario@studiorossi.it', 'indirizzo: ' + pop.url());
  expect(!u.searchParams.has('body'), 'il testo va negli appunti, non nel collegamento: ' + pop.url());
  expect(u.searchParams.get('subject').includes('Isokorb'), 'oggetto: ' + u.searchParams.get('subject'));
  expect(!pop.url().includes('+') && pop.url().includes('subject=SCH%C3%96CK%20Isokorb'), 'spazi dell\'oggetto da scrivere come %20, non +: ' + pop.url());
  // testo formattato negli appunti, con il grassetto
  const clip = await page.evaluate(async () => { const it = (await navigator.clipboard.read())[0]; return { html: await (await it.getType('text/html')).text(), txt: await (await it.getType('text/plain')).text() }; });
  expect(clip.html.includes('<b>Isokorb</b>') && clip.html.includes('<b>15 minuti</b>') && clip.html.includes('Geom. Prova Test'), 'appunti (html): ' + clip.html.slice(0, 300));
  expect(clip.txt.startsWith('Buongiorno, sono Geom. Prova Test, Tecnico Commerciale Schöck GmbH.') && !clip.txt.includes('**'), 'appunti (testo): ' + clip.txt.slice(0, 200));
  expect((await page.textContent('#noticeBar')).includes('copiato con il grassetto'), 'manca l\'indicazione di incollare');
  await pop.close();
  await page.waitForFunction(() => window.__fake.docs('calls').some(m => m.contactId === 'c1' && m.tipo === 'mail' && m.sottotipo === 'presentazione' && m.oggetto.includes('Isokorb')));
  await show_(page, 'detail', "selectedId='c1'");
  await page.waitForFunction(() => /Mail[\s\S]*presentazione/i.test(document.querySelector('.last-card').innerText));
  // registrata per sbaglio: si toglie
  // un aggiornamento in tempo reale in quel momento richiude l'elenco: si riapre
  for (let n = 0; n < 3 && !(await page.$('.last-mails [data-mail-del-yes]')); n++) {
    if (!(await page.$('.last-mails[open]'))) await page.click('.last-mails summary');
    await page.click('.last-mails [data-mail-del]', { timeout: 3000 }).catch(() => {});
  }
  await page.click('.last-mails [data-mail-del-yes]');
  await page.waitForFunction(() => !window.__fake.docs('calls').some(m => m.contactId === 'c1' && m.tipo === 'mail'));
});

await test('ultimi contatti: la mail conta per i promemoria Da ricontattare', async () => {
  await page.evaluate(([d10, d100, d2]) => {
    window.__fake.put('contacts', 'c7', { nome: 'Solo', cognome: 'Mail' });
    window.__fake.put('calls', 'm7', { tipo: 'mail', sottotipo: 'presentazione', contactId: 'c7', data: d10, ora: '10:00', oggetto: 'x' });
    window.__fake.put('contacts', 'c8', { nome: 'Vecchio', cognome: 'Cliente' });
    window.__fake.put('calls', 'k8', { contactId: 'c8', data: d100, esito: 'Interessato', note: '' });
  }, [daysAgo(10), daysAgo(100), daysAgo(2)]);
  await page.waitForFunction(() => calls.some(m => m.id === 'm7') && calls.some(k => k.id === 'k8'));
  let txt = await show_(page, 'agenda');
  expect(txt.includes('Mail Solo') && txt.includes('mail di presentazione inviata 10 giorni fa'), 'contatto con sola mail non proposto:\n' + txt.slice(0, 2000));
  expect(txt.includes('Cliente Vecchio'), 'il cliente fermo da 100 giorni doveva essere da ricontattare');
  await page.evaluate(d2 => window.__fake.put('calls', 'm8', { tipo: 'mail', sottotipo: 'presentazione', contactId: 'c8', data: d2, ora: '09:00', oggetto: 'x' }), daysAgo(2));
  await page.waitForFunction(() => calls.some(m => m.id === 'm8'));
  txt = await show_(page, 'agenda');
  expect(!txt.includes('Cliente Vecchio'), 'dopo una mail di 2 giorni fa il cliente non va ancora richiamato');
  await show_(page, 'detail', "selectedId='c8'");
  const last = await page.textContent('.last-card');
  expect(last.includes('Interessato') && /Mail[\s\S]*2 giorni fa/i.test(last), 'riquadro ultimi contatti: ' + last);
});

await test('attività: conversione dei vecchi incontri, incontro e mail registrati, Registra l\'incontro', async () => {
  // conversione una tantum: l'appuntamento passato k2 (seme) e' diventato anche un incontro a se'
  await page.waitForFunction(() => appSettings.attivitaV2);
  let st = await page.evaluate(() => { const k2 = calls.find(k => k.id === 'k2'); return { k2, m: calls.find(k => k.tipo === 'incontro' && k.daAppuntamento === 'k2') }; });
  expect(st.k2.incontroId && st.m && st.m.id === st.k2.incontroId && st.m.data === st.k2.appuntamento.slice(0, 10), 'conversione: ' + JSON.stringify(st));
  // incontro registrato dalla scheda contatto
  await show_(page, 'detail', "selectedId='c4'");
  await page.click('#actFormCard [data-act-type="incontro"]');
  if (shotsDir) await (await page.$('#actFormCard')).screenshot({ path: path.join(shotsDir, 'attivita-incontro.png') });
  expect(await page.isVisible('#callMeetNote') && !(await page.isVisible('#callEsito')) && (await page.textContent('#saveCallBtn')) === 'Salva incontro', 'sezioni dell\'incontro');
  await page.fill('#callDate', daysAgo(1));
  await page.selectOption('#callMeetTime', '15:00');
  await page.fill('#callMeetNote', 'visto il cantiere, interessati');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => calls.some(k => k.tipo === 'incontro' && k.note === 'visto il cantiere, interessati'));
  st = await page.evaluate(() => calls.find(k => k.note === 'visto il cantiere, interessati'));
  expect(st.contactId === 'c4' && st.data === daysAgo(1) && st.ora === '15:00' && !st.esito, 'incontro salvato: ' + JSON.stringify(st));
  // mail incollata da Outlook: oggetto, data e ora letti dal testo
  await page.waitForSelector('#actFormCard [data-act-type="mail"]');
  await page.click('#actFormCard [data-act-type="mail"]');
  await page.fill('#callMailPaste', 'Da: Alessandro\nInviato: lunedì 12 ottobre 2026 18:04\nA: info@verdi.it\nOggetto: Offerta Isokorb per Via Roma\n\nBuongiorno, come d\'accordo...');
  expect(await page.inputValue('#callMailSubj') === 'Offerta Isokorb per Via Roma' && await page.inputValue('#callDate') === '2026-10-12', 'lettura della mail incollata');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => calls.some(k => k.tipo === 'mail' && k.oggetto === 'Offerta Isokorb per Via Roma'));
  st = await page.evaluate(() => calls.find(k => k.oggetto === 'Offerta Isokorb per Via Roma'));
  expect(st.data === '2026-10-12' && st.ora === '18:04' && st.testo.includes('come d\'accordo'), 'mail salvata: ' + JSON.stringify(st));
  const hist = await page.textContent('#main');
  expect(hist.includes('Storico attività') && /Incontro/.test(hist) && hist.includes('Offerta Isokorb per Via Roma'), 'storico attività');
  // appuntamento passato da registrare: da Oggi a "Registra l'incontro" precompilato
  await page.evaluate(d => window.__fake.put('calls', 'k9a', { contactId: 'c3', data: d, esito: 'Appuntamento fissato', appuntamento: d + 'T11:30', note: '', progetti: ['p2'] }), daysAgo(2));
  await page.waitForFunction(() => calls.some(k => k.id === 'k9a'));
  await show_(page, 'agenda');
  await page.waitForSelector('.meet-reg-card [data-meet-register="k9a"]');
  await page.click('.meet-reg-card [data-meet-register="k9a"]');
  await page.waitForFunction(() => view === 'detail' && selectedId === 'c3' && document.querySelector('#actFormCard [data-act-type="incontro"].on'));
  expect(await page.inputValue('#callDate') === daysAgo(2) && await page.inputValue('#callMeetTime') === '11:30', 'incontro non precompilato');
  await page.fill('#callMeetNote', 'incontro registrato da Oggi');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => { const m = calls.find(k => k.note === 'incontro registrato da Oggi'); const a = calls.find(k => k.id === 'k9a'); return m && a && a.incontroId === m.id; });
  await page.waitForFunction(() => view === 'agenda', null, { timeout: 3000 }).catch(() => {});
  expect(await page.evaluate(() => view) === 'agenda', 'salvato l\'incontro non torna su Oggi: ' + await page.evaluate(() => view));
  st = await page.evaluate(() => calls.find(k => k.note === 'incontro registrato da Oggi'));
  expect(st.daAppuntamento === 'k9a' && (st.progetti || []).includes('p2'), 'collegamento con l\'appuntamento: ' + JSON.stringify(st));
  const ag = await show_(page, 'agenda');
  expect(!ag.includes('Incontri da registrare') || !(await page.$('[data-meet-register="k9a"]')), 'l\'appuntamento registrato non deve restare da registrare');
});

await test('clic su un appuntamento: oggi -> registra l\'incontro, registrato -> incontro, futuro -> telefonata', async () => {
  await page.evaluate(([d0, d5]) => {
    window.__fake.put('calls', 'k9b', { contactId: 'c3', data: d0, esito: 'Appuntamento fissato', appuntamento: d0 + 'T00:05', note: 'fissato' });
    window.__fake.put('calls', 'k9c', { contactId: 'c4', data: d0, esito: 'Appuntamento fissato', appuntamento: d5 + 'T10:00', note: 'futuro' });
  }, [daysAgo(0), daysAgo(-5)]);
  await page.waitForFunction(() => calls.some(k => k.id === 'k9b') && calls.some(k => k.id === 'k9c'));
  await show_(page, 'agenda');
  await page.click('#main [data-appt-call-id="k9b"]');
  await page.waitForFunction(() => view === 'detail' && selectedId === 'c3' && document.querySelector('#actFormCard [data-act-type="incontro"].on'));
  await page.fill('#callMeetNote', 'note dell\'incontro di oggi');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => (calls.find(k => k.id === 'k9b') || {}).incontroId);
  await show_(page, 'agenda');
  await page.click('#main [data-appt-call-id="k9b"]');
  await page.waitForFunction(() => { const m = calls.find(k => k.id === tableDetailCallId); return m && m.tipo === 'incontro' && m.daAppuntamento === 'k9b'; });
  expect((await page.textContent('#main')).includes('note dell\'incontro di oggi'), 'il dettaglio dell\'incontro non mostra le note');
  await show_(page, 'appt', "tableDetailCallId=null; apptSubView='list'");
  await page.click('#main [data-appt-call-id="k9c"]');
  await page.waitForFunction(() => tableDetailCallId === 'k9c');
  await page.evaluate(() => { tableDetailCallId = null; });
});

await test('riepilogo mail: grafico in Dashboard e filtro Tipo in Tabella attività', async () => {
  await page.evaluate(d => window.__fake.put('calls', 'mx1', { tipo: 'mail', contactId: 'c3', data: d, ora: '10:00', oggetto: 'Mail di prova per il riepilogo', note: '' }), daysAgo(0));
  await page.waitForFunction(() => calls.some(k => k.id === 'mx1'));
  const dash = await show_(page, 'dashboard', "dashboardSubView='weekly'; dashboardDrilldown=null");
  expect(dash.includes('Mail inviate per settimana') && dash.includes('Incontri svolti per settimana'), 'grafici mancanti:\n' + dash.slice(0, 800));
  // colonna dell'ultima settimana del grafico delle mail -> elenco del periodo
  await page.$$eval('.bar-clickable[data-chart-type="mail"]', els => els[els.length - 1].dispatchEvent(new MouseEvent('click', { bubbles: true })));
  await page.waitForFunction(() => dashboardDrilldown && dashboardDrilldown.type === 'mail');
  expect((await page.textContent('#main')).includes('Mail inviate'), 'titolo del dettaglio');
  // giorno di oggi nella settimana -> elenco delle mail
  await page.evaluate(() => { const today = new Date().toDateString(); const el = [...document.querySelectorAll('.bar-clickable[data-drill]')].find(e => { try { const d = JSON.parse(e.dataset.drill); return d.kind === 'day' && d.day === today; } catch (x) { return false; } }); el.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  await page.waitForFunction(() => dashboardDrilldown.stack.length === 2);
  expect((await page.textContent('#main')).includes('Mail di prova per il riepilogo'), 'dettaglio delle mail della settimana');
  const tab = await show_(page, 'table', "dashboardDrilldown=null; tableFilters.tipo='mail'");
  const rows = await page.$$eval('#main tbody tr', trs => trs.map(tr => !!tr.querySelector('.act-tag.mail')));
  expect(tab.includes('Mail di prova per il riepilogo') && rows.length > 0 && rows.every(Boolean), 'tabella filtrata per Mail: ' + rows.join(','));
  expect(await page.inputValue('#tableTipoFilter') === 'mail', 'filtro Tipo non selezionato');
  await page.evaluate(() => { tableFilters.tipo = ''; });
});

await test('mail trascinata: file .eml letto (oggetto codificato, quoted-printable, multipart)', async () => {
  await show_(page, 'detail', "selectedId='c3'");
  await page.click('#actFormCard [data-act-type="mail"]');
  const eml = [
    'From: Alessandro <a@example.it>', 'To: Studio Bianchi <info@studiorossi.it>',
    'Subject: =?utf-8?Q?Proposta_Isokorb_=E2=80=93_balconi_Via_Po?=', 'Date: Mon, 12 Oct 2026 18:04:00 +0200',
    'MIME-Version: 1.0', 'Content-Type: multipart/alternative; boundary="XYZ"', '',
    '--XYZ', 'Content-Type: text/plain; charset="utf-8"', 'Content-Transfer-Encoding: quoted-printable', '',
    'Buongiorno, le invio la proposta per i balconi. Cos=C3=AC risolviamo il ponte termico.=', '', 'Cordiali saluti',
    '--XYZ', 'Content-Type: text/html; charset="utf-8"', '', '<p>html</p>', '--XYZ--', ''].join('\r\n');
  await page.evaluate(src => {
    const dt = new DataTransfer(); dt.items.add(new File([src], 'Proposta.eml', { type: 'message/rfc822' }));
    const z = document.querySelector('[data-mail-drop="call"]');
    z.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, eml);
  await page.waitForFunction(() => /Letto dalla mail/.test(document.getElementById('callMailParsed').textContent));
  const st = await page.evaluate(() => ({ subj: callMailSubj.value, date: callDate.value, ora: callMailPaste.dataset.ora, testo: callMailPaste.value }));
  expect(st.subj === 'Proposta Isokorb – balconi Via Po', 'oggetto: ' + st.subj);
  expect(st.date === '2026-10-12' && st.ora === '18:04', 'data/ora: ' + st.date + ' ' + st.ora);
  expect(st.testo.startsWith('Buongiorno, le invio la proposta per i balconi. Così risolviamo il ponte termico.') && st.testo.includes('Cordiali saluti') && !st.testo.includes('<p>'), 'testo: ' + st.testo);
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => calls.some(k => k.tipo === 'mail' && k.oggetto === 'Proposta Isokorb – balconi Via Po' && k.ora === '18:04'));
  // file .msg di Outlook: la libreria si carica e legge l'oggetto (file di prova fuori dal repository)
  if (fs.existsSync(path.join(fixtures, 'prova.msg'))) {
    await page.waitForSelector('#actFormCard [data-act-type="mail"]');
    await page.click('#actFormCard [data-act-type="mail"]');
    await page.evaluate(async () => { const b = await (await fetch('/__fixtures/prova.msg')).blob(); await takeMailFile('call', new File([b], 'prova.msg')); });
    const s = await page.evaluate(() => ({ subj: callMailSubj.value, msg: callMailParsed.textContent }));
    expect(s.subj.trim() === 'Offerta balconi Via Nizza', 'lettura del .msg: ' + JSON.stringify(s));
  }
});

await test('cantieri dal portale: "Mostra tutto" apre testo e contatti completi', async () => {
  await show_(page, 'portal', "portalTab='esamina'");
  await page.waitForSelector('.portal-card[data-pid="9000001"]');
  const vis = () => page.evaluate(() => {
    const card = document.querySelector('.portal-card[data-pid="9000001"]'), d = card.querySelector('.portal-desc');
    return { open: card.classList.contains('open'), clipped: d.scrollHeight > d.clientHeight + 2, text: card.innerText };
  });
  let s = await vis();
  expect(!s.open && s.clipped && !s.text.includes('altro@esempio.it'), 'la scheda chiusa dovrebbe essere ridotta');
  await page.click('.portal-card[data-pid="9000001"] .portal-less[data-portal-toggle]');
  s = await vis();
  expect(s.open && !s.clipped, 'descrizione ancora tagliata dopo "Mostra tutto"');
  expect(s.text.includes('FINE DESCRIZIONE') && s.text.includes('altro@esempio.it') && s.text.includes('011 2222222') && s.text.includes('www.esempio.it'), 'mancano dati nella scheda aperta');
  await page.click('.portal-card[data-pid="9000001"] .portal-more[data-portal-toggle]');
  expect(!(await vis()).open, '"Riduci" non chiude la scheda');
});

await test('Oggi: riquadri richiudibili; portale: barra in alto risalendo', async () => {
  await show_(page, 'agenda');
  const fu = () => page.evaluate(() => { const h = [...document.querySelectorAll('#main > .card h3')].find(x => x.textContent.startsWith('Follow-up da fare')); const c = h.closest('.card'); return { folded: c.classList.contains('folded'), hidden: [...c.children].slice(1).every(e => e.offsetHeight === 0) }; });
  await page.evaluate(() => [...document.querySelectorAll('#main > .card h3')].find(x => x.textContent.startsWith('Follow-up da fare')).click());
  let s = await fu();
  expect(s.folded && s.hidden, 'il riquadro Follow-up non si chiude toccando il titolo ');
  await show_(page, 'agenda');
  expect((await fu()).folded, 'il riquadro chiuso si riapre da solo dopo il ridisegno');
  await page.evaluate(() => [...document.querySelectorAll('#main > .card h3')].find(x => x.textContent.startsWith('Follow-up da fare')).click());
  expect(!(await fu()).folded, 'il riquadro non si riapre');
  await show_(page, 'portal', "portalTab='esamina'");
  const bar = () => page.evaluate(() => { const m = document.getElementById('main'), b = m.querySelector('.page-bar'); return { stuck: b.classList.contains('stuck'), off: Math.round(b.getBoundingClientRect().top - m.getBoundingClientRect().top) }; });
  await page.evaluate(() => { const d = document.createElement('div'); d.style.height = '4000px'; document.getElementById('main').appendChild(d); });
  const scroll = y => page.evaluate(y => { const m = document.getElementById('main'); m.scrollTop = y; m.dispatchEvent(new Event('scroll')); }, y);
  await scroll(2000); await page.waitForTimeout(50);
  expect(!(await bar()).stuck, 'scendendo la barra non dovrebbe comparire');
  await scroll(1700); await page.waitForTimeout(400);
  s = await bar();
  expect(s.stuck && Math.abs(s.off) <= 2, `risalendo la barra non torna in cima (${JSON.stringify(s)})`);
  await scroll(1900); await page.waitForTimeout(50);
  expect(!(await bar()).stuck, 'scendendo di nuovo la barra resta');
});

await test('chiamata registrata senza "Follow-up effettuato": il follow-up di oggi si chiude, anche quello futuro (chiamata in anticipo)', async () => {
  const fu = () => page.evaluate(() => (window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).followUp);
  await page.evaluate(d => db.collection('contacts').doc('c4').update({ followUp: d + 'T08:00' }), daysAgo(0));
  await page.waitForFunction(() => contacts.find(c => c.id === 'c4').followUp);
  await show_(page, 'detail', "selectedId='c4'");
  expect(await page.inputValue('#callFollowUpDate') === '', 'il follow-up di oggi non dovrebbe essere riproposto');
  await page.selectOption('#callEsito', 'Appuntamento fissato').catch(() => page.selectOption('#callEsito', 'Interessato'));
  await page.fill('#callNote', 'chiusura follow-up');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => window.__fake.docs('calls').some(k => k.note === 'chiusura follow-up'));
  await page.waitForFunction(() => !(window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).followUp).catch(() => {});
  expect(!(await fu()), 'il follow-up di oggi e\' rimasto: ' + await fu());
  await page.evaluate(d => db.collection('contacts').doc('c4').update({ followUp: d + 'T10:00' }), daysAgo(-3));
  await page.waitForFunction(() => contacts.find(c => c.id === 'c4').followUp);
  await show_(page, 'call', "selectedId='c4'; callStep='entry'");
  expect(await page.inputValue('#qcFollowUpDate') === '', 'il follow-up futuro non deve essere riproposto nel modulo');
});

await test('sistemazione 19/11: follow-up futuro risalvato da una chiamata registrata prima della correzione', async () => {
  const fu = id => page.evaluate(id => (window.__fake.docs('contacts').find(c => c.id === id) || {}).followUp, id);
  expect(await page.evaluate(() => { const t = FU_REPAIR_UNTIL - 60000, c = { id: 'zz', followUp: addDaysISO(todayISO(), 1) + 'T09:00', followUpSetAt: t + 1500 };
    calls.push({ contactId: 'zz', data: '2026-11-19', esito: 'Interessato', createdAt: t });
    const a = followUpCarriedOver(c); calls[calls.length - 1].esito = 'Nessuna risposta'; const b = followUpCarriedOver(c); calls.pop(); return a && !b; }), 'riconoscimento del follow-up risalvato sbagliato');
});

await test('controllo incrociato: follow-up di domani chiuso da una chiamata fatta oggi in anticipo', async () => {
  const fu = id => page.evaluate(id => (window.__fake.docs('contacts').find(c => c.id === id) || {}).followUp, id);
  await page.evaluate(d => db.collection('contacts').doc('c4').update({ followUp: d + 'T09:00', followUpSetAt: Date.now() - 86400000 }), daysAgo(-1));
  await page.evaluate(d => db.collection('calls').add({ contactId: 'c4', data: d, esito: 'Interessato', note: 'in anticipo', createdAt: Date.now() }), daysAgo(0));
  await page.waitForFunction(() => !(window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).followUp, null, { timeout: 3000 }).catch(() => {});
  expect(!(await fu('c4')), 'il follow-up di domani resta nonostante la chiamata di oggi: ' + await fu('c4'));
  // fissato adesso per tra 3 giorni dalla chiamata appena registrata: resta
  await page.evaluate(d => db.collection('calls').add({ contactId: 'c4', data: d, esito: 'Da richiamare', note: 'fissa futuro', createdAt: Date.now() - 2000 }), daysAgo(0));
  await page.evaluate(d => db.collection('contacts').doc('c4').update({ followUp: d + 'T10:00', followUpSetAt: Date.now() }), daysAgo(-3));
  await page.waitForTimeout(800);
  expect(await fu('c4') === daysAgo(-3) + 'T10:00', 'il follow-up futuro appena fissato non doveva chiudersi');
});

await test('torna indietro: Oggi -> cliente -> chiamata registrata -> di nuovo Oggi, stesso punto', async () => {
  await page.evaluate(d => db.collection('contacts').doc('c4').update({ followUp: d + 'T08:00' }), daysAgo(0));
  await page.waitForFunction(() => contacts.find(c => c.id === 'c4').followUp);
  await page.evaluate(() => document.getElementById('navAgenda').click());
  await settle(page);
  await page.evaluate(() => { const m = document.getElementById('main'); m.scrollTop = 300; });
  const y0 = await page.evaluate(() => document.getElementById('main').scrollTop);
  const n0 = await page.evaluate(() => { navStack.length = 0; return 0; });
  await page.evaluate(() => document.querySelector('#main [data-contact-id="c4"]').click());
  await settle(page);
  expect(await page.evaluate(() => view) === 'detail', 'non si apre la scheda del cliente');
  const lbl = await page.evaluate(() => { const b = [...document.querySelectorAll('[data-nav-back]')].find(x => x.offsetParent); return b ? b.title : ''; });
  expect(lbl === 'Torna a: Oggi', 'tasto indietro assente o sbagliato: ' + lbl);
  await page.fill('#callNote', 'giro indietro');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => window.__fake.docs('calls').some(k => k.note === 'giro indietro'));
  await settle(page);
  await page.evaluate(() => [...document.querySelectorAll('[data-nav-back]')].find(x => x.offsetParent).click());
  await settle(page);
  const st = await page.evaluate(() => ({ view, y: document.getElementById('main').scrollTop, tab: document.getElementById('navAgenda').classList.contains('active'), fu: !!document.querySelector('#main [data-contact-id="c4"][style*="cursor"]') }));
  expect(st.view === 'agenda' && st.tab, 'non torna a Oggi: ' + JSON.stringify(st));
  expect(Math.abs(st.y - y0) < 5, `scorrimento non ripristinato (${st.y} invece di ${y0})`);
  expect(!st.fu, 'il follow-up del cliente chiamato e\' ancora in Oggi');
  expect(await page.evaluate(() => navStack.length) === n0, 'la cronologia non torna come prima ');
});

await test('controllo incrociato: follow-up di oggi chiuso da una chiamata gia\' registrata, non da quella che lo ha fissato', async () => {
  const fu = id => page.evaluate(id => (window.__fake.docs('contacts').find(c => c.id === id) || {}).followUp, id);
  // c4: follow-up fissato ieri per oggi alle 18; oggi telefonata con appuntamento registrata senza "Follow-up effettuato"
  await page.evaluate(d => db.collection('contacts').doc('c4').update({ followUp: d + 'T18:00', followUpSetAt: Date.now() - 86400000 }), daysAgo(0));
  await page.evaluate(d => db.collection('calls').add({ contactId: 'c4', data: d, esito: 'Appuntamento fissato', appuntamento: d + 'T19:00', note: 'incrocio', createdAt: Date.now() }), daysAgo(0));
  await page.waitForFunction(() => !(window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).followUp, null, { timeout: 3000 }).catch(() => {});
  expect(!(await fu('c4')), 'il follow-up di oggi resta nonostante la telefonata: ' + await fu('c4'));
  // c5: la chiamata di stamattina ha fissato "richiamare alle 16": resta
  const id = await page.evaluate(() => contacts.find(c => c.id !== 'c4' && !c.spento).id);
  await page.evaluate(([id, d]) => db.collection('calls').add({ contactId: id, data: d, esito: 'Da richiamare', note: 'fissa fu', createdAt: Date.now() - 2000 }), [id, daysAgo(0)]);
  await page.evaluate(([id, d]) => db.collection('contacts').doc(id).update({ followUp: d + 'T16:00', followUpSetAt: Date.now() }), [id, daysAgo(0)]);
  await page.waitForTimeout(800);
  expect(await fu(id) === daysAgo(0) + 'T16:00', 'il follow-up appena fissato non doveva chiudersi');
});

await test('report del periodo: attività, note modificabili, obiettivo, PDF salvato e condivisibile', async () => {
  const d0 = daysAgo(0);
  await page.evaluate(d => Promise.all([
    db.collection('calls').add({ contactId: 'c4', data: d, esito: 'Appuntamento fissato', appuntamento: d + 'T18:00', note: 'Nota del report: vuole il preventivo', createdAt: Date.now() }),
    db.collection('calls').add({ contactId: 'c4', data: d, esito: 'Interessato', note: 'Nota da togliere', createdAt: Date.now() }),
  ]), d0);
  await page.waitForFunction(() => calls.some(k => k.note === 'Nota da togliere'));
  await page.evaluate(() => { try { localStorage.removeItem('reportBozza'); } catch (e) {} rep = null; });
  let txt = await show_(page, 'dashboard', "dashboardDrilldown=null; dashboardSubView='report'");
  expect(/Report dal/.test(txt) && /Telefonate/.test(txt) && /Appuntamenti fissati/.test(txt) && /Sui 12 mesi/.test(txt) && /Cicli aperti/.test(txt), 'sezioni del report mancanti');
  // commesse riconoscibili: indirizzo, figure con il ruolo, fase
  const info = await page.evaluate(() => { const p = projects.find(x => (x.partecipanti || []).length && x.citta); return p ? [repProjInfo(p), p.citta] : null; });
  expect(info && info[0].includes(info[1]) && /\(.+\)/.test(info[0]), 'riga della commessa nel report: ' + JSON.stringify(info));
  expect(await page.$$eval('.rep-info', els => els.length) > 0, 'nessuna riga di dettaglio delle commesse nel report');
  const tot = await page.evaluate(() => { const d = repData(); const t = repClosingTot(d.closing); return { t, sum: d.closing.reduce((s, p) => s + (Number(p.importoOfferta) || 0), 0) }; });
  expect(tot.t.n > 0 && Math.abs(tot.t.off - tot.sum) < 0.01 && tot.t.months.reduce((s, m) => s + m.n, 0) === tot.t.n, 'totale delle commesse in chiusura: ' + JSON.stringify(tot));
  const id = await page.evaluate(() => calls.find(k => k.note === 'Nota da togliere').id);
  expect(await page.inputValue(`[data-rep-note="${id}"]`) === 'Nota da togliere', 'le note del periodo non compaiono');
  await page.click(`[data-rep-inc="${id}"]`);
  const keep = await page.evaluate(() => calls.find(k => k.note === 'Nota del report: vuole il preventivo').id);
  await page.fill(`[data-rep-note="${keep}"]`, 'Nota corretta a mano');
  await page.fill('#repCommento', 'Commento della settimana');
  // dopo un ridisegno le modifiche restano
  await page.evaluate(() => renderMain());
  expect(await page.inputValue(`[data-rep-note="${keep}"]`) === 'Nota corretta a mano' && await page.inputValue('#repCommento') === 'Commento della settimana', 'modifiche perse al ridisegno');
  const pdfHtml = await page.evaluate(() => reportPdfHtml());
  expect(pdfHtml.includes('Nota corretta a mano') && !pdfHtml.includes('Nota da togliere') && pdfHtml.includes('Commento della settimana'), 'il PDF non rispecchia le scelte');
  // PDF: libreria vera se raggiungibile, altrimenti una finta
  const real = await page.evaluate(() => Promise.race([loadHtml2Pdf().then(() => true, () => false), new Promise(r => setTimeout(() => r(false), 15000))]));
  if (!real) await page.evaluate(() => { window.html2pdf = () => ({ set() { return this; }, from() { return this; }, outputPdf: async () => new Blob(['%PDF-1.4 finto'], { type: 'application/pdf' }) }); });
  await page.click('#repSaveBtn');
  await page.waitForFunction(() => window.__fake.docs('report').length === 1, null, { timeout: 30000 });
  const r = await page.evaluate(() => window.__fake.docs('report')[0]);
  expect(/^users\/.+\/report\/r.+\.pdf$/.test(r.path) && r.size > 0 && /^Report dal/.test(r.titolo), 'report salvato male: ' + JSON.stringify(r));
  if (real) expect(r.size > 5000, 'PDF troppo piccolo: ' + r.size);
  await page.waitForSelector('[data-rep-share-new]');
  console.log('       PDF ' + (real ? 'vero' : 'finto') + ', ' + r.size + ' byte');
  if (shotsDir) {
    const b64 = await page.evaluate(async () => { const buf = new Uint8Array(await rep.saved.blob.arrayBuffer()); let s = ''; buf.forEach(x => s += String.fromCharCode(x)); return btoa(s); });
    fs.writeFileSync(path.join(shotsDir, 'report.pdf'), Buffer.from(b64, 'base64'));
    await page.evaluate(() => { for (let el = document.getElementById('main'); el; el = el.parentElement) { el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.overflow = 'visible'; } });
    await page.screenshot({ path: path.join(shotsDir, 'report.png'), fullPage: true });
    await page.evaluate(() => { for (let el = document.getElementById('main'); el; el = el.parentElement) el.removeAttribute('style'); });
  }
  txt = await page.evaluate(() => document.getElementById('main').innerText);
  expect(/Report salvati \(1\)/.test(txt), 'il report non compare tra i salvati');
  await page.click('[data-rep-del]');
  await page.click('[data-rep-del-yes]');
  await page.waitForFunction(() => window.__fake.docs('report').length === 0);
});

await test('fatturazione provvigioni: compenso, margine, sposta mese, emessa, Excel, importazione', async () => {
  const ym = await page.evaluate(() => todayISO().slice(0, 7)), prev = await page.evaluate(m => ymAdd(m, -1), ym);
  await page.evaluate(() => {
    const t = todayISO(), p1 = projects.find(p => p.id === 'p1'), p2 = projects.find(p => p.id === 'p2');
    return Promise.all([
      db.collection('projects').doc('p1').update({ ordini: [...(p1.ordini || []), { id: 'of1', data: t, numero: '9001', importo: 3642.06, consegnatoIl: t }, { id: 'of2', data: t, numero: '9002', importo: 13628.47, consegnatoIl: t }] }),
      db.collection('projects').doc('p2').update({ ordini: [...(p2.ordini || []), { id: 'of3', data: t, numero: '9003', importo: 2335.16, consegnatoIl: t, righe: [{ codice: '1', descrizione: 'BOLE O/U 12-330-2/450', qta: 10, um: 'PZ', prezzo: 233.516, totale: 2335.16 }] }] }),
    ]);
  });
  await page.waitForFunction(() => (projects.find(p => p.id === 'p2').ordini || []).some(o => o.id === 'of3'));
  let txt = await show_(page, 'fatt', "fattMese=null; fattMsg=''");
  expect(/Fattura di/.test(txt) && /4800001[\s\S]*17\.270,53[\s\S]*4\.317,63/.test(txt), 'righe della commessa (ordini sommati, 25%):\n' + txt.slice(0, 1200));
  expect(/Bole, Tronsole o altri prodotti/.test(txt), 'manca l\'avviso sul margine da verificare');
  // margine 18% sulla commessa con Bole
  await page.fill('[data-fatt-db="p2"]', '18');
  await page.press('[data-fatt-db="p2"]', 'Tab');
  await page.waitForFunction(m => ((window.__fake.docs('fatture').find(d => d.id === m) || {}).db || {}).p2 === 0.18, ym);
  // si aspetta che l'app abbia ricevuto l'aggiornamento (prima si ridisegnava a volte con i dati vecchi)
  await page.waitForFunction(m => ((fatture.get(m) || {}).db || {}).p2 === 0.18, ym, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); renderMain(); });
  txt = await page.evaluate(() => document.getElementById('main').innerText);
  expect(/420,33/.test(txt) && /Totale fattura\s*8\.237,96/.test(txt), 'compenso con margine 18% o totale (4317,63 + 420,33 + 1000 + 2500):\n' + txt.slice(0, 1500) + '\nfatture nell\'app: ' + await page.evaluate(() => [...fatture.keys()].join(',')));
  if (shotsDir) {
    await page.screenshot({ path: path.join(shotsDir, 'fatturazione-pc.png'), fullPage: true });
    const vs = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
    await page.evaluate(() => { for (let el = document.getElementById('main'); el; el = el.parentElement) { el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.overflow = 'visible'; } });
    await page.screenshot({ path: path.join(shotsDir, 'fatturazione-telefono.png'), fullPage: true });
    await page.evaluate(() => { for (let el = document.getElementById('main'); el; el = el.parentElement) el.removeAttribute('style'); });
    await page.setViewportSize(vs);
  }
  // sposta un ordine al mese precedente
  await page.click('[data-fatt-toggle="p1"]');
  await page.selectOption('[data-fatt-move="p1|of2"]', prev);
  await page.waitForFunction(m => projects.find(p => p.id === 'p1').ordini.find(o => o.id === 'of2').meseFattura === m, prev);
  await page.evaluate(() => renderMain());
  txt = await page.evaluate(() => document.getElementById('main').innerText);
  expect(/4800001[\s\S]*3\.642,06/.test(txt) && !/17\.270,53/.test(txt), 'ordine spostato ancora nel mese');
  await page.evaluate(() => db.collection('projects').doc('p1').update({ ordini: projects.find(p => p.id === 'p1').ordini.map(o => { if (o.id !== 'of2') return o; const { meseFattura, ...r } = o; return r; }) }));
  await page.waitForFunction(() => !projects.find(p => p.id === 'p1').ordini.find(o => o.id === 'of2').meseFattura);
  // indirizzo, "Non fatturare" su tutta la commessa, poi di nuovo dentro con "Aggiungi una commessa"
  await page.evaluate(() => renderMain());
  expect(/Via Po 10, Torino/.test(await page.evaluate(() => document.getElementById('main').innerText)), 'manca l\'indirizzo del cantiere');
  await page.selectOption('[data-fatt-rowmove="p2"]', 'no');
  await page.waitForFunction(() => projects.find(p => p.id === 'p2').ordini.find(o => o.id === 'of3').meseFattura === 'no');
  await page.evaluate(() => renderMain());
  expect(!(await page.$('[data-fatt-db="p2"]')), 'la commessa tolta è ancora nel mese');
  const lab = await page.evaluate(() => { const p = projects.find(x => x.id === 'p2'); return [p.codice, p.nome, fattAddr(p)].filter(Boolean).join(' · '); });
  await page.fill('#fattAddQ', lab); await page.press('#fattAddQ', 'Tab');
  await page.waitForSelector('[data-fatt-addorder="p2|of3"]');
  expect(/non fatturato/.test(await page.textContent('.fatt-addbox')), 'stato dell\'ordine tolto');
  await page.click('[data-fatt-addorder="p2|of3"]');
  await page.waitForFunction(() => !projects.find(p => p.id === 'p2').ordini.find(o => o.id === 'of3').meseFattura);
  // riga a mano per una commessa senza ordini del mese, poi tolta
  const lab3 = await page.evaluate(() => { const p = projects.find(x => x.id === 'p3'); return [p.codice, p.nome, fattAddr(p)].filter(Boolean).join(' · '); });
  await page.evaluate(() => { fattAddPid = null; renderMain(); });
  await page.fill('#fattAddQ', lab3); await page.press('#fattAddQ', 'Tab');
  await page.waitForSelector('#fattXImp');
  await page.fill('#fattXImp', '1.000,00'); await page.click('#fattXAdd');
  await page.waitForFunction(m => ((window.__fake.docs('fatture').find(d => d.id === m) || {}).extra || []).length === 1, ym);
  await page.evaluate(() => renderMain());
  txt = await page.evaluate(() => document.getElementById('main').innerText);
  expect(/4800003[\s\S]*1\.000,00[\s\S]*250,00/.test(txt) && /Totale fattura\s*8\.487,96/.test(txt), 'riga a mano:\n' + txt.slice(0, 1600));
  await page.click('[data-fatt-xdel]');
  await page.waitForFunction(m => !((window.__fake.docs('fatture').find(d => d.id === m) || {}).extra || []).length, ym);
  await page.evaluate(() => renderMain());
  // emessa: fotografia delle righe
  await page.evaluate(() => renderMain());
  await page.click('#fattEmitBtn');
  await page.waitForFunction(m => (window.__fake.docs('fatture').find(d => d.id === m) || {}).stato === 'emessa', ym);
  const doc = await page.evaluate(m => window.__fake.docs('fatture').find(d => d.id === m), ym);
  expect(doc.righe.length === 2 && doc.totale === 8237.96 && doc.voci.length === 2, 'fattura emessa: ' + JSON.stringify(doc).slice(0, 400));
  // Excel: un foglio per mese con le formule
  await page.evaluate(() => renderMain());
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#fattXlsBtn')]);
  const b64 = fs.readFileSync(await dl.path()).toString('base64');
  const xl = await page.evaluate(([b, m]) => { const wb = XLSX.read(b, { type: 'base64', cellFormula: true }), ws = wb.Sheets[m.replace('-', '_')]; return { names: wb.SheetNames, f1: ws.F1.v, a2: ws.A2.v, d3: ws.D3 && ws.D3.v, e2f: ws.E2.f, tot: Object.keys(ws).filter(k => ws[k] && ws[k].v === 'invoice total').map(k => ws['E' + k.slice(1)]) }; }, [b64, ym]);
  expect(xl.names.includes(ym.replace('-', '_')) && xl.f1 === 0.25 && xl.e2f === 'IF(A2="","",IF(D2>=0.25,C2*$F$1,C2*D2))' && xl.tot[0] && xl.tot[0].v === 8237.96 && /^SUM\(E2:E\d+\)$/.test(xl.tot[0].f), 'Excel: ' + JSON.stringify(xl));
  // importazione di un mese passato dal file dell'utente
  const r = await page.evaluate(async () => {
    const aoa = [['N° project', 'Project name', 'sales amount', 'DB > 25 ?', 'fee', 0.25], [4830685, 'Cabinovia - Scopello', 2335.16, 0.18, 420.3288], ['', '', '', '', ''], [], [], [], [], ['spese tecniche assistenze in cantiere', '', '', '', 'detail'], ['', '', '', '', 1000, 'car from 01-04 to 30-04'], ['', '', '', '', 2500, 'monthly fee from 01-04 to 30-04'], ['', '', '', 'invoice total', 3920.3288]];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), '2025_04');
    const file = new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'INVOICE.xlsx');
    return fattImportXlsx(file);
  });
  const imp = await page.evaluate(() => window.__fake.docs('fatture').find(d => d.id === '2025-04'));
  expect(r.done.length === 1 && imp && imp.stato === 'emessa' && imp.importato && imp.righe[0].db === 0.18 && imp.righe[0].fee === 420.33 && imp.totale === 3920.33 && imp.voci.length === 2, 'importazione: ' + JSON.stringify({ r, imp }).slice(0, 500));
  // fornitura fatturata il mese prima (uscita a fine mese, consegnata in questo): l'importazione la abbina
  await page.evaluate(() => { const t = todayISO(), p3 = projects.find(p => p.id === 'p3'); return db.collection('projects').doc('p3').update({ ordini: [...(p3.ordini || []), { id: 'of4', data: t, numero: '9004', importo: 529.56, consegnatoIl: t }] }); });
  await page.waitForFunction(() => projects.find(p => p.id === 'p3').ordini.some(o => o.id === 'of4'));
  const rec = await page.evaluate(async m => {
    const aoa = [['N° project', 'Project name', 'sales amount', 'DB > 25 ?', 'fee', 0.25], [4800003, 'Villa Gamma', 529.56, 'SI', 132.39], [], [], [], [], [], ['spese tecniche assistenze in cantiere', '', '', '', 'detail'], ['', '', '', '', 1000, 'car'], ['', '', '', '', 2500, 'monthly fee'], ['', '', '', 'invoice total', 3632.39]];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), m.replace('-', '_'));
    await fattImportXlsx(new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'INVOICE.xlsx'));
    await new Promise(r => setTimeout(r, 300));
    const moved = await fattReconcile();
    return { moved, mese: projects.find(p => p.id === 'p3').ordini.find(o => o.id === 'of4').meseFattura, refs: (window.__fake.docs('fatture').find(d => d.id === m).righe[0].ordini || []).map(o => o.oid) };
  }, prev);
  expect(rec.moved === 1 && rec.mese === prev && rec.refs.join() === 'of4', 'abbinamento del mese importato: ' + JSON.stringify(rec));
  // forniture dimenticate e riepilogo dell'anno
  await page.evaluate(m => { const p1 = projects.find(p => p.id === 'p1'); return db.collection('projects').doc('p1').update({ ordini: [...p1.ordini, { id: 'of5', data: m + '-10', numero: '9005', importo: 1000, consegnatoIl: m + '-12' }, { id: 'of6', data: m + '-01', numero: '9006', importo: 500, consegna: addDaysISO(todayISO(), -20) }] }); }, prev);
  await page.waitForFunction(() => projects.find(p => p.id === 'p1').ordini.some(o => o.id === 'of6'));
  // Fatturazione e' una voce di menu sua (sotto Commesse), non piu' una scheda di Consegne
  await page.evaluate(() => { view = 'agenda'; renderMain(); });
  await page.evaluate(() => document.getElementById('navFatt').click());   // sul telefono il menu sta nel cassetto
  expect(await page.evaluate(() => view === 'fatt' && document.getElementById('navFatt').classList.contains('active')), 'la voce Fatturazione non apre la pagina');
  expect(!(await show_(page, 'deliveries')).includes('Fatturazione') && !(await page.$('#delTabFatt')), 'Consegne ha ancora la scheda Fatturazione');
  txt = await show_(page, 'fatt', "fattMese=null; fattYear=null");
  // in cima il fatturato dell'anno con il grafico mese per mese, poi la fattura del mese
  expect(txt.indexOf("Fatturato dell'anno") >= 0 && txt.indexOf("Fatturato dell'anno") < txt.indexOf('Fattura di'), 'il fatturato dell\'anno non e\' in cima:\n' + txt.slice(0, 600));
  expect(await page.evaluate(() => { const c = document.querySelector('#main .fatt-chart'), h = document.querySelector('#main .fatt-head'); return !!(c && h && (c.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING)); }), 'il grafico mese per mese non e\' prima della fattura del mese');
  expect(/Forniture non fatturate \(2\)[\s\S]*9005[\s\S]*fuori dalla fattura emessa[\s\S]*9006[\s\S]*mai segnata come arrivata/.test(txt) || /Forniture non fatturate \(2\)[\s\S]*9006[\s\S]*9005/.test(txt), 'forniture non fatturate:\n' + txt.slice(txt.indexOf('Forniture non'), txt.indexOf('Forniture non') + 700));
  expect(/Fatturato dell'anno[\s\S]*Totale \d{4}[\s\S]*Provvigioni[\s\S]*Commesse fatturate/.test(txt), 'riepilogo dell\'anno mancante');
  expect(/In arrivo nel \d{4}[\s\S]*da ordini confermati/.test(txt) && /Obiettivo \d{4}: provvigioni che coprono auto e compenso fisso \(42\.000,00\s€\)/.test(txt) && /dal forecast 12\.500,00/.test(txt), 'provvigioni in arrivo / obiettivo:\n' + txt.slice(txt.indexOf("Fatturato dell'anno"), txt.indexOf("Fatturato dell'anno") + 900));
  const inc = await page.evaluate(() => { const m = fattIncoming(); let a = 0, f = 0; m.forEach(v => { a += v.arrivo; f += v.fc; }); return { a: Math.round(a * 100) / 100, f }; });
  expect(inc.a > 0 && inc.f === 12500, 'calcolo provvigioni in arrivo: ' + JSON.stringify(inc));
  await page.click('[data-fatt-move-here="p1|of5"]');
  await page.waitForFunction(m => projects.find(p => p.id === 'p1').ordini.find(o => o.id === 'of5').meseFattura === m, ym);
  if (shotsDir) {
    await page.evaluate(() => { renderMain(); document.querySelectorAll('#main details').forEach(d => d.open = true); for (let el = document.getElementById('main'); el; el = el.parentElement) { el.style.height = 'auto'; el.style.maxHeight = 'none'; el.style.overflow = 'visible'; } });
    await page.screenshot({ path: path.join(shotsDir, 'fatturazione-riepilogo.png'), fullPage: true });
    await page.evaluate(() => { for (let el = document.getElementById('main'); el; el = el.parentElement) el.removeAttribute('style'); });
  }
});

await test('piano di fornitura: provvigioni spalmate dal mese della prima fornitura', async () => {
  const d = daysAgo(3);
  await page.evaluate(d => { const cur = todayISO().slice(0, 7);
    window.__fake.put('projects', 'pf1', { codice: '4990011', nome: 'Piano confermato', importoOfferta: 60000, importoDeliberato: 60000, partecipanti: [], fasi: { richiesta: d, confermaOrdine: d }, createdAt: 9, updatedAt: 9,
      ordini: [{ id: 'opf', data: d, numero: '88', importo: 20000, consegna: ymAdd(cur, 1) + '-13' }] });
    window.__fake.put('projects', 'pf2', { codice: '4990012', nome: 'Piano offerta', importoOfferta: 100000, probabilita: 80, chiusuraPrevista: ymAdd(cur, 1), partecipanti: [], fasi: { richiesta: d }, createdAt: 9, updatedAt: 9 }); }, d);
  await page.waitForFunction(() => projects.some(p => p.id === 'pf1') && projects.some(p => p.id === 'pf2'));
  // quote dei mesi 0..14 da oggi per una commessa, in migliaia di merce (ordini registrati a parte)
  const quote = id => page.evaluate(id => { const p = projects.find(p => p.id === id), cur = todayISO().slice(0, 7), m = monthShares(p); return [...Array(15)].map((_, i) => Math.round((m.get(ymAdd(cur, i)) || 0) * planAmount(p) / 10) / 100).join(); }, id);
  const mese = n => page.evaluate(n => ymAdd(todayISO().slice(0, 7), n), n);
  const tot = () => page.evaluate(() => { let t = 0; fattIncoming().forEach(v => { t += v.arrivo + v.fc; }); return Math.round(t); });
  const zeri = n => Array(n).fill(0), prima = await tot();
  expect(await quote('pf2') === [0, 80, ...zeri(13)].join(), 'senza piano: tutto nel mese di chiusura: ' + await quote('pf2'));
  let txt = await show_(page, 'fatt', "fattYear=null; planAltre=false");
  expect(/Quando arrivano le forniture[\s\S]*Ordine confermato[\s\S]*Piano confermato[\s\S]*Probabilità dal 50% in su[\s\S]*Piano offerta/.test(txt), 'riquadro delle forniture:\n' + txt.slice(txt.indexOf('Quando arrivano'), txt.indexOf('Quando arrivano') + 900));
  const sel = (id, k) => `#main [data-plan-project="${id}"] [data-plan="${k}"]`;
  // confermata: 60.000 su 6 mesi = 10.000 al mese; il primo mese ha gia' 20.000 di ordine, il resto si livella sugli altri cinque
  await page.selectOption(sel('pf1', 'dal'), await mese(1)); await page.selectOption(sel('pf1', 'mesi'), '6');
  await page.waitForFunction(() => { const f = window.__fake.docs('projects').find(p => p.id === 'pf1').fornitura; return f && f.mesi === 6 && f.dal === ymAdd(todayISO().slice(0, 7), 1); });
  expect(await quote('pf1') === [0, 0, 8, 8, 8, 8, 8, ...zeri(8)].join(), 'confermata su 6 mesi: ' + await quote('pf1'));
  // offerta: scelta solo la durata, si parte dalla chiusura prevista; poi la prima fornitura si sposta avanti
  await page.selectOption(sel('pf2', 'mesi'), '4');
  expect(await quote('pf2') === [0, 20, 20, 20, 20, ...zeri(10)].join(), 'offerta su 4 mesi: ' + await quote('pf2'));
  await page.selectOption(sel('pf2', 'dal'), await mese(5));
  expect(await quote('pf2') === [...zeri(5), 20, 20, 20, 20, ...zeri(6)].join(), 'offerta dal quinto mese: ' + await quote('pf2'));
  expect(await page.evaluate(() => { const h = yearShares(projects.find(p => p.id === 'pf2')); return Math.abs(Object.values(h).reduce((a, b) => a + b, 0) - 1) < 1e-9; }), 'le quote per anno non fanno 100%');
  expect(Math.abs(await tot() - prima) <= 1, 'il totale delle provvigioni in arrivo e\' cambiato');
  // chiusura spostata oltre la prima fornitura: slitta tutto; piano passato: quel che resta sul mese in corso
  const con = (id, x) => page.evaluate(([id, x]) => { const cur = todayISO().slice(0, 7), p = { ...projects.find(p => p.id === id) }; if (x.chiude != null) p.chiusuraPrevista = ymAdd(cur, x.chiude); if (x.dal != null) p.fornitura = { dal: ymAdd(cur, x.dal), mesi: x.mesi }; if (x.conf) p.fasi = { ...p.fasi, confermaOrdine: x.conf }; return planMonths(p).map(m => [...Array(40)].findIndex((_, i) => ymAdd(cur, i) === m)).join(); }, [id, x]);
  expect(await con('pf2', { chiude: 7 }) === '7,8,9,10', 'offerta che slitta: ' + await con('pf2', { chiude: 7 }));
  expect(await con('pf1', { dal: -3, mesi: 6, conf: '2020-01-10' }) === '0,1,2' && await con('pf1', { dal: -8, mesi: 3, conf: '2020-01-10' }) === '0', 'mesi passati di una confermata');
  // stessi campi nel Forecast e nella scheda del progetto; tolto il piano si torna a prima
  await show_(page, 'forecast'); expect(await page.$(sel('pf1', 'dal')) && await page.$(sel('pf2', 'dal')) && await page.$('#main [data-plan-years="pf2"]'), 'campi nel Forecast');
  await show_(page, 'projectDetail', "selectedProjectId='pf2'"); await page.selectOption(sel('pf2', 'dal'), '');
  await page.waitForFunction(() => window.__fake.docs('projects').find(p => p.id === 'pf2').fornitura === null);
  expect(await quote('pf2') === [0, 80, ...zeri(13)].join(), 'piano tolto: ' + await quote('pf2'));
  await page.evaluate(() => Promise.all(['pf1', 'pf2'].map(id => db.collection('projects').doc(id).delete())));
  await page.waitForFunction(() => !projects.some(p => /^pf[12]$/.test(p.id)));
});

await test('revisione del forecast in Oggi: commesse da aggiornare, correzioni, revisione fatta', async () => {
  await page.evaluate(() => saveSettings({ revisioneForecast: '' }));
  const items = await page.evaluate(() => forecastReviewItems().map(x => ({ id: x.p.id, why: x.why.join(' | ') })));
  await page.evaluate(() => window.__fake.put('projects', 'prev', { codice: '4800099', nome: 'Commessa ferma', importoOfferta: 5000, probabilita: 40, chiusuraPrevista: '2020-01', partecipanti: [], fasi: { richiesta: '2020-01-01' }, createdAt: 9, updatedAt: 9 }));
  await page.waitForFunction(() => projects.some(p => p.id === 'prev'));
  const it = await page.evaluate(() => forecastReviewItems().find(x => x.p.id === 'prev'));
  expect(it && /chiusura prevista superata/.test(it.why.join()) && /nessun aggiornamento da \d+ giorni/.test(it.why.join()), 'commessa ferma non segnalata: ' + JSON.stringify(it && it.why));
  const html = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return forecastReviewHtml(d); });
  expect(/Revisione del forecast/.test(html), 'riquadro del lunedì mancante');
  expect(await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + 6); return forecastReviewHtml(d); }) === '', 'la domenica il riquadro non deve comparire');
  const weekday = await page.evaluate(() => { const g = new Date().getDay(); return g > 0 && g < 6; });
  if (weekday) {
    await show_(page, 'agenda');
    await page.waitForSelector('#fcReview [data-rev-close="prev"]');
    await page.fill('#fcReview [data-rev-prob="prev"]', '70'); await page.press('#fcReview [data-rev-prob="prev"]', 'Tab');
    await page.waitForFunction(() => window.__fake.docs('projects').find(p => p.id === 'prev').probabilita === 70);
    await page.evaluate(() => { document.activeElement && document.activeElement.blur(); renderMain(); });
    await page.click('#revDoneBtn');
    await page.waitForFunction(() => appSettings.revisioneForecast === todayISO());
    await page.evaluate(() => renderMain());
    expect(!(await page.$('#fcReview')), 'dopo "Revisione fatta" il riquadro deve sparire fino al lunedì dopo');
  }
});

await test('follow-up: dalla scheda del contatto e dalla pagina Follow-up, non dal modulo del contatto', async () => {
  const c3fu = () => page.evaluate(() => (window.__fake.docs('contacts').find(c => c.id === 'c3') || {}).followUp);
  await page.evaluate(() => db.collection('contacts').doc('c3').update({ followUp: '' }));
  await page.waitForFunction(() => !contacts.find(c => c.id === 'c3').followUp);
  // scheda del contatto
  await show_(page, 'detail', "selectedId='c3'; fuEdit=null");
  await page.click('#fuOpenBtn');
  await page.click('[data-fu-plus="7"]');
  await page.click('#fuSaveBtn');
  await page.waitForFunction(d => (window.__fake.docs('contacts').find(c => c.id === 'c3') || {}).followUp === d + 'T09:00', daysAgo(-7));
  expect(/Modifica follow-up/.test(await page.evaluate(() => document.getElementById('main').innerText)), 'il pulsante deve diventare "Modifica follow-up"');
  // il modulo "Modifica contatto" non ha piu' il follow-up e salvando lo conserva
  await show_(page, 'new', "window.__editing = { ...contacts.find(c => c.id === 'c3') }");
  expect(!(await page.$('#fFollowUpDate')), 'il modulo del contatto non deve avere il follow-up');
  // pagina Follow-up: aggiungi con scelta del contatto, poi togli
  await show_(page, 'followup', 'fuEdit=null');
  await page.click('#fuAddBtn');
  await page.fill('#fuWho', 'Verdi Paolo');
  await page.fill('#fuDate', daysAgo(-3));
  await page.selectOption('#fuTime', '15:00');
  await page.click('#fuSaveBtn');
  await page.waitForFunction(d => (window.__fake.docs('contacts').find(c => c.id === 'c4') || {}).followUp === d + 'T15:00', daysAgo(-3));
  await page.evaluate(() => renderMain());
  // "Sposta" nella riga: "Tra una settimana" salva subito da oggi
  await page.click('[data-fu-edit="c3"]');
  expect(!!(await page.$('.fu-move [data-fu-move="7"]')), 'scelte di Sposta non nella riga');
  await page.click('[data-fu-move="7"]');
  await page.waitForFunction(d => ((window.__fake.docs('contacts').find(c => c.id === 'c3') || {}).followUp || '').startsWith(d + 'T'), daysAgo(-7));
  await page.evaluate(() => renderMain());
  await page.click('[data-fu-edit="c3"]');
  await page.click('[data-fu-move-other]');
  await page.click('.fu-move #fuClearBtn');
  await page.waitForFunction(() => !(window.__fake.docs('contacts').find(c => c.id === 'c3') || {}).followUp);
  expect(!(await c3fu()), 'follow-up non tolto');
});

await test('regali di Natale: lista da commesse e incontri, consegnato, nota, togli e aggiungi, Excel', async () => {
  const y = await page.evaluate(() => todayISO().slice(0, 4));
  let txt = await show_(page, 'regali', 'giftYear=null');
  expect(/Regali di Natale/.test(txt) && /Studio Rossi\s*2 persone/.test(txt) && /Bianchi Laura[\s\S]*collaborazione in corso/i.test(txt) && /Rossi Mario[\s\S]*preventivo aperto/i.test(txt) && /Con cesta di alimenti[\s\S]*Bianchi Laura/.test(txt) && /da comprare \d+ ceste di alimenti e \d+ bottiglie/.test(txt), 'lista proposta:\n' + txt.slice(0, 1500));
  // tipo di regalo: proposto, poi cambiato a mano
  expect(JSON.stringify(await page.evaluate(() => giftList().inList.find(x => x.c.id === 'c3').qta)) === '{"cesta":1,"vino":0}', 'fornitura = una cesta');
  await page.click('[data-gift-q="c3|vino|1"]');
  await page.waitForFunction(y => JSON.stringify(((window.__fake.docs('regali').find(d => d.id === y) || {}).qta || {}).c3) === '{"cesta":1,"vino":1}', y);
  await page.evaluate(() => renderMain());
  await page.click('[data-gift-q="c3|vino|1"]');
  await page.waitForFunction(y => (((window.__fake.docs('regali').find(d => d.id === y) || {}).qta || {}).c3 || {}).vino === 2, y);
  await page.evaluate(() => renderMain());
  await page.click('[data-gift-q="c3|cesta|-1"]');
  await page.waitForFunction(y => (((window.__fake.docs('regali').find(d => d.id === y) || {}).qta || {}).c3 || {}).cesta === 0, y);
  await page.evaluate(() => renderMain());
  expect(/Solo bottiglie[\s\S]*Bianchi Laura/.test(await page.evaluate(() => document.querySelector('.gift-vino').innerText)), 'Bianchi Laura (0 ceste, 2 bottiglie) non è tra le sole bottiglie');
  await page.check('[data-gift-done="c3"]');
  await page.waitForFunction(y => ((window.__fake.docs('regali').find(d => d.id === y) || {}).consegnati || {}).c3 === todayISO(), y);
  await page.evaluate(() => renderMain());
  await page.fill('[data-gift-note="c3"]', 'panettone'); await page.press('[data-gift-note="c3"]', 'Tab');
  await page.waitForFunction(y => ((window.__fake.docs('regali').find(d => d.id === y) || {}).note || {}).c3 === 'panettone', y);
  await page.evaluate(() => { document.activeElement && document.activeElement.blur(); renderMain(); });
  await page.click('[data-gift-ex="c1"]');
  await page.waitForFunction(y => ((window.__fake.docs('regali').find(d => d.id === y) || {}).esclusi || []).includes('c1'), y);
  await page.evaluate(() => renderMain());
  txt = await page.evaluate(() => document.getElementById('main').innerText);
  expect(/Tolti dalla lista \(1\)/.test(txt), 'contatto tolto non in fondo');
  await page.evaluate(() => document.querySelector('[data-gift-back="c1"]').closest('details').open = true);
  await page.click('[data-gift-back="c1"]');
  await page.waitForFunction(y => !((window.__fake.docs('regali').find(d => d.id === y) || {}).esclusi || []).length, y);
  // aggiunto a mano e spento il criterio delle trattative
  await page.evaluate(() => renderMain());
  await page.check('[data-gift-crit="tratt"]').catch(() => {});
  await page.uncheck('[data-gift-crit="tratt"]');
  await page.waitForFunction(y => ((window.__fake.docs('regali').find(d => d.id === y) || {}).criteri || {}).tratt === false, y);
  const list = await page.evaluate(() => giftList().inList.map(x => ({ id: x.c.id, k: [...x.kinds] })));
  expect(list.some(x => x.id === 'c3') && list.every(x => !(x.k.length === 1 && x.k[0] === 'tratt')), 'criterio trattative: ' + JSON.stringify(list));
  // Excel
  await page.evaluate(() => renderMain());
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#giftXlsBtn')]);
  expect(dl.suggestedFilename() === `Regali di Natale ${y}.xlsx`, 'file: ' + dl.suggestedFilename());
  await page.evaluate(y => Promise.all([db.collection('regali').doc(y).delete(), db.collection('calls').doc(`regalo_${y}_c3`).delete()]), y);
});

await test('regali consegnati: incontro effettuato registrato da solo, tolto con la spunta', async () => {
  const Y = '2097', call = cid => page.evaluate(id => window.__fake.docs('calls').find(k => k.id === id) || null, `regalo_${Y}_${cid}`), ieri = daysAgo(1), oggi = daysAgo(0);
  await page.evaluate(([Y, ieri]) => { [0, 1, 2, 3].forEach(i => window.__fake.put('contacts', 'gm' + i, { nome: 'Nome' + i, cognome: 'Regalino' + i, azienda: 'Studio gm' + i, citta: 'Alba' }));
    window.__fake.put('calls', 'gmk', { tipo: 'incontro', contactId: 'gm1', data: ieri, ora: '10:00', note: 'visto in cantiere', progetti: [], createdAt: 1 });
    window.__fake.put('calls', 'gmt', { contactId: 'gm2', data: ieri, esito: '', note: '', appuntamento: ieri + 'T10:00', createdAt: 1 });
    // consegne gia' segnate prima: gm0 senza incontri, gm1 con un incontro quel giorno, gm2 con un appuntamento da registrare
    return db.collection('regali').doc(Y).set({ anno: Y, esclusi: [], aggiunti: ['gm0', 'gm1', 'gm2', 'gm3'], consegnati: { gm0: ieri, gm1: ieri, gm2: ieri }, note: {}, criteri: { acq: false, tratt: false, inc: false } }); }, [Y, ieri]);
  const incontri = () => page.evaluate(Y => Object.keys((window.__fake.docs('regali').find(d => d.id === Y) || {}).incontri || {}).sort().join(), Y);
  await page.waitForFunction(Y => ((window.__fake.docs('regali').find(d => d.id === Y) || {}).incontri || {}).gm0, Y);
  const a = await call('gm0');
  expect(a && a.tipo === 'incontro' && a.data === ieri && /regalo di Natale 2097/.test(a.note) && await incontri() === 'gm0,gm1', 'incontro della consegna gia\' segnata: ' + JSON.stringify(a) + ' ' + await incontri());
  expect(!(await call('gm1')) && !(await call('gm2')), 'incontro doppio dove c\'era gia\' un incontro o un appuntamento da registrare');
  // registrato l'appuntamento, la consegna e' a posto senza un secondo incontro
  await page.evaluate(ieri => window.__fake.put('calls', 'gmr', { tipo: 'incontro', contactId: 'gm2', data: ieri, ora: '10:00', note: '', daAppuntamento: 'gmt', progetti: [], createdAt: 2 }), ieri);
  await page.waitForFunction(Y => ((window.__fake.docs('regali').find(d => d.id === Y) || {}).incontri || {}).gm2, Y);
  expect(!(await call('gm2')), 'secondo incontro dopo la registrazione dell\'appuntamento');
  // spunta dalla lista: l'incontro compare nella scheda del cliente; tolta la spunta sparisce
  await show_(page, 'regali', "giftYear='2097'; giftTab='lista'"); await page.check('[data-gift-done="gm3"]');
  await page.waitForFunction(Y => window.__fake.docs('calls').some(k => k.id === 'regalo_' + Y + '_gm3') && ((window.__fake.docs('regali').find(d => d.id === Y) || {}).incontri || {}).gm3, Y);
  expect((await call('gm3')).data === oggi, 'data dell\'incontro');
  expect(/Consegnato il regalo di Natale 2097/.test(await show_(page, 'detail', "selectedId='gm3'")), 'l\'incontro non si vede nella scheda del cliente');
  expect(!(await page.evaluate(() => { const crit = giftCriteria; giftCriteria = () => ({ inc: true }); const w = giftCandidates(); giftCriteria = crit; return w.has('gm3'); })), 'la consegna propone la persona per il prossimo regalo');
  await show_(page, 'regali', "giftYear='2097'"); await page.uncheck('[data-gift-done="gm3"]');
  await page.waitForFunction(Y => !window.__fake.docs('calls').some(k => k.id === 'regalo_' + Y + '_gm3'), Y);
  // cancellato a mano non torna
  await page.evaluate(Y => db.collection('calls').doc('regalo_' + Y + '_gm0').delete(), Y); await page.waitForTimeout(700);
  expect(!(await call('gm0')), 'incontro cancellato a mano ricreato');
  await page.evaluate(Y => { giftYear = null; hideNotice(); return Promise.all([db.collection('regali').doc(Y).delete(), ...['gmk', 'gmt', 'gmr'].map(id => db.collection('calls').doc(id).delete()), ...[0, 1, 2, 3].map(i => db.collection('contacts').doc('gm' + i).delete())]); }, Y);
});

await test('rotellina o Ctrl+clic: cliente e progetto in una scheda dentro l\'app', async () => {
  const st = () => page.evaluate(() => ({ view, selectedId, selectedProjectId, n: document.querySelectorAll('#appTabBar .app-tab').length, on: document.querySelector('#appTabBar .app-tab.on')?.textContent || '', hidden: document.getElementById('appTabBar').classList.contains('hidden') }));
  await page.evaluate(() => { setActiveTab('navProjects'); }); await show_(page, 'projects');
  const row = page.locator('#main [data-project-id], #main [data-open-project]').first();
  const pid = await row.evaluate(el => el.dataset.projectId || el.dataset.openProject);
  const pname = await page.evaluate(id => projects.find(p => p.id === id).nome || 'Progetto', pid);
  await page.evaluate(() => { document.getElementById('main').scrollTop = 0; });
  await row.click({ button: 'middle' });
  let s = await st();
  expect(s.view === 'projectDetail' && s.selectedProjectId === pid && s.n === 2 && !s.hidden && s.on.includes(pname), 'scheda del progetto: ' + JSON.stringify(s));
  // Ctrl+clic su un cliente dalla scheda del progetto: terza scheda
  const who = page.locator('#main [data-contact-id], #main [data-contact-open], #main [data-open-contact]').first();
  if (await who.count()) {
    await who.click({ modifiers: ['Control'] });
    s = await st();
    expect(s.view === 'detail' && s.n === 3, 'scheda del cliente: ' + JSON.stringify(s));
    if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'schede.png') });
    await page.click('#appTabBar .app-tab.on .app-tab-x');
    s = await st();
    expect(s.n === 2 && s.view === 'projectDetail', 'chiusa la scheda del cliente: ' + JSON.stringify(s));
  }
  // torna alla prima scheda: elenco progetti com'era
  await page.click('#appTabBar .app-tab >> nth=0');
  s = await st();
  expect(s.view === 'projects' && s.on.includes('Progetti'), 'prima scheda: ' + JSON.stringify(s));
  await page.click('#appTabBar .app-tab >> nth=1');
  expect((await st()).view === 'projectDetail', 'di nuovo il progetto');
  // rotellina sulla scheda la chiude: resta una schermata sola, senza barra
  await page.click('#appTabBar .app-tab >> nth=1', { button: 'middle' });
  s = await st();
  expect(s.n === 0 && s.hidden && s.view === 'projects', 'una sola scheda: ' + JSON.stringify(s));
  // voce del menu con la rotellina: Follow-up in una scheda, la lista progetti resta (sul telefono il menu e' nascosto: evento diretto)
  const mid = sel => page.evaluate(s => { const el = document.querySelector(s); el.dispatchEvent(new MouseEvent('mousedown', { button: 1, bubbles: true, cancelable: true })); el.dispatchEvent(new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true })); }, sel);
  await mid('#navFollowup');
  s = await st();
  expect(s.view === 'followup' && s.n === 2 && s.on.includes('Follow-up'), 'menu in una scheda: ' + JSON.stringify(s));
  await page.click('#appTabBar .app-tab >> nth=0');
  expect((await st()).view === 'projects', 'la scheda dei progetti e\' cambiata');
  // pulsante d'azione: niente scheda e niente azione
  await show_(page, 'detail', "selectedId='c1'; confirmDeleteId=null; tableDetailCallId=null; editingCallId=null");
  const nCalls = await page.evaluate(() => window.__fake.docs('calls').length);
  await mid('#saveCallBtn');
  s = await st();
  expect(s.n === 2 && s.view === 'detail' && await page.evaluate(() => window.__fake.docs('calls').length) === nCalls, 'la rotellina su Salva ha fatto qualcosa: ' + JSON.stringify(s));
  // il "← Progetti" del progetto
  await page.evaluate(() => { const t = appTabs.length; for (let i = t - 1; i >= 0; i--) if (i !== appTabCur) tabClose(i); });
  await page.evaluate(id => openProject(id), pid);
  await mid('#projBackBtn');
  s = await st();
  expect(s.view === 'projects' && s.n === 2, '← Progetti in una scheda: ' + JSON.stringify(s));
  await page.evaluate(() => { for (let i = appTabs.length - 1; i >= 0; i--) if (i !== appTabCur) tabClose(i); });
  await show_(page, 'agenda');
});

await test('appuntamento fissato: luogo dell\'incontro, proposta la sede del cliente', async () => {
  const fissa = async (nota, luogo) => {
    await show_(page, 'detail', "selectedId='c1'; confirmDeleteId=null; tableDetailCallId=null");
    // l'esito "Appuntamento fissato" mette da solo la spunta e apre data e ora; un altro esito la toglie
    await page.selectOption('#callEsito', 'Appuntamento fissato');
    expect(await page.isChecked('#callApptCheck') && await page.isVisible('#callApptDate'), 'esito non apre l\'appuntamento');
    await page.selectOption('#callEsito', 'Interessato');
    expect(!(await page.isChecked('#callApptCheck')), 'cambiando esito la spunta resta');
    await page.selectOption('#callEsito', 'Appuntamento fissato');
    expect(await page.inputValue('#callApptPlace') === 'Via Roma 1, Torino', 'sede non proposta: ' + await page.inputValue('#callApptPlace'));
    await page.fill('#callApptDate', daysAgo(-6));
    await page.selectOption('#callApptTime', '15:00');
    if (luogo) await page.fill('#callApptPlace', luogo);
    await page.fill('#callNote', nota);
    await page.click('#saveCallBtn');
    await page.waitForFunction(n => window.__fake.docs('calls').some(k => k.note === n), nota);
    return page.evaluate(n => window.__fake.docs('calls').find(k => k.note === n), nota);
  };
  const a = await fissa('luogo altrove', 'Via Garibaldi 5, Collegno');
  expect(a.luogoAppt === 'Via Garibaldi 5, Collegno', 'luogo non salvato: ' + JSON.stringify(a));
  const b = await fissa('luogo in sede');
  expect(b.luogoAppt === '', 'in sede il luogo resta vuoto: ' + JSON.stringify(b));
  const r = await page.evaluate(([ia, ib]) => {
    const ka = calls.find(k => k.id === ia), kb = calls.find(k => k.id === ib);
    const u = new URL(outlookInviteUrl(ka)), ev = plannerEvents('').find(e => e.ref === 'call:' + ia);
    return { loc: u.searchParams.get('location'), body: u.searchParams.get('body'), ev: ev && ev.addr, sede: apptPlace(kb) };
  }, [a.id, b.id]);
  expect(r.loc === 'Via Garibaldi 5, Collegno' && r.body.includes('presso Via Garibaldi 5, Collegno') && r.ev === r.loc, 'luogo non usato: ' + JSON.stringify(r));
  expect(r.sede === 'Via Roma 1, Torino', 'sede non usata: ' + r.sede);
  // si rivede nella modifica dell'attivita'
  await show_(page, 'table', `tableDetailCallId='${a.id}'; editingCallId='${a.id}'`);
  expect(await page.inputValue('#ecApptPlace') === 'Via Garibaldi 5, Collegno', 'luogo non riproposto in modifica');
  // calendario settimanale: indirizzo dell'incontro sotto il nome
  await show_(page, 'appt', `tableDetailCallId=null; editingCallId=null; apptSubView='calendar'; apptSearch=''; apptWeekOffset=Math.round((new Date('${daysAgo(-6)}T12:00:00') - new Date()) / 864e5) >= 7 - ((new Date().getDay() + 6) % 7) ? 1 : 0`);
  const chips = await page.evaluate(ids => ids.map(id => (document.querySelector(`.appt-chip[data-appt-call-id="${id}"] .appt-chip-addr`) || {}).textContent), [a.id, b.id]);
  expect(chips[0] === 'Via Garibaldi 5, Collegno' && chips[1] === 'Via Roma 1, Torino', 'indirizzo nel calendario: ' + JSON.stringify(chips));
  await show_(page, 'agenda', 'tableDetailCallId=null; editingCallId=null; apptWeekOffset=0');
  await page.evaluate(ids => ids.forEach(id => db.collection('calls').doc(id).delete()), [a.id, b.id]);
});

await test('follow-up nei moduli telefonata/incontro: Domani, Tra una settimana...', async () => {
  for (const [view, extra, pre] of [['detail', "selectedId='c1'; confirmDeleteId=null; tableDetailCallId=null; editingCallId=null", 'call'], ['call', "selectedId='c3'; callStep='entry'; clearFollowUpOnEntry=true", 'qc']]) {
    await show_(page, view, extra);
    await page.evaluate(p => { document.getElementById(p + 'FollowUpDate').value = ''; const t = document.getElementById(p + 'FollowUpTime'); t.value = ''; }, pre);
    await page.click(`[data-fu-quick="${pre}FollowUpDate|${pre}FollowUpTime|7"]`);
    expect(await page.inputValue(`#${pre}FollowUpDate`) === daysAgo(-7) && await page.inputValue(`#${pre}FollowUpTime`) === '09:00', `${pre}: tra una settimana non compilato: ` + await page.inputValue(`#${pre}FollowUpDate`) + ' ' + await page.inputValue(`#${pre}FollowUpTime`));
    await page.click(`[data-fu-quick="${pre}FollowUpDate|${pre}FollowUpTime|1"]`);
    expect(await page.inputValue(`#${pre}FollowUpDate`) === daysAgo(-1), pre + ': domani non compilato');
  }
  await show_(page, 'agenda', "clearFollowUpOnEntry=false");
});

await test('fasi del progetto: data scritta -> Consegnata/Conferma la fissa e la timeline si aggiorna', async () => {
  const pid = await page.evaluate(() => projects.find(p => !(p.fasi || {}).offertaPresentata && !p.persa).id);
  const before = await page.evaluate(id => ({ ...(projects.find(p => p.id === id).fasi || {}) }), pid);
  await show_(page, 'projectDetail', `selectedProjectId='${pid}'; orderEdit=null; loseFormProjectId=null`);
  const d = daysAgo(3);
  const inp = '#main [data-phase="offertaPresentata"]', ok = '#main [data-phase-ok="offertaPresentata"]';
  expect(await page.$eval(ok, b => b.classList.contains('hidden')), 'Consegnata visibile senza data');
  await apriFase(page, 'offertaPresentata');
  await page.focus(inp);
  await page.fill(inp, d);
  expect(!(await page.$eval(ok, b => b.classList.contains('hidden'))) && (await page.textContent(ok)).trim() === 'Consegnata', 'Consegnata non proposto');
  await page.click(ok);
  await page.waitForFunction(([id, d]) => (projects.find(p => p.id === id).fasi || {}).offertaPresentata === d && document.querySelector('#main [data-phase="offertaPresentata"]')?.closest('li').classList.contains('done'), [pid, d]);
  expect(!(await page.$('#main [data-phase-today="offertaPresentata"]')), '"Oggi" ancora presente');
  // senza pulsante: scritta e lasciata li', si salva e si ridisegna anche col cursore nel campo
  await apriFase(page, 'cantiereFinito');
  await page.focus('#main [data-phase="cantiereFinito"]');
  await page.fill('#main [data-phase="cantiereFinito"]', d);
  await page.waitForFunction(([id, d]) => (projects.find(p => p.id === id).fasi || {}).cantiereFinito === d && document.querySelector('#main [data-phase="cantiereFinito"]')?.closest('li').classList.contains('done'), [pid, d], { timeout: 4000 });
  await page.evaluate(([id, f]) => db.collection('projects').doc(id).update({ fasi: f }), [pid, before]);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
});

await test('ricerca: parole cercate evidenziate nel testo', async () => {
  await page.evaluate(d => window.__fake.put('calls', 'hlk1', { contactId: 'c1', tipo: 'incontro', data: d, ora: '10:00', esito: '', note: "Ieri incontrava l'Ing Mosso e ne parlava con lui. Città di Bergamo", createdAt: 5 }), daysAgo(2));
  await page.waitForFunction(() => calls.some(k => k.id === 'hlk1'));
  await show_(page, 'appt', "apptSubView='done'; apptSearch=''");
  await page.fill('#apptSearch', 'ne parla con citta');
  await page.waitForFunction(() => document.querySelectorAll('#main mark.hl').length >= 4);
  const marks = await page.evaluate(() => [...document.querySelectorAll('#main mark.hl')].map(m => m.textContent));
  expect(marks.includes('ne') && marks.includes('parla') && marks.includes('con') && marks.includes('Città'), 'evidenziate: ' + marks.join('|'));
  expect(!marks.some(m => m === 'ne' && false) && !(await page.evaluate(() => [...document.querySelectorAll('#main mark.hl')].some(m => m.parentElement.closest('button,input')))), 'evidenziato dentro un pulsante');
  // "con" non a inizio parola ("incontrava") non va evidenziato
  expect(!(await page.evaluate(() => [...document.querySelectorAll('#main mark.hl')].some(m => /^con$/i.test(m.textContent) && /[a-z]$/i.test(m.previousSibling?.textContent || '')))), '"con" evidenziato a metà parola');
  await page.fill('#apptSearch', '');
  await page.waitForFunction(() => !document.querySelector('#main mark.hl'));
  await page.evaluate(() => { db.collection('calls').doc('hlk1').delete(); apptSearch = ''; });
  await show_(page, 'agenda');
});

await test('portale: "Crea contatto" in una scheda nuova, salvando si resta nel contatto', async () => {
  const open = () => page.evaluate(() => {
    window.__editing = { nome: 'Piero', cognome: 'Portalino', professione: 'Architetto', azienda: '', via: '', citta: 'Sangano', cellulare: '', telefono: '', email: '', note: 'Dal portale' };
    window.__returnToPortal = tabNewAfterCur(); view = 'new'; setActiveTab('navContacts'); renderMain(); updateNavBack();
  });
  await show_(page, 'portal');
  // Annulla: si chiude la scheda e si torna al portale
  await open();
  expect(await page.evaluate(() => appTabs.length === 2 && appTabCur === 1), 'scheda nuova non aperta');
  await page.click('#cancelBtn');
  expect(await page.evaluate(() => view === 'portal' && appTabs.length === 0), 'Annulla non torna al portale');
  // Salva: resta nella scheda del contatto nuovo, il portale nell'altra
  await open();
  await page.click('#saveContactBtn');
  await page.waitForFunction(() => view === 'detail' && contacts.some(c => c.id === selectedId && c.cognome === 'Portalino'));
  expect(await page.evaluate(() => appTabs.length === 2 && appTabCur === 1 && appTabs[0].cur.s.view === 'portal'), 'portale non nella sua scheda');
  expect((await page.textContent('#appTabBar')).includes('Portalino'), 'scheda senza il nome del contatto');
  await page.evaluate(() => { tabClose(1); const c = contacts.find(x => x.cognome === 'Portalino'); if (c) db.collection('contacts').doc(c.id).delete(); });
  await show_(page, 'agenda');
});

await test('avanzamento progetti: aperti divisi per fase, note salvate da sole', async () => {
  await page.evaluate(d => {
    window.__fake.put('projects', 'av1', { codice: '4815528', nome: 'Palazzine vista mare', via: 'Via Aurelia', citta: 'Andora', partecipanti: [{ contactId: 'c1', ruolo: 'Committente' }], fasi: { richiesta: d, offertaPresentata: d } });
    window.__fake.put('projects', 'av2', { codice: '4815529', nome: 'Villa in collina', citta: 'Pino', partecipanti: [], fasi: { richiesta: d } });
    window.__fake.put('projects', 'av3', { codice: '4815530', nome: 'Commessa persa', partecipanti: [], fasi: { richiesta: d }, esito: 'persa', persaIl: d });
  }, daysAgo(20));
  await page.waitForFunction(() => ['av1', 'av2', 'av3'].every(id => projects.some(p => p.id === id)));
  await show_(page, 'projects');
  await page.evaluate(() => document.getElementById('avzBtn').click());
  await settle(page);
  const secs = await page.evaluate(() => [...document.querySelectorAll('#main .card')].map(c => c.innerText));
  const wait = secs.find(t => t.startsWith('In attesa di conferma')) || '', going = secs.find(t => t.startsWith('In corso')) || '';
  expect(wait.includes('Palazzine vista mare') && wait.includes('4815528') && wait.includes('Via Aurelia, Andora') && !wait.includes('Villa in collina'), 'in attesa: ' + wait.slice(0, 300));
  expect(going.includes('Villa in collina') && !secs.join(' ').includes('Commessa persa'), 'in corso: ' + going.slice(0, 300));
  await page.fill('[data-avz-note="av1"]', 'Il geom. aspetta i calcoli dello strutturista');
  await page.click('#avzSearch');   // uscita dal campo = salvataggio
  await page.waitForFunction(() => ((window.__fake.docs('projects').find(p => p.id === 'av1') || {}).avanzamento || {}).testo === 'Il geom. aspetta i calcoli dello strutturista');
  expect((await page.textContent('[data-avz-when="av1"]')).includes('aggiornato il'), 'data dell\'aggiornamento non mostrata');
  // probabilita', chiusura dell'ordine e avvio del cantiere
  await page.fill('[data-avz-prob="av1"]', '70'); await page.press('[data-avz-prob="av1"]', 'Tab');
  await page.fill('[data-avz-close="av1"]', '2027-02'); await page.press('[data-avz-close="av1"]', 'Tab');
  await page.fill('[data-avz-start="av1"]', '2027-05'); await page.press('[data-avz-start="av1"]', 'Tab');
  await page.waitForFunction(() => { const p = window.__fake.docs('projects').find(x => x.id === 'av1') || {}; return p.probabilita === 70 && p.chiusuraPrevista === '2027-02' && p.avvioCantiere === '2027-05'; });
  // PDF: stesso contenuto (note comprese), scaricato con il nome del giorno
  const rep = await page.evaluate(() => avzReportHtml());
  expect(rep.includes('70%') && rep.includes('febbraio 2027') && rep.includes('maggio 2027') && rep.includes('Avvio cantiere'), 'probabilità/chiusura/avvio nel PDF');
  expect(rep.includes('Palazzine vista mare') && rep.includes('Il geom. aspetta i calcoli dello strutturista') && rep.includes('In attesa di conferma (') && rep.includes('Villa in collina') && !rep.includes('Commessa persa'), 'contenuto del PDF');
  if (await page.evaluate(() => !!window.html2pdf && !!window.html2pdf().save)) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#avzPdfBtn')]);
    const size = fs.statSync(await dl.path()).size;
    expect(/^avanzamento-progetti-\d{4}-\d{2}-\d{2}\.pdf$/.test(dl.suggestedFilename()) && size > 5000, 'PDF: ' + dl.suggestedFilename() + ' ' + size);
  }
  await page.fill('#avzSearch', 'strutturista');
  await page.waitForFunction(() => !document.querySelector('[data-avz-note="av2"]') && !!document.querySelector('[data-avz-note="av1"]'));
  await page.evaluate(() => { avzQ = ''; ['av1', 'av2', 'av3'].forEach(id => db.collection('projects').doc(id).delete()); });
  await show_(page, 'agenda');
});

await test('impegni personali: in agenda in verde, fuori da mappa e report, poi sopralluogo -> personale', async () => {
  await show_(page, 'appt', "apptSubView='list'; apptSearch=''");
  await page.click('#main [data-sop-new="pers"]');
  await page.waitForSelector('#sopTitolo');
  expect(!(await page.$('#sopProj')) && !(await page.$('.trip-box')), 'il modulo personale non deve chiedere progetto e giro');
  await page.fill('#sopDate', daysAgo(-1));
  await page.selectOption('#sopTime', '15:00');
  await page.click('#sopSaveBtn');
  expect((await page.textContent('#sopErr')).includes('di che impegno'), 'titolo obbligatorio');
  await page.fill('#sopTitolo', 'Visita medica');
  await page.click('#sopSaveBtn');
  await page.waitForFunction(() => sops.some(s => s.personale && s.titolo === 'Visita medica'));
  const id = await page.evaluate(() => sops.find(s => s.titolo === 'Visita medica').id);
  await show_(page, 'appt', "apptSubView='list'");
  expect(await page.$(`.sop-card.pers[data-sop-id="${id}"]`) && (await page.textContent(`[data-sop-id="${id}"]`)).includes('Personale'), 'non in elenco come personale');
  const r = await page.evaluate(id => ({ planner: (plannerEvents('').find(e => e.ref === 'sop:' + id) || {}).kind, map: realSops().some(s => s.id === id), label: sopKind(sops.find(s => s.id === id)) }), id);
  expect(r.planner === 'sop pers' && !r.map && r.label === 'Personale', 'integrazioni: ' + JSON.stringify(r));
  // un sopralluogo usato come impegno personale si trasforma con la spunta
  await page.evaluate(d => window.__fake.put('sopralluoghi', 'sopcasa', { quando: d + 'T10:00', durata: 60, titolo: 'Casa', projectId: '', note: '', createdAt: 1 }), daysAgo(-2));
  await page.waitForFunction(() => sops.some(s => s.id === 'sopcasa'));
  await page.evaluate(() => openSop('sopcasa'));
  await page.check('#sopPers');
  await page.waitForFunction(() => (sops.find(s => s.id === 'sopcasa') || {}).personale === true);
  await page.waitForSelector('#sopTitolo:not([placeholder*="palazzina"])');
  expect(!(await page.$('#sopProj')), 'dopo la spunta il modulo diventa personale');
  // un appuntamento fissato come cliente (la psicologa) diventa un impegno personale
  await page.evaluate(d => window.__fake.put('calls', 'kpsy', { contactId: 'c4', data: d, esito: 'Appuntamento fissato', note: 'Secondo appuntamento', appuntamento: d + 'T15:30', createdAt: 9 }), daysAgo(-4));
  await page.waitForFunction(() => calls.some(k => k.id === 'kpsy'));
  await show_(page, 'table', "tableDetailCallId='kpsy'; editingCallId='kpsy'; apptToPersAsk=null");
  await page.click('[data-to-pers="kpsy"]');
  await page.click('[data-to-pers-yes="kpsy"]');
  await page.waitForFunction(() => !calls.some(k => k.id === 'kpsy') && view === 'sop' && sops.some(s => s.personale && s.note === 'Secondo appuntamento'));
  const ps = await page.evaluate(() => sops.find(s => s.note === 'Secondo appuntamento'));
  expect(ps.quando === daysAgo(-4) + 'T15:30' && /Verdi/.test(ps.titolo), 'impegno creato: ' + JSON.stringify(ps));
  expect(await page.inputValue('#sopTitolo') === ps.titolo, 'si apre il modulo dell\'impegno');
  await page.evaluate(id => { db.collection('sopralluoghi').doc(id).delete(); db.collection('sopralluoghi').doc('sopcasa').delete(); sopEdit = null; }, ps.id);
  // incontro passato ancora da registrare: il pulsante e' anche nella registrazione dell'incontro
  await page.evaluate(d => window.__fake.put('calls', 'kpsy2', { contactId: 'c4', data: d, esito: 'Appuntamento fissato', note: 'Primo incontro', appuntamento: d + 'T10:00', createdAt: 10 }), daysAgo(5));
  await page.waitForFunction(() => calls.some(k => k.id === 'kpsy2'));
  await page.evaluate(() => openMeetRegister(calls.find(k => k.id === 'kpsy2')));
  await page.click('[data-to-pers="kpsy2"]');
  await page.click('[data-to-pers-yes="kpsy2"]');
  await page.waitForFunction(d => !calls.some(k => k.id === 'kpsy2') && view === 'sop' && sops.some(s => s.personale && s.quando === d + 'T10:00'), daysAgo(5));
  await page.evaluate(d => { const s = sops.find(x => x.personale && x.quando === d + 'T10:00'); if (s) db.collection('sopralluoghi').doc(s.id).delete(); sopEdit = null; }, daysAgo(5));
  await page.evaluate(id => { db.collection('sopralluoghi').doc(id).delete(); db.collection('sopralluoghi').doc('sopcasa').delete(); sopEdit = null; }, id);
  await show_(page, 'agenda');
});

await test('offerta presentata: mail di invio trascinata -> data della fase e attivita\' Mail del destinatario', async () => {
  await page.evaluate(() => db.collection('projects').doc('pmail').set({ codice: '4800099', nome: 'Villa Mail', citta: 'Torino', partecipanti: [{ contactId: 'c4', ruolo: 'Impresa' }], fasi: { richiesta: '2026-11-01' }, createdAt: Date.now() }));
  await page.waitForFunction(() => projects.some(p => p.id === 'pmail'));
  await show_(page, 'projectDetail', "selectedProjectId='pmail'");
  expect(!!(await page.$('[data-offer-mail="pmail"] [data-offer-mail-file]')), 'manca "Allega la mail di invio" sulla fase Offerta presentata');
  const eml = ['From: Alessandro <a@example.it>', 'To: Paolo Verdi <INFO@verdi.it>', 'Cc: sconosciuto@altro.it', 'Subject: Offerta Isokorb Villa Mail',
    'Date: Thu, 19 Nov 2026 17:42:00 +0100', 'Content-Type: text/plain; charset="utf-8"', '', 'In allegato la nostra offerta.', ''].join('\r\n');
  const drop = () => page.evaluate(src => {
    const dt = new DataTransfer(); dt.items.add(new File([src], 'Offerta.eml', { type: 'message/rfc822' }));
    const li = document.querySelector('[data-offer-mail="pmail"]');
    li.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    li.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, eml);
  await drop();
  await page.waitForFunction(() => /Offerta presentata il/.test(document.getElementById('noticeBar').textContent));
  await page.waitForFunction(() => calls.some(k => k.tipo === 'mail' && k.contactId === 'c4' && (k.progetti || []).includes('pmail')));
  const st = await page.evaluate(() => ({ fase: projects.find(p => p.id === 'pmail').fasi.offertaPresentata, k: calls.find(k => k.tipo === 'mail' && (k.progetti || []).includes('pmail')), n: document.getElementById('noticeBar').textContent }));
  expect(st.fase === '2026-11-19', 'data della fase: ' + st.fase);
  expect(st.k.data === '2026-11-19' && st.k.ora === '17:42' && st.k.oggetto === 'Offerta Isokorb Villa Mail', 'attivita\': ' + JSON.stringify(st.k));
  expect(/Paolo Verdi|Verdi Paolo/.test(st.n) && /sconosciuto@altro\.it/.test(st.n), 'avviso: ' + st.n);
  await drop();
  await page.waitForFunction(() => /Già registrata/.test(document.getElementById('noticeBar').textContent));
  expect(await page.evaluate(() => calls.filter(k => k.tipo === 'mail' && (k.progetti || []).includes('pmail')).length) === 1, 'mail registrata due volte');
  await page.evaluate(() => hideNotice());
});

await test('unisci con...: dalla scheda, contatto suggerito, tiene quello con piu\' storia e prende i dati mancanti', async () => {
  await page.evaluate(d => Promise.all([
    db.collection('contacts').doc('web_ap').set({ nome: '', cognome: 'Studio Apicella - Arch. Apicella e Ing. Redi', professione: 'Architetto', azienda: 'Studio Apicella - Arch. Apicella e Ing. Redi', telefono: '011 9781365', email: 'archapicella@studioapicella.eu', via: 'Corso XXV Aprile 12', citta: 'Rivoli', tag: 'ricerca web', followUp: d + 'T18:00', followUpSetAt: Date.now() - 1000 }),
    db.collection('contacts').doc('ap1').set({ nome: 'Antonio', cognome: 'Apicella', professione: 'Architetto', azienda: 'Studio Apicella', via: 'Corso XXV Aprile 12', citta: 'RIVOLI' }),
    db.collection('calls').add({ tipo: 'incontro', contactId: 'ap1', data: '2026-03-11', ora: '10:00', note: 'incontro Apicella', createdAt: Date.now() - 864e5 * 200 }),
    db.collection('prospetti').doc('pap').set({ nome: 'Studio Apicella', comune: 'Rivoli', provincia: 'TO', stato: 'importato', contactId: 'web_ap' }),
  ]), daysAgo(-1));
  await page.waitForFunction(() => contacts.some(c => c.id === 'web_ap') && contacts.some(c => c.id === 'ap1') && calls.some(k => k.note === 'incontro Apicella'));
  await show_(page, 'detail', "selectedId='web_ap'");
  await page.click('#mergeBtn');
  expect(!!(await page.$('#mergeList [data-merge-pick="ap1"]')), 'Apicella Antonio non suggerito');
  await page.fill('#mergeQ', 'antonio apic');
  await page.waitForSelector('#mergeList [data-merge-pick="ap1"]');
  await page.click('#mergeList [data-merge-pick="ap1"]');
  expect(await page.evaluate(() => document.querySelector('input[name="merge-keep"]:checked').value) === 'ap1', 'da tenere doveva essere il contatto con l\'incontro');
  await page.click('[data-merge-go]');
  await page.waitForFunction(() => !contacts.some(c => c.id === 'web_ap'));
  await settle(page);
  const st = await page.evaluate(() => ({ c: contacts.find(c => c.id === 'ap1'), sel: selectedId, view, pros: window.__fake.docs('prospetti').find(p => p.id === 'pap').contactId }));
  expect(st.sel === 'ap1' && st.view === 'detail', 'non resta nella scheda del contatto tenuto: ' + st.sel + ' ' + st.view);
  expect(st.c.telefono === '011 9781365' && st.c.email === 'archapicella@studioapicella.eu' && st.c.followUp === daysAgo(-1) + 'T18:00' && /ricerca web/.test(st.c.tag || ''), 'dati non portati: ' + JSON.stringify(st.c));
  expect(st.c.nome === 'Antonio' && st.c.cognome === 'Apicella', 'il nome del contatto tenuto e\' cambiato');
  expect(st.pros === 'ap1', 'lo studio della ricerca web non punta al contatto tenuto: ' + st.pros);
  await page.evaluate(() => Promise.all([db.collection('contacts').doc('ap1').delete(), db.collection('prospetti').doc('pap').delete(), ...calls.filter(k => k.contactId === 'ap1').map(k => db.collection('calls').doc(k.id).delete())]));
});

await test('possibili doppioni: stesso indirizzo tra studio e persona, non tra colleghi', async () => {
  await page.evaluate(() => Promise.all([
    db.collection('contacts').doc('wd1').set({ nome: '', cognome: '', azienda: 'Studio Neri Architettura', via: 'C.so Francia 5', citta: 'Torino', tag: 'ricerca web' }),
    db.collection('contacts').doc('wd2').set({ nome: 'Luca', cognome: 'Neri', azienda: 'Neri Studio', via: 'Corso Francia n. 5', citta: 'TORINO' }),
    db.collection('contacts').doc('wd3').set({ nome: 'Anna', cognome: 'Gialli', azienda: 'Altro', via: 'Via Nizza 8', citta: 'Torino' }),
    db.collection('contacts').doc('wd4').set({ nome: 'Piero', cognome: 'Blu', azienda: 'Altro', via: 'Via Nizza 8', citta: 'Torino' }),
  ]));
  await page.waitForFunction(() => ['wd1', 'wd2', 'wd3', 'wd4'].every(id => contacts.some(c => c.id === id)));
  const g = await page.evaluate(() => dupGroups().map(x => ({ ids: x.contacts.map(c => c.id).sort().join(','), why: x.reasons.join(',') })));
  expect(g.some(x => x.ids === 'wd1,wd2' && /stesso indirizzo/.test(x.why)), 'studio e persona allo stesso indirizzo non proposti: ' + JSON.stringify(g));
  expect(!g.some(x => x.ids.includes('wd3') || x.ids.includes('wd4')), 'colleghi allo stesso indirizzo proposti come doppioni');
  await page.evaluate(() => Promise.all(['wd1', 'wd2', 'wd3', 'wd4'].map(id => db.collection('contacts').doc(id).delete())));
});

await test('regali: giri di consegna per settore, in agenda, consegnato, elimina giro', async () => {
  const Y = '2098', pts = [[45.10, 7.60], [45.12, 7.62], [45.11, 7.58], [45.02, 7.75], [45.00, 7.78], [45.04, 7.72], [44.95, 7.60], [44.93, 7.55], [44.93, 7.55]];
  await page.evaluate(([Y, pts]) => Promise.all([
    ...pts.map((p, i) => { const via = i === 8 ? 'Via Giro 7' : 'Via Giro ' + i, citta = 'Torino';
      return db.collection('contacts').doc('gr' + i).set({ nome: 'N' + i, cognome: 'Giro' + i, via, citta, geo: { lat: p[0], lng: p[1], a: via + ', ' + citta, v: GEO_V } }); }),
    db.collection('regali').doc(Y).set({ anno: Y, esclusi: [], aggiunti: pts.map((p, i) => 'gr' + i), consegnati: {}, note: {}, criteri: { acq: false, tratt: false, inc: false },
      giriCfg: { giorni: [1, 2, 3, 4, 5, 6], max: 4, ora: '09:00', sosta: 20, entro: Y + '-12-23' } }),
  ]), [Y, pts]);
  await page.waitForFunction(() => contacts.some(c => c.id === 'gr8') && regali.has('2098'));
  await show_(page, 'regali', "giftYear='2098'; giftTab='giri'");
  expect(/Giri di consegna/.test(await page.evaluate(() => document.getElementById('main').innerText)) && !!(await page.$('#giroPlanBtn')), 'scheda Giri di consegna assente');
  await page.click('#giroPlanBtn');
  await page.waitForFunction(() => ((regali.get('2098') || {}).giri || []).length >= 2 && !giroBusy, null, { timeout: 15000 });
  const st = await page.evaluate(() => { const g = regali.get('2098').giri; return { n: g.length, sizes: g.map(x => x.tappe.length), people: g.flatMap(x => x.tappe.flatMap(s => s.ids)).sort(), days: g.map(x => x.data), shared: g.some(x => x.tappe.some(s => s.ids.length === 2)), legs: g.every(x => x.legs.length === x.tappe.length + 1), today: todayISO() }; });
  expect(st.sizes.every(n => n <= 4) && st.sizes.reduce((a, b) => a + b, 0) === 8 && st.people.length === 9 && st.shared && st.legs, 'giri: ' + JSON.stringify(st));
  expect(new Set(st.days).size === st.n && st.days.every(d => d > st.today), 'giorni dei giri: ' + st.days.join(','));
  if (shotsDir) { await page.evaluate(() => renderMain()); await page.screenshot({ path: path.join(shotsDir, 'giri-pc.png'), fullPage: true }); const vs = page.viewportSize(); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); await page.screenshot({ path: path.join(shotsDir, 'giri-telefono.png'), fullPage: true }); await page.setViewportSize(vs); }
  const g0 = await page.evaluate(() => regali.get('2098').giri[0]);
  await page.waitForFunction(id => window.__fake.docs('sopralluoghi').some(s => s.id === 'giro_2098_' + id && s.giroRegali === id && s.personale), g0.id);
  // da agenda si apre il giro
  await page.evaluate(id => { view = 'appt'; renderMain(); openSop('giro_2098_' + id); }, g0.id);
  await settle(page);
  expect(await page.evaluate(() => view === 'regali' && giftTab === 'giri'), 'l\'impegno del giro non apre la pagina dei giri');
  // consegnato dal giro
  const pid = g0.tappe[0].ids[0];
  await page.check(`[data-giro="${g0.id}"] [data-gift-done="${pid}"]`);
  await page.waitForFunction(pid => ((regali.get('2098') || {}).consegnati || {})[pid], pid);
  // elimina giro
  await page.evaluate(() => renderMain());
  await page.click(`[data-giro="${g0.id}"] [data-giro-del]`);
  await page.click(`[data-giro="${g0.id}"] [data-giro-del-yes]`);
  await page.waitForFunction(id => !regali.get('2098').giri.some(g => g.id === id) && !window.__fake.docs('sopralluoghi').some(s => s.id === 'giro_2098_' + id), g0.id);
  await page.evaluate(() => Promise.all([...Array(9).keys()].map(i => db.collection('contacts').doc('gr' + i).delete()).concat(window.__fake.docs('sopralluoghi').filter(s => s.giroRegali).map(s => db.collection('sopralluoghi').doc(s.id).delete()))));
  await page.evaluate(() => { giftTab = 'lista'; giftYear = null; });
});

await test('regali: esclusi dai giri e giri rifatti da capo', async () => {
  const Y = '2097', pts = [[45.10, 7.60], [45.12, 7.62], [45.11, 7.58], [45.02, 7.75], [45.00, 7.78], [45.04, 7.72]];
  await page.evaluate(([Y, pts]) => Promise.all([
    ...pts.map((p, i) => { const via = 'Via Esclusi ' + i, citta = 'Torino';
      return db.collection('contacts').doc('gx' + i).set({ nome: 'X' + i, cognome: 'Fuori' + i, via, citta, geo: { lat: p[0], lng: p[1], a: via + ', ' + citta, v: GEO_V } }); }),
    db.collection('regali').doc(Y).set({ anno: Y, esclusi: [], aggiunti: pts.map((p, i) => 'gx' + i), consegnati: {}, note: {}, criteri: { acq: false, tratt: false, inc: false },
      giriCfg: { giorni: [1, 2, 3, 4, 5, 6], max: 3, ora: '09:00', sosta: 20, entro: Y + '-12-23' } }),
  ]), [Y, pts]);
  await page.waitForFunction(() => contacts.some(c => c.id === 'gx5') && regali.has('2097'));
  await show_(page, 'regali', "giftYear='2097'; giftTab='giri'");
  await page.click('#giroPlanBtn');
  await page.waitForFunction(() => ((regali.get('2097') || {}).giri || []).length === 2 && !giroBusy, null, { timeout: 15000 });
  const ids0 = await page.evaluate(() => regali.get('2097').giri.map(g => g.id).sort().join(','));
  // scelta: tolgo due persone e rifaccio
  await page.click('[data-giro-pick]');
  await page.uncheck('[data-giro-in="gx0"]');
  await page.uncheck('[data-giro-in="gx4"]');
  await page.click('[data-giro-pick-save]');
  await page.waitForFunction(ids0 => { const d = regali.get('2097'); return (d.fuoriGiro || []).length === 2 && !giroBusy && d.giri.map(g => g.id).sort().join(',') !== ids0; }, ids0, { timeout: 15000 });
  const st = await page.evaluate(() => { const d = regali.get('2097'); return { people: d.giri.flatMap(g => g.tappe.flatMap(s => s.ids)).sort(), out: d.fuoriGiro.slice().sort(), n: d.giri.length, sops: window.__fake.docs('sopralluoghi').filter(s => s.giroAnno === '2097').length }; });
  expect(st.people.join(',') === 'gx1,gx2,gx3,gx5' && st.out.join(',') === 'gx0,gx4', 'dopo aver escluso: ' + JSON.stringify(st));
  expect(st.sops === st.n, 'impegni in agenda dei giri vecchi non tolti: ' + JSON.stringify(st));
  // "escludi dai giri" su una persona dentro un giro
  await page.evaluate(() => renderMain());
  await page.click('[data-giro-out="gx1"]');
  await page.waitForFunction(() => { const d = regali.get('2097'); return (d.fuoriGiro || []).includes('gx1') && !d.giri.some(g => g.tappe.some(s => s.ids.includes('gx1'))); });
  const ok = await page.evaluate(() => regali.get('2097').giri.every(g => g.legs.length === g.tappe.length + 1));
  expect(ok, 'percorso non ricalcolato dopo "escludi dai giri"');
  await page.evaluate(() => Promise.all([...Array(6).keys()].map(i => db.collection('contacts').doc('gx' + i).delete()).concat(window.__fake.docs('sopralluoghi').filter(s => s.giroRegali).map(s => db.collection('sopralluoghi').doc(s.id).delete()))));
  await page.evaluate(() => { giftTab = 'lista'; giftYear = null; giroPick = null; });
});

await test('follow-up: registrata la telefonata si torna alla pagina Follow-up', async () => {
  await page.evaluate(d => db.collection('contacts').doc('c4').update({ followUp: d + 'T08:00', followUpSetAt: Date.now() - 864e5 }), daysAgo(0));
  await page.waitForFunction(() => contacts.find(c => c.id === 'c4').followUp);
  await show_(page, 'followup');
  await page.evaluate(() => { document.getElementById('main').scrollTop = 0; navStack.length = 0; });
  await page.click('#main [data-fu-id="c4"]');
  await settle(page);
  expect(await page.evaluate(() => view === 'call' && callStep === 'entry'), 'non si apre la telefonata');
  await page.fill('#qcNote', 'dal follow-up');
  await page.click('#saveQcBtn');
  await page.waitForFunction(() => calls.some(k => k.note === 'dal follow-up'));
  await page.waitForFunction(() => view === 'followup', null, { timeout: 3000 }).catch(() => {});
  expect(await page.evaluate(() => view) === 'followup', 'dopo il salvataggio non torna ai follow-up: ' + await page.evaluate(() => view + ' ' + callStep));
});

await test('scheda contatto: il nome cerca su Google la persona e lo studio', async () => {
  await show_(page, 'detail', "selectedId='c1'");
  const a = await page.evaluate(() => { const l = document.querySelector('#main h2 a.name-search'); return l ? { href: l.href, t: l.target } : null; });
  expect(a && a.t === '_blank' && a.href === 'https://www.google.com/search?q=' + encodeURIComponent('Architetto Rossi Mario'), 'link di ricerca: ' + JSON.stringify(a));
});

await test('calendario settimanale: appuntamento trascinato su un altro giorno, ora chiesta, annulla', async () => {
  await show_(page, 'appt', "apptSubView='calendar'; apptWeekOffset=0");
  const days = await page.evaluate(() => [...document.querySelectorAll('[data-cal-day]')].map(d => d.dataset.calDay));
  expect(days.length === 7, 'colonne dei giorni: ' + days.join(','));
  const from = days[0], to = days[4];
  await page.evaluate(d => db.collection('calls').doc('kdrag').set({ contactId: 'c4', data: d, esito: 'Appuntamento fissato', appuntamento: d + 'T10:00', note: 'da trascinare', createdAt: Date.now() }), from);
  await page.waitForFunction(() => calls.some(k => k.id === 'kdrag'), null, { timeout: 4000 }).catch(() => { throw new Error('attivita non arrivata'); });
  await page.evaluate(() => { apptSearch = ''; document.activeElement && document.activeElement.blur(); renderMain(); });
  await page.waitForFunction(() => !!document.querySelector('[data-cal-day] [data-appt-call-id="kdrag"]'), null, { timeout: 3000 });
  const a = await page.$('[data-appt-call-id="kdrag"]'), b = await page.$(`[data-cal-day="${to}"]`);
  const ra = await a.boundingBox(), rb = await b.boundingBox();
  await page.mouse.move(ra.x + 10, ra.y + 8); await page.mouse.down();
  await page.mouse.move(ra.x + 40, ra.y + 20, { steps: 4 });
  await page.mouse.move(rb.x + rb.width / 2, rb.y + 30, { steps: 8 });
  await page.mouse.up();
  await page.waitForSelector('#calTime', { timeout: 2000 });
  expect(await page.evaluate(() => view) === 'appt', 'il rilascio ha aperto qualcosa invece di chiedere l\'ora');
  expect(await page.inputValue('#calTime') === '10:00', 'ora proposta: ' + await page.inputValue('#calTime'));
  await page.selectOption('#calTime', '11:30');
  await page.click('#calGo');
  await page.waitForFunction(t => (calls.find(k => k.id === 'kdrag') || {}).appuntamento === t + 'T11:30', to, { timeout: 4000 }).catch(async () => { throw new Error('dopo Sposta: ' + await page.evaluate(() => JSON.stringify([(calls.find(k => k.id === 'kdrag') || {}).appuntamento, document.getElementById('noticeBar').innerText]))); });
  await page.click('#calUndo');
  await page.waitForFunction(f => (calls.find(k => k.id === 'kdrag') || {}).appuntamento === f + 'T10:00', from);
  await page.evaluate(() => db.collection('calls').doc('kdrag').delete());
});

await test('regali: tipologie nei giri (potenziali fuori) e aggiunta a mano a un giro', async () => {
  const Y = '2096', pts = [[45.10, 7.60], [45.12, 7.62], [45.11, 7.58], [45.02, 7.75]];
  await page.evaluate(([Y, pts, d]) => Promise.all([
    ...pts.map((p, i) => { const via = 'Via Tipi ' + i, citta = 'Torino';
      return db.collection('contacts').doc('gt' + i).set({ nome: 'T' + i, cognome: 'Tipo' + i, via, citta, geo: { lat: p[0], lng: p[1], a: via + ', ' + citta, v: GEO_V } }); }),
    db.collection('projects').doc('pgt').set({ codice: '4800777', nome: 'Commessa tipi', fasi: { richiesta: d, confermaOrdine: d }, partecipanti: [{ contactId: 'gt0', ruolo: 'Impresa' }, { contactId: 'gt1', ruolo: 'Impresa' }], createdAt: Date.now() }),
    db.collection('regali').doc(Y).set({ anno: Y, esclusi: [], aggiunti: ['gt2', 'gt3'], consegnati: {}, note: {}, criteri: { acq: true, tratt: false, inc: false },
      giriCfg: { giorni: [1, 2, 3, 4, 5, 6], max: 5, ora: '09:00', sosta: 20, entro: Y + '-12-23', tipi: { ordine: true, offerta: true, potenziali: false } } }),
  ]), [Y, pts, daysAgo(10)]);
  await page.waitForFunction(() => contacts.some(c => c.id === 'gt3') && projects.some(p => p.id === 'pgt') && regali.has('2096'));
  await show_(page, 'regali', "giftYear='2096'; giftTab='giri'");
  const tipi = await page.evaluate(() => giftList().inList.filter(x => x.c.id.startsWith('gt')).map(x => x.c.id + ':' + giroTipo(x)).sort().join(','));
  expect(tipi === 'gt0:ordine,gt1:ordine,gt2:potenziali,gt3:potenziali', 'tipologie: ' + tipi);
  expect(!(await page.isChecked('[data-giro-tipo="potenziali"]')) && await page.isChecked('[data-giro-tipo="ordine"]'), 'spunte delle tipologie');
  await page.click('#giroPlanBtn');
  await page.waitForFunction(() => ((regali.get('2096') || {}).giri || []).length >= 1 && !giroBusy, null, { timeout: 15000 });
  let people = await page.evaluate(() => regali.get('2096').giri.flatMap(g => g.tappe.flatMap(s => s.ids)).filter(id => id.startsWith('gt')).sort().join(','));
  expect(people === 'gt0,gt1', 'nei giri solo i clienti con ordine: ' + people);
  await page.evaluate(() => renderMain());
  expect(!!(await page.$('[data-giro-not="gt2"]')) && !!(await page.$('[data-giro-not="gt3"]')), 'i potenziali non compaiono in "Non nei giri"');
  const gid = await page.evaluate(() => regali.get('2096').giri[0].id);
  await page.evaluate(() => { document.querySelector('.giro-not').open = true; });
  await page.selectOption('[data-giro-add="gt2"]', gid);
  await page.waitForFunction(gid => { const d = regali.get('2096'); const g = d.giri.find(x => x.id === gid); return g && g.tappe.some(s => s.ids.includes('gt2')) && (d.dentroGiro || []).includes('gt2'); }, gid);
  // rifacendo i giri il potenziale aggiunto a mano resta, l'altro no
  await page.evaluate(() => giroPlan(true));
  await page.waitForFunction(() => !giroBusy);
  people = await page.evaluate(() => regali.get('2096').giri.flatMap(g => g.tappe.flatMap(s => s.ids)).filter(id => id.startsWith('gt')).sort().join(','));
  expect(people === 'gt0,gt1,gt2', 'dopo "Rifai tutti i giri": ' + people);
  await page.evaluate(() => Promise.all([...Array(4).keys()].map(i => db.collection('contacts').doc('gt' + i).delete()).concat([db.collection('projects').doc('pgt').delete()], window.__fake.docs('sopralluoghi').filter(s => s.giroRegali).map(s => db.collection('sopralluoghi').doc(s.id).delete()))));
  await page.evaluate(() => { giftTab = 'lista'; giftYear = null; });
});

await test('regali: consegna in cantiere invece che in sede, il giro si ricalcola', async () => {
  const Y = '2095';
  await page.evaluate(([Y, d]) => Promise.all([
    db.collection('contacts').doc('gl0').set({ nome: 'L0', cognome: 'Luogo', via: 'Via Sede 1', citta: 'Torino', geo: { lat: 45.07, lng: 7.68, a: 'Via Sede 1, Torino', v: GEO_V } }),
    db.collection('contacts').doc('gl1').set({ nome: 'L1', cognome: 'Altro', via: 'Via Sede 2', citta: 'Torino', geo: { lat: 45.09, lng: 7.65, a: 'Via Sede 2, Torino', v: GEO_V } }),
    db.collection('projects').doc('pgl').set({ codice: '4800888', nome: 'Cantiere Casale', via: 'Via Cantiere 5', citta: 'Casale', fasi: { richiesta: d }, partecipanti: [{ contactId: 'gl0', ruolo: 'Impresa' }], createdAt: Date.now() }),
    db.collection('regali').doc(Y).set({ anno: Y, esclusi: [], aggiunti: ['gl0', 'gl1'], consegnati: {}, note: {}, criteri: { acq: false, tratt: false, inc: false },
      giriCfg: { giorni: [1, 2, 3, 4, 5, 6], max: 5, ora: '09:00', sosta: 20, entro: Y + '-12-23' } }),
  ]), [Y, daysAgo(10)]);
  await page.waitForFunction(() => contacts.some(c => c.id === 'gl1') && projects.some(p => p.id === 'pgl') && regali.has('2095'));
  await show_(page, 'regali', "giftYear='2095'; giftTab='giri'");
  await page.click('#giroPlanBtn');
  await page.waitForFunction(() => ((regali.get('2095') || {}).giri || []).length >= 1 && !giroBusy, null, { timeout: 15000 });
  await page.evaluate(() => renderMain());
  await page.click('[data-giro-place="gl0"]');
  await page.selectOption('[data-giro-place-box="gl0"] [data-giro-place-sel]', 'p:pgl');
  await page.click('[data-giro-place-box="gl0"] [data-giro-place-save]');
  await page.waitForFunction(() => { const d = regali.get('2095'); return d.luogo && d.luogo.gl0 && d.luogo.gl0.pid === 'pgl'; }, null, { timeout: 8000 });
  await page.waitForFunction(() => regali.get('2095').giri.some(g => g.tappe.some(s => s.ids.includes('gl0') && /Cantiere/.test(s.a))), null, { timeout: 8000 });
  const st = await page.evaluate(() => { const g = regali.get('2095').giri.find(g => g.tappe.some(s => s.ids.includes('gl0'))); return { ok: g.legs.length === g.tappe.length + 1, sede: g.tappe.some(s => s.ids.includes('gl0') && /Sede/.test(s.a)) }; });
  expect(st.ok && !st.sede, 'tappa non spostata in cantiere: ' + JSON.stringify(st));
  await page.evaluate(() => Promise.all(['gl0', 'gl1'].map(id => db.collection('contacts').doc(id).delete()).concat([db.collection('projects').doc('pgl').delete()], window.__fake.docs('sopralluoghi').filter(s => s.giroRegali).map(s => db.collection('sopralluoghi').doc(s.id).delete()))));
  await page.evaluate(() => { giftTab = 'lista'; giftYear = null; giroPlace = null; });
});

await test('regali: tabella con tipologie, quantita\' e scorte', async () => {
  const y = await page.evaluate(() => todayISO().slice(0, 4));
  await show_(page, 'regali', "giftYear=null; giftTab='tabella'; giftTabFilter='tutti'");
  const rows = await page.$$eval('.gift-table tbody tr', r => r.length);
  expect(rows >= 2 && !!(await page.$('[data-gift-stock="cesta"]')), 'tabella vuota o scorte assenti: ' + rows);
  const tot0 = await page.evaluate(() => giftList().inList.reduce((s, x) => s + x.qta.vino, 0));
  await page.fill('[data-gift-stock="vino"]', String(tot0));
  await page.press('[data-gift-stock="vino"]', 'Tab');
  await page.waitForFunction(y => ((window.__fake.docs('regali').find(d => d.id === y) || {}).scorte || {}).vino != null, y);
  const id = await page.evaluate(() => document.querySelector('.gift-table [data-gift-q$="|vino|1"]').dataset.giftQ.split('|')[0]);
  const v0 = await page.evaluate(id => giftList().inList.find(x => x.c.id === id).qta.vino, id);
  await page.click(`.gift-table [data-gift-q="${id}|vino|1"]`);
  await page.waitForFunction(([y, id, v]) => ((((window.__fake.docs('regali').find(d => d.id === y) || {}).qta || {})[id]) || {}).vino === v + 1, [y, id, v0]);
  await page.waitForFunction(() => /1 in più di quelle che hai/.test(document.getElementById('main').innerText), null, { timeout: 3000 }).catch(() => {});
  expect(/1 in più di quelle che hai/.test(await page.evaluate(() => document.getElementById('main').innerText)), 'avviso di scorte superate assente');
  await page.evaluate(() => { giftTab = 'lista'; });
});

await test('scheda progetto: figure coinvolte anche in alto', async () => {
  await show_(page, 'projectDetail', "selectedProjectId='p1'");
  const st = await page.evaluate(() => { const box = document.querySelector('.proj-head .proj-head-people'); const p = projects.find(x => x.id === 'p1'); const names = (p.partecipanti || []).map(x => contacts.find(c => c.id === x.contactId)).filter(Boolean).map(fullName); return { ok: !!box && names.every(n => box.innerText.includes(n)), n: names.length, txt: box ? box.innerText : '' }; });
  expect(st.ok && st.n > 0, 'figure in alto: ' + JSON.stringify(st));
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'progetto-testata.png') });
});

await test('studi sul territorio: nome e cognome dal nome dello studio, per i vecchi con conferma', async () => {
  const nc = await page.evaluate(() => { const c = prosContact({ id: 'x', nome: 'Emanuela Casotti Architetto', telefono: '012 51893055' }, ''); const t = prosContact({ id: 'y', nome: 'X', titolareNome: 'Anna', titolareCognome: 'Neri', telefono: '011 1' }, ''); return [c.nome, c.cognome, c.azienda, t.nome, t.cognome]; });
  expect(nc.join('|') === 'Emanuela|Casotti|Emanuela Casotti Architetto|Anna|Neri', 'contatto nuovo: ' + nc.join('|'));
  await page.evaluate(() => Promise.all([
    db.collection('contacts').doc('web_n1').set({ nome: '', cognome: '', azienda: 'Emanuela Casotti Architetto', citta: 'Ivrea', tag: 'ricerca web' }),
    db.collection('contacts').doc('web_n2').set({ nome: '', cognome: '', azienda: 'Studio Tecnico Ing. Rossi Mario', citta: 'Torino', tag: 'ricerca web' }),
    db.collection('contacts').doc('web_n3').set({ nome: '', cognome: '', azienda: 'Tetrastudio architetti associati', citta: 'Torino', tag: 'ricerca web' }),
  ]));
  await page.waitForFunction(() => contacts.some(c => c.id === 'web_n3'));
  await show_(page, 'prospect');
  const rows = await page.evaluate(() => [...document.querySelectorAll('#pnCard [data-pn]')].map(r => r.dataset.pn + ':' + r.querySelector('[data-pn-nome]').value + ' ' + r.querySelector('[data-pn-cognome]').value));
  expect(rows.includes('web_n1:Emanuela Casotti') && rows.includes('web_n2:Mario Rossi') && !rows.some(r => r.startsWith('web_n3')), 'proposte: ' + rows.join(', '));
  expect(await page.evaluate(() => contacts.find(c => c.id === 'web_n1').nome) === '', 'il nome non deve cambiare prima della conferma');
  await page.fill('[data-pn="web_n2"] [data-pn-nome]', 'Mario Luigi');
  await page.click('[data-pn="web_n1"] [data-pn-skip]');
  await page.waitForFunction(() => contacts.find(c => c.id === 'web_n1').nomeVerificato === 'no');
  await settle(page);
  await page.fill('[data-pn="web_n2"] [data-pn-nome]', 'Mario Luigi');
  await page.click('#pnGo');
  await page.waitForFunction(() => contacts.find(c => c.id === 'web_n2').nomeVerificato === 'si');
  const st = await page.evaluate(() => ['web_n1', 'web_n2'].map(id => { const c = contacts.find(x => x.id === id); return c.nome + '|' + c.cognome; }));
  expect(st[0] === '|' && st[1] === 'Mario Luigi|Rossi', 'dopo la conferma: ' + st.join(', '));
  await page.evaluate(() => Promise.all(['web_n1', 'web_n2', 'web_n3'].map(id => db.collection('contacts').doc(id).delete())));
});

await test('studi sul territorio: confronto con la rubrica, contatti con follow-up, non interessa', async () => {
  await page.evaluate(() => {
    contactsFresh = false;   // come con la copia sul dispositivo: i contatti si rileggono dal server prima di importare
    window.__fake.put('prospetti', 'pA', { id: 'pA', nome: 'Studio Rossi Architetti Associati', tipo: 'architettura', via: 'Via Roma 1', comune: 'Torino', provincia: 'TO', telefono: '+39 333 123 4567', email: '', sito: '', fonte: 'https://esempio.it/a', stato: 'nuovo' });
    window.__fake.put('prospetti', 'pB', { id: 'pB', nome: 'Ingegneria Collina Srl', tipo: 'ingegneria', via: 'Corso Francia 10', comune: 'Rivoli', provincia: 'TO', telefono: '011 555 1234', email: 'info@ingcollina.it', sito: 'https://www.ingcollina.it', fonte: 'https://www.ingcollina.it/contatti', stato: 'nuovo' });
    window.__fake.put('prospetti', 'pC', { id: 'pC', nome: 'Studio Senza Numero', tipo: 'termotecnica', via: '', comune: 'Pinerolo', provincia: 'TO', telefono: '', email: '', sito: '', fonte: 'https://esempio.it/c', stato: 'nuovo' });
  });
  await page.waitForFunction(() => ['pA', 'pB', 'pC'].every(id => (window.__fake.docs('prospetti').find(p => p.id === id) || {}).stato !== 'nuovo'));
  const st = await page.evaluate(() => Object.fromEntries(window.__fake.docs('prospetti').filter(p => ['pA', 'pB', 'pC'].includes(p.id)).map(p => [p.id, p.stato + '|' + (p.contactId || '')])));
  expect(st.pA === 'inRubrica|c1' && st.pB === 'importato|web_pB' && st.pC === 'senzaTel|', 'stati: ' + JSON.stringify(st));
  const c = await page.evaluate(() => window.__fake.docs('contacts').find(x => x.id === 'web_pB'));
  const wd = new Date(c.followUp.slice(0, 10) + 'T12:00:00').getDay();
  expect(c.azienda === 'Ingegneria Collina Srl' && c.professione === 'Ingegnere' && c.tag === 'ricerca web' && c.followUp > daysAgo(0) && /T09:00$/.test(c.followUp) && wd !== 0 && wd !== 6, 'contatto: ' + JSON.stringify(c));
  // stesso giorno pieno (1 al giorno): il prossimo va al giorno lavorativo dopo
  await page.evaluate(() => { appSettings.prospezione = { perGiorno: 1 }; window.__fake.put('prospetti', 'pD', { id: 'pD', nome: 'Studio Dora', tipo: 'architettura', via: '', comune: 'Settimo Torinese', provincia: 'TO', telefono: '011 777 8888', email: '', sito: '', fonte: '', stato: 'nuovo' }); });
  await page.waitForFunction(() => (window.__fake.docs('prospetti').find(p => p.id === 'pD') || {}).stato === 'importato');
  const fu = await page.evaluate(() => [window.__fake.docs('contacts').find(x => x.id === 'web_pB').followUp, window.__fake.docs('contacts').find(x => x.id === 'web_pD').followUp]);
  expect(fu[1].slice(0, 10) > fu[0].slice(0, 10), 'secondo follow-up nello stesso giorno: ' + fu.join(' '));
  // pagina: elenco, filtri, non interessa
  await show_(page, 'contactsList');
  await page.evaluate(() => document.getElementById('prosBtn').click());
  await settle(page);
  let txt = await page.textContent('#prosList');
  expect(txt.includes('Ingegneria Collina Srl') && txt.includes('da chiamare') && !txt.includes('Studio Senza Numero'), 'aggiunti: ' + txt.slice(0, 300));
  await page.click('[data-pros-filter="inRubrica"]');
  expect((await page.textContent('#prosList')).includes('già in rubrica: Rossi Mario'), 'già in rubrica');
  await page.click('[data-pros-filter="importato"]');
  // in Mai incontrati il filtro "Mai telefonati" e la ricerca per tag li ritrovano
  await show_(page, 'noMeet', "nmFilter='noCall'; nmQ='ricerca web'");
  expect((await page.textContent('#nmList')).includes('Ingegneria Collina Srl') && !(await page.textContent('#nmList')).includes('Rossi Mario'), 'mai telefonati: ' + (await page.textContent('#nmList')).slice(0, 300));
  await show_(page, 'prospect', "nmFilter='noPres'; nmQ=''");
  await page.click('[data-pros-no="pB"]');
  await page.waitForFunction(() => (window.__fake.docs('prospetti').find(p => p.id === 'pB') || {}).stato === 'scartato' && (window.__fake.docs('contacts').find(x => x.id === 'web_pB') || {}).spento);
  // nuova ricerca: documento "avviata" e chiamata alla function
  await page.evaluate(() => { prosForm.provincia = 'CN'; prosForm.comune = 'Alba'; });
  await show_(page, 'prospect');
  await page.click('#prosGoBtn');
  await page.waitForFunction(() => window.__fake.docs('prospezioni').some(r => r.provincia === 'CN' && r.comune === 'Alba' && r.stato === 'avviata'));
  expect(window_prospectCalls.some(b => b.provincia === 'CN' && b.comune === 'Alba' && b.tipi.length === 3 && b.runId), 'function non chiamata: ' + JSON.stringify(window_prospectCalls));
  await page.evaluate(() => {
    ['pA', 'pB', 'pC', 'pD'].forEach(id => db.collection('prospetti').doc(id).delete());
    ['web_pB', 'web_pD'].forEach(id => db.collection('contacts').doc(id).delete());
    window.__fake.docs('prospezioni').forEach(r => db.collection('prospezioni').doc(r.id).delete());
    appSettings.prospezione = undefined; prosForm = { provincia: 'TO', comune: '', tipi: ['architettura', 'ingegneria', 'termotecnica'] }; prosFilter = 'importato';
  });
  await show_(page, 'agenda');
});

await test('mai incontrati: elenco, filtri, mail di presentazione a tutti in Ccn', async () => {
  await page.evaluate(d => {
    window.__fake.put('contacts', 'nm1', { nome: 'Anna', cognome: 'Zeta', professione: 'Architetto', email: 'anna@zeta.it' });
    window.__fake.put('contacts', 'nm2', { nome: 'Bruno', cognome: 'Zorzi', professione: 'Ingegnere', email: 'bruno@zorzi.it' });
    window.__fake.put('contacts', 'nm3', { nome: 'Carlo', cognome: 'Zanna', professione: 'Geometra' });
    window.__fake.put('calls', 'nmk1', { contactId: 'nm1', data: d, esito: 'Da richiamare', note: '', createdAt: 1 });
  }, daysAgo(10));
  await page.waitForFunction(() => contacts.some(c => c.id === 'nm3') && calls.some(k => k.id === 'nmk1'));
  const ids = await page.evaluate(() => neverMet().map(c => c.id));
  expect(['nm1', 'nm2', 'nm3'].every(i => ids.includes(i)) && !ids.includes('c2'), 'mai incontrati: ' + ids.join(','));
  await show_(page, 'contactsList');
  expect((await page.textContent('#noMeetBtn')).includes('Mai incontrati'), 'pulsante in Contatti');
  await page.evaluate(() => document.getElementById('noMeetBtn').click());
  await settle(page);
  let txt = await page.textContent('#nmList');
  expect(txt.includes('Zeta Anna') || txt.includes('Anna Zeta'), 'Anna non in elenco: ' + txt.slice(0, 200));
  expect(!txt.includes('Zanna'), 'senza email non va tra "presentazione mai mandata"');
  expect(txt.includes('ultima telefonata'), 'ultima telefonata non mostrata');
  await page.click('[data-nm-filter="all"]');
  expect((await page.textContent('#nmList')).includes('senza email'), 'in Tutti compare anche chi non ha email');
  await page.click('[data-nm-filter="noPres"]');
  await page.fill('#nmSearch', 'Z');
  const [pop] = await Promise.all([page.waitForEvent('popup'), page.click('[data-nm-group="0"]')]);
  const u = new URL(pop.url());
  const bcc = u.searchParams.get('bcc') || '';
  expect(u.hostname === 'outlook.office.com' && bcc.includes('anna@zeta.it') && bcc.includes('bruno@zorzi.it') && !u.searchParams.get('to'), 'Ccn: ' + pop.url());
  await pop.close();
  // aperta e chiusa senza inviare: "No" non segna niente
  expect(!(await page.evaluate(() => window.__fake.docs('calls').some(m => ['nm1', 'nm2'].includes(m.contactId) && m.sottotipo === 'presentazione'))), 'segnati prima della conferma');
  await page.click('#nmPendNo');
  expect(!(await page.$('#nmPendYes')), 'conferma ancora aperta');
  // con l'app di posta: mailto: con gli indirizzi in Ccn separati da ;
  await page.evaluate(() => { appSettings.mailPres = { ...appSettings.mailPres, app: 'app' }; window.__mailto = []; mailGo = u => window.__mailto.push(u); });
  await page.click('[data-nm-group="0"]');
  const mt = await page.evaluate(() => window.__mailto[0] || '');
  expect(/^mailto:\?bcc=[^&]*anna%40zeta\.it;[^&]*bruno%40zorzi\.it|^mailto:\?bcc=[^&]*bruno%40zorzi\.it;[^&]*anna%40zeta\.it/.test(mt) && mt.includes('&subject=SCH%C3%96CK'), 'Ccn con l\'app: ' + mt);
  await page.click('#nmPendYes');
  await page.waitForFunction(() => ['nm1', 'nm2'].every(id => window.__fake.docs('calls').some(m => m.contactId === id && m.sottotipo === 'presentazione')));
  await settle(page);
  txt = await page.textContent('#nmList');
  expect(!txt.includes('Zeta') && !txt.includes('Zorzi'), 'dopo la mail restano tra "mai mandata": ' + txt.slice(0, 200));
  await page.click('[data-nm-filter="email"]');
  expect((await page.textContent('#nmList')).includes('presentazione mandata il'), 'data della presentazione non mostrata');
  // segnate per sbaglio: "Togli le segnature" del blocco
  await page.click('[data-nm-undo="0"]');
  await page.click('[data-nm-undo-yes="0"]');
  await page.waitForFunction(() => !window.__fake.docs('calls').some(m => ['nm1', 'nm2'].includes(m.contactId) && m.sottotipo === 'presentazione'));
  await page.click('[data-nm-filter="noPres"]');
  expect((await page.textContent('#nmList')).includes('Zorzi'), 'dopo "Togli" non torna tra mai mandata');
  // tolto a mano dall'elenco e poi rimesso
  await page.click('[data-nm-excl="nm2"]');
  await page.waitForFunction(() => !neverMet().some(c => c.id === 'nm2'));
  await settle(page);
  expect(!(await page.textContent('#nmList')).includes('Zorzi'), 'tolto dall\'elenco ma ancora presente');
  await page.click('[data-nm-filter="excl"]');
  expect((await page.textContent('#nmList')).includes('Zorzi'), 'non compare tra i tolti');
  await page.click('[data-nm-back="nm2"]');
  await page.waitForFunction(() => neverMet().some(c => c.id === 'nm2'));
  await page.click('[data-nm-filter="noPres"]');
  expect((await page.textContent('#nmList')).includes('Zorzi'), 'rimesso ma non torna in elenco');
  await page.evaluate(() => {
    window.__fake.docs('calls').filter(m => ['nm1', 'nm2', 'nm3'].includes(m.contactId)).forEach(m => db.collection('calls').doc(m.id).delete());
    ['nm1', 'nm2', 'nm3'].forEach(id => db.collection('contacts').doc(id).delete());
    nmQ = ''; nmFilter = 'noPres';
  });
  await show_(page, 'agenda');
});

await test('cantieri segnalati: nuovo dal cliente, ricontatto in Oggi, sentito, diventato progetto', async () => {
  const seg = id => page.evaluate(id => window.__fake.docs('segnalazioni').find(d => d.id === id), id);
  // nuovo: il ricontatto si propone dall'inizio del mese del progetto pronto
  await page.evaluate(d => window.__fake.put('calls', 'mseg', { tipo: 'incontro', contactId: 'c4', data: d, ora: '10:00', note: 'Accenna una palazzina a Chieri', createdAt: 1 }), daysAgo(5));
  await page.waitForFunction(() => calls.some(k => k.id === 'mseg'));
  await show_(page, 'segnalati', 'segEdit=null; segAct=null');
  await page.click('#segNewBtn');
  await page.fill('#segWho', 'Verdi Paolo');
  // data e note dell'ultimo incontro proposte
  const lastM = await page.evaluate(() => segMeetInfo('c4'));
  expect(lastM && await page.inputValue('#segIl') === lastM.date && (await page.textContent('#segMeetBox')).includes(lastM.note.slice(0, 20)), 'ultimo incontro non proposto: ' + await page.inputValue('#segIl') + ' ' + await page.textContent('#segMeetBox'));
  await page.fill('#segTitolo', 'Palazzina 8 alloggi');
  await page.fill('#segCitta', 'Chieri');
  const pronto = await page.evaluate(() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + 3); return isoDay(d).slice(0, 7); });
  await page.fill('#segPronto', pronto); await page.dispatchEvent('#segPronto', 'change');
  expect(await page.inputValue('#segNext') === pronto + '-01', 'ricontatto proposto: ' + await page.inputValue('#segNext'));
  await page.fill('#segNote', 'parte in primavera');
  await page.click('#segSaveBtn');
  await page.waitForFunction(() => window.__fake.docs('segnalazioni').some(d => d.contactId === 'c4'));
  const nid = await page.evaluate(() => window.__fake.docs('segnalazioni').find(d => d.contactId === 'c4').id);
  expect((await seg(nid)).ricontattaIl === pronto + '-01' && (await seg(nid)).stato === 'aperta' && !!(await seg(nid)).incontroId, 'salvato male: ' + JSON.stringify(await seg(nid)));
  // dalla registrazione dell'incontro: quello che si scrive resta anche se, con il fuoco fuori dai campi, arriva un
  // aggiornamento da un altro dispositivo o finisce il ricalcolo di un giro dei regali lanciato da un'altra pagina
  await show_(page, 'regali', "giftTab='giri'; window.__giroExclude = giroExclude; giroExclude = () => new Promise(r => { window.__giroFine = r; }); ");
  await page.evaluate(() => { document.getElementById('main').insertAdjacentHTML('beforeend', '<button id="giroProva" data-giro-out="x">prova</button>'); document.getElementById('giroProva').click(); });
  await show_(page, 'detail', "selectedId='c3'; actPrefill=null; actFormFor='c3'; actFormType='incontro'");
  await page.click('[data-seg-meet-add="call"]');
  await page.fill('#callSegRows .sm-titolo', 'Capannone con uffici');
  await page.fill('#callSegRows .sm-citta', 'Rivoli');
  await page.fill('#callMeetNote', 'incontro in studio');
  await page.evaluate(() => { document.activeElement.blur(); window.__giroFine(); giroExclude = window.__giroExclude; giftTab = 'lista'; window.__fake.put('contacts', 'altrodisp', { nome: 'Altro', cognome: 'Dispositivo' }); });
  await page.waitForFunction(() => contacts.some(c => c.id === 'altrodisp'));
  await page.evaluate(() => { db.collection('contacts').doc('altrodisp').delete(); window.__fake.ackDelay = 60; });   // e il server conferma dopo, come Firestore vero
  await page.waitForFunction(() => !contacts.some(c => c.id === 'altrodisp'));
  expect(await page.inputValue('#callSegRows .sm-titolo').catch(() => null) === 'Capannone con uffici' && await page.inputValue('#callMeetNote') === 'incontro in studio', 'il modulo dell\'incontro si svuota mentre si scrive');
  await page.click('#saveCallBtn');
  await page.waitForFunction(() => window.__fake.docs('segnalazioni').some(d => d.titolo === 'Capannone con uffici' && d.contactId === 'c3' && d.incontroId));
  await page.waitForFunction(() => view === 'detail' && !document.querySelector('#callSegRows .seg-meet-row'));   // salvato: modulo vuoto
  await page.evaluate(() => { window.__fake.ackDelay = 0; });
  const fromMeet = await page.evaluate(() => window.__fake.docs('segnalazioni').find(d => d.titolo === 'Capannone con uffici'));
  expect(fromMeet.il === daysAgo(0) && fromMeet.ricontattaIl > daysAgo(-20) && (await page.evaluate(id => (window.__fake.docs('calls').find(k => k.id === id) || {}).tipo, fromMeet.incontroId)) === 'incontro', 'segnalazione dall\'incontro: ' + JSON.stringify(fromMeet));
  await show_(page, 'detail', `tableDetailCallId='${fromMeet.incontroId}'`);
  expect(/Capannone con uffici/.test(await page.textContent('#segMeetCard')), 'manca nella scheda dell\'incontro');
  await page.evaluate(([id, mid]) => { tableDetailCallId = null; return Promise.all([db.collection('segnalazioni').doc(id).delete(), db.collection('calls').doc(mid).delete(), db.collection('calls').doc('mseg').delete()]); }, [fromMeet.id, fromMeet.incontroId]);
  // nella scheda del contatto
  await show_(page, 'detail', "selectedId='c4'");
  expect(/Palazzina 8 alloggi/.test(await page.textContent('#segCard')), 'manca nella scheda del contatto');
  // in Oggi quando arriva la data: "Sentito" sposta il ricontatto
  await page.evaluate(d => window.__fake.put('segnalazioni', 'sdue', { contactId: 'c3', il: d, titolo: 'Villetta con balconi', citta: 'Torino', stato: 'aperta', storia: [], ricontattaIl: d, createdAt: 1 }), daysAgo(1));
  await page.waitForFunction(() => segnalazioni.some(s => s.id === 'sdue'));
  let txt = await show_(page, 'agenda', 'segAct=null');
  expect(/Cantieri segnalati da risentire \(1\)[\s\S]*Villetta con balconi/.test(txt), 'non compare in Oggi:\n' + txt.slice(0, 1500));
  await page.click('[data-seg-act="sdue|sentito"]');
  await page.fill('[data-seg-form="sdue"] .seg-nota', 'progetto a febbraio');
  await page.click('[data-seg-form="sdue"] [data-seg-plus="2"]');
  await page.click('[data-seg-save-act="sdue"]');
  await page.waitForFunction(() => ((window.__fake.docs('segnalazioni').find(d => d.id === 'sdue') || {}).storia || []).length === 1);
  expect((await seg('sdue')).ricontattaIl > daysAgo(-50), 'ricontatto non spostato di due mesi: ' + (await seg('sdue')).ricontattaIl);
  await page.evaluate(() => renderMain());
  expect(!/Cantieri segnalati da risentire/.test(await page.evaluate(() => document.getElementById('main').innerText)), 'dopo "Sentito" deve uscire da Oggi');
  // diventato progetto: il modulo del progetto si apre precompilato e chiude la segnalazione
  await show_(page, 'segnalati', 'segAct=null; segFilter="aperta"');
  await page.click(`[data-seg-act="${nid}|progetto"]`);
  await page.click(`[data-seg-newproj="${nid}"]`);
  expect(await page.inputValue('#fPCitta') === 'Chieri' && await page.inputValue('#fPNome') === 'Palazzina 8 alloggi', 'modulo del progetto non precompilato');
  await page.fill('#fPCodice', '4999001');
  await page.selectOption('#fPParts .part-role', 'Impresa esecutrice');
  await page.click('#saveProjectBtn');
  await page.waitForFunction(id => (window.__fake.docs('segnalazioni').find(d => d.id === id) || {}).stato === 'progetto', nid);
  const pid = (await seg(nid)).projectId;
  expect(await page.evaluate(pid => !!window.__fake.docs('projects').find(p => p.id === pid && p.codice === '4999001'), pid), 'progetto non creato o non collegato');
  // Excel dell'elenco mostrato
  await show_(page, 'segnalati', "segAct=null; segEdit=null; segFilter='tutti'; segQ=''");
  const [sdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#segXlsBtn')]);
  expect(/^Cantieri segnalati \d{4}-\d{2}-\d{2}\.xlsx$/.test(sdl.suggestedFilename()), 'file: ' + sdl.suggestedFilename());
  await page.evaluate(([nid, pid]) => Promise.all([db.collection('segnalazioni').doc(nid).delete(), db.collection('segnalazioni').doc('sdue').delete(), db.collection('projects').doc(pid).delete()]), [nid, pid]);
});

await test('rete di collaborazioni: commesse, portale, collegamento a mano, opportunità', async () => {
  await page.evaluate(() => window.__fake.put('portale', 'psnet', { pid: '9000077', stato: 'seguito', seguitoIl: 1, aggiornatoIl: 1, dati: {
    id: '9000077', titolo: 'Residenza Collina', comune: 'Pino Torinese', nuovaCostruzione: true, fase: 'Progettazione', unita: 12, soggetti: [
      { ruolo: 'Progettazione architettonica', nome: 'Studio Rossi', altro: [], tel: [], email: ['mario@studiorossi.it'], via: '', citta: 'Torino', web: '' },
      { ruolo: 'Progettazione strutturale', nome: 'Studio Nuovo Srl', altro: [], tel: ['011 9999999'], email: ['info@studionuovo.it'], via: '', citta: 'Chieri', web: '' },
      { ruolo: 'Committente', nome: 'Immobiliare Collina Spa', altro: [], tel: [], email: [], via: '', citta: '', web: '' } ] } }));
  await page.waitForFunction(() => portalSaved.has('9000077'));
  // scheda contatto: collaborazioni dalla commessa e collegamento a mano
  await show_(page, 'detail', "selectedId='c1'; collabAdd=null");
  let card = await page.textContent('#collabCard');
  expect(/Collaborazioni/.test(card) && card.includes('Studio Nuovo Srl') && /1 cantiere del portale/.test(card), 'collaborazioni dalla scheda del portale mancanti:\n' + card);
  await page.click('#collabAddBtn');
  await page.fill('#collabWho', 'Verdi Paolo');
  await page.fill('#collabNote', 'impresa di fiducia');
  await page.click('#collabSaveBtn');
  await page.waitForFunction(() => window.__fake.docs('collegamenti').some(l => l.a === 'c1' && l.b === 'c4' && l.nota === 'impresa di fiducia'));
  await page.waitForFunction(() => /impresa di fiducia/.test((document.getElementById('collabCard') || {}).textContent || ''));
  // pagina Rete: Studio Nuovo e' un'opportunita' tramite Studio Rossi; il committente non conta
  let txt = await show_(page, 'rete', 'reteFocus=null; reteQ=""');
  expect(/Opportunità[\s\S]*Studio Nuovo Srl[\s\S]*tramite Studio Rossi/.test(txt), 'opportunità mancante:\n' + txt.slice(0, 1200));
  expect(!txt.includes('Immobiliare Collina'), 'i committenti non devono entrare nella rete');
  await page.click('#main .card:not(#reteGraphCard) [data-net-focus="x:studio nuovo"]');
  txt = await page.evaluate(() => document.getElementById('main').innerText);
  expect(/Studio Nuovo Srl[\s\S]*nuovo[\s\S]*Chieri[\s\S]*Collegato con[\s\S]*Studio Rossi/.test(txt), 'scheda del punto nella rete:\n' + txt.slice(0, 1500));
  // nome di chi non e' in rubrica -> cantieri del portale in cui compare
  await page.click('.net-focus h3 [data-net-node="x:studio nuovo"]');
  let st = await page.evaluate(() => ({ view, portalTab, q: portalFilters.q, txt: document.getElementById('main').innerText }));
  expect(st.view === 'portal' && st.portalTab === 'seguiti' && st.q === 'Studio Nuovo Srl' && st.txt.includes('Residenza Collina'), 'dal nome al portale: ' + JSON.stringify({ ...st, txt: st.txt.slice(0, 300) }));
  // nome in rubrica -> anagrafica
  await show_(page, 'rete', "reteFocus='x:studio nuovo'");
  await page.click('.net-focus .net-row [data-net-node^="s:studio rossi"]');
  st = await page.evaluate(() => ({ view, selectedId }));
  expect(st.view === 'detail' && ['c1', 'c3'].includes(st.selectedId), 'dal nome all\'anagrafica: ' + JSON.stringify(st));
  await show_(page, 'rete', "reteFocus=null");
  // mappa: disegnata, un clic su un punto lo apre
  expect(await page.evaluate(() => netName('Amato Costruzioni S.r.l.') === netName('amato costruzioni') && netName('Edil Srl') === 'edil'), 'forma societaria nei nomi della rete');
  await page.evaluate(() => { reteFocus = null; renderMain(); });
  await page.waitForFunction(() => document.querySelector('#reteGraph canvas') && reteSim, null, { timeout: 20000 });
  await page.waitForFunction(() => reteSim.alpha() < 0.02, null, { timeout: 20000 }).catch(() => {});
  const pt = await page.evaluate(() => { const d = reteSim.nodes().find(n => n.key === 'x:studio nuovo') || reteSim.nodes()[0]; document.getElementById('reteGraph').scrollIntoView({ block: 'center' }); const r = document.querySelector('#reteGraph canvas').getBoundingClientRect(); return { key: d.key, x: r.left + d.x, y: r.top + d.y, n: reteSim.nodes().length }; });
  expect(pt.n >= 2, 'mappa vuota');
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(k => reteFocus === k, pt.key, { timeout: 5000 }).catch(() => {});
  expect(await page.evaluate(() => reteFocus) === pt.key, 'clic sul punto della mappa: ' + await page.evaluate(() => reteFocus) + ' invece di ' + pt.key);
  if (shotsDir) { await page.waitForTimeout(1500); await (await page.$('#reteGraphCard')).screenshot({ path: path.join(shotsDir, 'rete-mappa.png') }); }
  // punto in rubrica sulla mappa -> anagrafica con le collaborazioni
  await page.waitForFunction(() => document.querySelector('#reteGraph canvas') && reteSim && reteSim.nodes().some(n => n.n.members.length), null, { timeout: 20000 });
  await page.waitForFunction(() => reteSim.alpha() < 0.02, null, { timeout: 20000 }).catch(() => {});
  const pm = await page.evaluate(() => { const d = reteSim.nodes().find(n => n.n.members.length); document.getElementById('reteGraph').scrollIntoView({ block: 'center' }); const r = document.querySelector('#reteGraph canvas').getBoundingClientRect(); return { x: r.left + d.x, y: r.top + d.y, ids: d.n.members.map(m => m.id) }; });
  await page.mouse.click(pm.x, pm.y);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => view) === 'rete', 'il primo tocco deve solo aprire il punto nella rete');
  await page.waitForFunction(() => document.querySelector('#reteGraph canvas') && reteSim, null, { timeout: 20000 });
  await page.waitForFunction(() => reteSim.alpha() < 0.02, null, { timeout: 20000 }).catch(() => {});
  const pm2 = await page.evaluate(() => { const d = reteSim.nodes().find(n => n.key === reteFocus); document.getElementById('reteGraph').scrollIntoView({ block: 'center' }); const r = document.querySelector('#reteGraph canvas').getBoundingClientRect(); return { x: r.left + d.x, y: r.top + d.y }; });
  await page.mouse.click(pm2.x, pm2.y);
  await page.waitForFunction(() => view === 'detail', null, { timeout: 5000 }).catch(() => {});
  const sd = await page.evaluate(() => ({ view, selectedId, card: !!document.getElementById('collabCard') }));
  expect(sd.view === 'detail' && pm.ids.includes(sd.selectedId) && sd.card, 'clic su un punto in rubrica: ' + JSON.stringify(sd));
  await show_(page, 'rete', "reteFocus=null");
  // ricerca
  await page.fill('#reteQ', 'verdi');
  await page.waitForTimeout(400);
  expect(/Verdi Paolo/.test(await page.evaluate(() => document.getElementById('main').innerText)), 'ricerca nella rete');
  // togli il collegamento a mano
  await show_(page, 'detail', "selectedId='c1'");
  await page.click('#collabCard [data-collab-del]');
  await page.click('#collabCard [data-collab-del-yes]');
  await page.waitForFunction(() => !window.__fake.docs('collegamenti').length);
});

// Contenitori: archivio nuovo, schermo largo
await ctx.close();
({ ctx, page } = await openApp());
// ---------- Contenitori ----------
// Fattura finta con la stessa forma del PDF vero; nomi e importi sono inventati (repository pubblico).
function fakeInvoicePdf({ num = 'X 1/26', data = '01/12/2026', mese = 'Novembre', tot = '2.002,00', ena = '-170,00', net = '1.832,00' } = {}) {
  const lines = ['FATTURA', `nr. ${num} del ${data}`, 'FORNITORE CLIENTE', `1 Provvigioni mese di ${mese} come da contratto`, 'Ritenuta previdenziale \\(ENASARCO\\), Aliquota ritenuta 8.50% su 100%',
    'Importo 2,00 : Imposta di bollo assolta in modo virtuale', `Totale documento ${tot}`, `Ritenuta previdenziale \\(ENASARCO\\) ${ena}`, `Netto a pagare ${net}`];
  const st = 'BT /F1 12 Tf 14 TL 50 700 Td ' + lines.map(x => `(${x}) Tj T*`).join(' ') + ' ET';
  const obj = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${st.length}>>stream\n${st}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let p = '%PDF-1.4\n'; const off = [];
  obj.forEach((x, i) => { off.push(p.length); p += `${i + 1} 0 obj${x}endobj\n`; });
  const xr = p.length;
  return p + 'xref\n0 6\n0000000000 65535 f \n' + off.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`;
}
// Estratto conto inventato (ING): due bollette della luce abbinate, una no; una retta pagata due volte; un rimborso INPS
// per una sola delle due rette; un bonifico stornato. Il "+" degli accrediti e' quello di ctnColonne.
const EC_RIGHE = ['ESTRATTO CONTO CONTO CORRENTE PROVA', 'N. di conto 0009999', 'Estratto conto Trimestrale al 31/12/2026', 'LISTA MOVIMENTI', 'DATA', 'DATA VALUTA USCITE ENTRATE DESCRIZIONE', 'OPERAZIONE',
  '30/09/2026 +2.000,00 € SALDO INIZIALE',
  '08/10/2026 08/10/2026 40,00 € ADDEBITO DIRETTO - ADDEBITO SDD CORE', 'IMP. 40 CREDITOR ID. IBAN LUCE PROVA S P A ID MANDATO X1 DEBITORE', 'MARIO PROVA RIF. FATTURA',
  '09/11/2026 09/11/2026 42,00 € ADDEBITO DIRETTO - ADDEBITO SDD CORE', 'IMP. 42 CREDITOR ID. IBAN LUCE PROVA S P A ID MANDATO X1',
  'ING BANK N.V. Milan Branch sede legale', 'numero di iscrizione al registro', 'DATA', 'DATA VALUTA USCITE ENTRATE DESCRIZIONE', 'OPERAZIONE',
  '15/11/2026 15/11/2026 500,00 € BONIFICO IN USCITA - BONIFICO DA VOI', 'DISPOSTO N. 1 A FAVORE DI ASILO PROVA IBAN BENEFICIARIO X', 'NOTE: RETTA OTTOBRE 2026 - FIGLIO A',
  '15/11/2026 15/11/2026 500,00 € BONIFICO IN USCITA - BONIFICO DA VOI', 'DISPOSTO N. 2 A FAVORE DI ASILO PROVA IBAN BENEFICIARIO X', 'NOTE: RETTA OTTOBRE 2026 - FIGLIO A',
  '16/11/2026 16/11/2026 500,00 € BONIFICO IN USCITA - BONIFICO DA VOI', 'DISPOSTO N. 3 A FAVORE DI ASILO PROVA IBAN BENEFICIARIO X', 'NOTE: RETTA OTTOBRE 2026 - FIGLIO B',
  '01/12/2026 01/12/2026 +327,27 € ACCREDITO BONIFICO - BONIFICO N. 9', 'ANAGRAFICA ORDINANTE INPS NOTE: OTTOBRE 2026 N 1',
  '10/12/2026 10/12/2026 45,00 € ADDEBITO DIRETTO - ADDEBITO SDD CORE', 'IMP. 45 CREDITOR ID. IBAN LUCE PROVA SPA ID MANDATO X1',
  '12/12/2026 12/12/2026 100,00 € BONIFICO IN USCITA - BONIFICO DA VOI', 'DISPOSTO N. 4 A FAVORE DI NEGOZIO PROVA IBAN BENEFICIARIO X',
  '13/12/2026 13/12/2026 +100,00 € STORNO SCRITTURA',
  '31/12/2026 +700,27 € SALDO FINALE', 'Riepilogo', '31/12/2026 31/12/2026 1,00 € RIGA DOPO IL SALDO'];
const ctnDrop = (page, name, body) => page.evaluate(([name, body]) => {
  const dt = new DataTransfer(); dt.items.add(new File([body], name));
  document.querySelector('[data-ctn-drop]').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
}, [name, body]);
const ctnDoc = (page, id) => page.evaluate(id => window.__fake.docs('contenitori').find(d => d.id === id), id);
const ctnTxt = page => page.evaluate(() => document.getElementById('ctnRoot').innerText);

await test('contenitori: calcoli di contributi, imposta, scadenze e saldi', async () => {
  const r = await page.evaluate(() => {
    const f = (mese, lordo = 2002, enasarco = 170, bollo = 2) => ({ id: mese, lordo, enasarco, bollo, netto: round2(lordo - enasarco) });
    const st = (o = {}) => ({ imp: { ...CTN_DEF }, contenitori: [...CTN_BASE, { id: 'x', nome: 'X', tipo: 'fisso', importo: 50, saldoIniziale: 0 }], casa: { anni: [], totali: {}, voci: [], modifiche: {} }, mesi: [], scadenze: [], movimenti: [], versato: {}, incassi: {}, ...o });
    const mese = (m, o = {}) => ({ mese: m, fatture: [f(m)], ...o }), q = (s, k = 0) => Object.fromEntries(ctnCalc(s).mesi[k].righe.map(x => [x.c.id, x.quota]));
    const scad = (id, data, importo, contenitore = 'inps', o = {}) => ({ id, data, importo, contenitore, ...o });
    const rid = st(); rid.imp.riduzione = 35;
    const due = [scad('a', '2027-02-16', 1000), scad('b', '2027-06-30', 4000)];
    let saldo = 0, feb = 0; for (const m of ['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05']) { if (m === '2027-02') feb = saldo; saldo += ctnFabbisogno(st({ scadenze: due }), 'inps', m, saldo).serve; }
    const chiuso = st({ mesi: [mese('2026-12', { confermato: 'x', quote: { inps: 111, x: 50 } })], movimenti: [{ contenitore: 'x', importo: -20 }], scadenze: [scad('p', '2026-11-16', 30, 'inps', { pagata: '2026-11-16' })] });
    // anno a meta': prima in Gestione Separata, da `commDal` ai Commercianti
    const passaggio = commDal => { const s = st({ versato: { 2024: { contributi: 3000, accInps: 1000, accTasse: 0, crediti: 100 } }, mesi: [
      { mese: '2024-04', fatture: [{ ...f('a', 10000, 0), competenza: '2024-03' }] }, { mese: '2024-09', fatture: [{ ...f('b', 20000, 1700), competenza: '2024-08' }] }] }); s.imp.commDal = commDal; return s; };
    const altalena = [{ ...f('2026-01', 6000, 510), mese: '2026-01' }, { ...f('2026-02', 1000, 85), mese: '2026-02' }], pm = ctnPerMese(altalena, CTN_DEF);
    return {
      fisso: round2(ctnInpsFisso(CTN_DEF)), ridotto: round2(ctnInpsFisso(rid.imp)), base: q(st({ mesi: [mese('2026-12')] })),
      rata: q(st({ mesi: [mese('2026-12')], scadenze: [scad('f', '2027-02-16', null, 'inps', { auto: true })] })),
      vuota: ctnFabbisogno(st({ scadenze: [scad('v', '2027-06-30', null)] }), 'inps', '2026-12', 0).serve,
      feb, saldo, chiuso: q(chiuso), saldi: ctnSaldi(chiuso),
      somma: [...pm.values()].reduce((s, x) => s + x.inps, 0), tot: ctnMaturato(altalena, CTN_DEF).inps,
      anno: ctnAnno(passaggio('2024-07'), 2024), soloGs: ctnAnno(passaggio('2099-01'), 2024), vuoto: ctnAnno(st(), 2024),
      daStima: ctnImporto({ id: 's_saldo-tasse-2025', importo: null }, passaggio('2024-07')), aMano: ctnImporto({ id: 's_saldo-tasse-2025', importo: 5 }, passaggio('2024-07')),
      storico: (() => { const s = st({ mesi: [mese('2026-11'), mese('2026-12')] }); s.imp.inizio = '2026-12'; return ctnCalc(s).mesi.map(m => [m.storico, m.acc > 100]); })(),
      date: ctnScadenzeAnno('2027').map(s => s.data),
      accantonato: (() => {
        const u = (data, genere, importo) => ({ data, genere, importo }), v = (voce, a, mesi) => ({ gruppo: 'G', voce, importi: { 2026: a }, ...(mesi ? { mesi: { 2026: mesi } } : {}) });
        // casa: 1200 l'anno senza tabella (100 al mese), 600 con la tabella doppia tutta a ottobre e novembre (150 e 450)
        const casa = { anni: ['2026'], totali: {}, modifiche: {}, lettoIl: '2026-12-11', voci: [v('a', 1200), v('b', 600, [0, 0, 0, 0, 0, 0, 0, 0, 0, 300, 900, 0])] };
        const s = st({ casa, mesi: [mese('2026-09'), mese('2026-11'), mese('2026-12')], uscite: [u('2026-11-16', 'f24', 300), u('2026-11-20', 'altro', 50), u('2026-09-01', 'incasso', -80)], scadenze: [scad('p', '2026-11-30', 40, 'inps', { pagata: '2026-11-29' })] });
        Object.assign(s.imp, { inizio: '2026-12', annoCasa: '2026', noleggio: 122 });
        return ctnAccantonato(s, ctnCalc(s).mesi).map(x => [x.mese.slice(5), x.inc, x.auto, x.casa, x.f24, x.acc, x.prog].join(' '));
      })(),
      f24: (() => {
        const righe = (inps, resto, rata = '0103', caus = 'PXXR 062025 122025') => ['Mod. F24', `4001 ${rata} 2025 100,00`, `TOTALE A 100,00 B + 100,00`, `1234 ${caus} ${inps}`, `TOTALE C ${inps} D + ${inps}`, 'TOTALE E F', 'SALDO FINALE', 'EURO + ' + resto];
        const a = ctnParseF24(righe('1.200,50', '1.300,50'), 'x.pdf'), b = ctnParseF24(righe('1.200,50', '1.300,50', '2027'), 'II RATA 20 AGOSTO.pdf'), c = ctnParseF24(['Mod. F24', '1234 CF 00000000000000001 01/2026 12/2026 1.000,10', 'TOTALE C 1.000,10 D + 1.000,10', 'EURO + 1.000,10'], 'x.pdf');
        const av = ctnParseAvviso(['1234 CF 00000000000000001 01/2026 12/2026 1.000,10 2\u00aaRATA 16/02/2027 10 NOME', '1234 CP 221 01/2026 12/2026 ACC. ACC. 30/11/2026']);
        let zero = ''; try { ctnParseF24(['EURO + 0,00'], 'x'); } catch (e) { zero = 'ok'; }
        const s = st({ scadenze: [scad('v', '2027-06-30', null), scad('w', '2027-05-17', null, 'inps', { auto: true }), scad('y', '2027-07-01', 500), scad('z', '2027-06-30', null, 'tasse')] });
        return [a.inps, a.tasse, a.rata, a.di, a.data, a.fisso, b.data.slice(5), b.di, c.fisso, c.tasse, av.length, av[0].inps, av[0].data, zero, ctnStimaVicina(s, 'inps', false, '2027-07-20').id, ctnStimaVicina(s, 'inps', true, '2027-06-30').id, ctnStimaVicina(s, 'inps', false, '2027-12-01'), ctnStessaScadenza(s, 'inps', '2027-07-03', 501).id, ctnStessaScadenza(s, 'inps', '2027-07-03', 510), ctnDataF24(st({ scadenze: [scad('s_saldo-inps-2027', '2027-07-20', null)] }), { rata: 3, di: 3, fisso: false }), ctnDataF24(s, { rata: 1, fisso: false }),
          ctnDateRate('2027-07-20', 3).join(' '), ctnDateRate('2027-06-30', 3).join(' ')].join('|');
      })(),
      rate: (() => { const s = st({ mesi: [mese('2026-12')] }); const tutto = ctnImporto({ id: 's_saldo-tasse-2027', importo: null }, s), terzo = ctnImporto({ id: 's_saldo-tasse-2027-r2', importo: null, rate: 3 }, s); return tutto > 0 && Math.abs(tutto - terzo * 3) < 0.02; })(),
      saltato: (() => {
        const due = [scad('a', '2027-02-16', 1000), scad('b', '2027-06-30', 4000)], quote = { inps: 0, tasse: 0, x: 0 };
        const s = st({ scadenze: due, mesi: [mese('2026-12', { confermato: 'x', saltato: true, quote }), mese('2027-01'), mese('2027-02')] }), c = ctnCalc(s).mesi;
        const v = (m, id) => m.righe.find(r => r.c.id === id).quota;
        const meta = st({ mesi: [mese('2026-06', { confermato: 'x', quote: { x: 20 } }), mese('2026-07', { confermato: 'x', quote: { x: 80 } }), mese('2026-08')] });
        return [c[0].saltato, c[0].acc, v(c[1], 'inps'), v(c[1], 'x'), v(c[2], 'x'), v(ctnCalc(meta).mesi[2], 'x')].join('|');
      })(),
      noleggio: (() => {
        const a = { ...f('2026-12'), competenza: '2026-11', enasarco: 100 }, n = (o, imp = {}) => { const s = st({ mesi: [mese('2026-12', { fatture: o })] }); Object.assign(s.imp, { noleggio: 122 }, imp); const m = ctnCalc(s).mesi[0]; return [m.noleggio, round2(m.netto - m.noleggio - m.acc - m.resta)]; };
        return [n([a]), n([a, { ...a }]), n([a, { ...a, competenza: '2026-12' }]), n([{ ...a, enasarco: 0 }]), n([a], { noleggio: 0 }), n([a], { inizio: '2027-01' })];
      })(),
      pross: (() => {
        const cur = todayISO().slice(0, 7), fa = c => st({ mesi: [{ mese: cur, fatture: [{ ...f(cur), competenza: c }] }] }), s = fa(ymAdd(cur, -1)), p = ctnProssima(s);
        const ok = p.competenza === cur && p.mese === ymAdd(cur, 1) && p.lordo === round2(fattTotal(cur) + 2) && ctnProssima(fa(cur)) === null;
        s.incassi[cur] = cur; const p2 = ctnProssima(s), m = ctnCalc(s, [p2]).mesi;
        return ok && p2.mese === cur && m.length === 1 && m[0].netto === round2(1832 + p2.netto);
      })(),
    };
  });
  expect(r.fisso === 4611.64, 'INPS fisso 2026: ' + r.fisso);
  expect(r.ridotto === 3000.17, 'riduzione 35%: ' + r.ridotto);
  expect(r.base.inps === 384.3 && r.base.tasse === 105.04 && r.base.x === 50, 'quote del mese: ' + JSON.stringify(r.base));
  expect(r.rata.inps === 576.46, 'rata INPS divisa sui mesi: ' + JSON.stringify(r.rata));
  expect(r.vuota === 0, 'una scadenza senza importo non deve contare');
  expect(r.feb >= 999.99 && r.saldo >= 4999.99, 'accantonando si deve arrivare pronti: ' + r.feb + ' / ' + r.saldo);
  expect(r.chiuso.inps === 111 && r.chiuso.tasse === 0, 'il mese chiuso non si ricalcola: ' + JSON.stringify(r.chiuso));
  expect(r.saldi.inps === 81 && r.saldi.x === 30, 'saldi: ' + JSON.stringify(r.saldi));
  expect(r.somma >= r.tot - 0.01, 'mesi alti e bassi: ' + r.somma + ' < ' + r.tot);
  expect(Math.abs(r.anno.tasse - 2085) < 0.01 && r.anno['saldo-tasse'] === 3027.5 && r.anno['acconto-tasse'] === 1042.5, 'imposta: scala i contributi pagati: ' + JSON.stringify(r.anno));
  expect(r.anno['saldo-inps'] === 1716.47 && r.anno['acconto-inps'] === 366.71, 'INPS con passaggio ai Commercianti: ' + JSON.stringify(r.anno));
  expect(r.soloGs.ecc === 0 && r.soloGs['saldo-inps'] === 5788.63 && r.soloGs['acconto-inps'] === 1939.61, 'solo Gestione Separata: ' + JSON.stringify(r.soloGs));
  expect(r.vuoto === null && r.daStima === 3027.5 && r.aMano === 5, 'importo delle scadenze: ' + JSON.stringify([r.vuoto, r.daStima, r.aMano]));
  expect(JSON.stringify(r.storico) === '[[true,false],[false,true]]', 'mesi passati fuori dai contenitori: ' + JSON.stringify(r.storico));
  expect(r.pross, 'prossima fattura da Fatturazione');
  expect(r.f24 === '1200.5|100|1|3||false|08-20|0|true|0|1|1000.1|2027-02-16|ok|v|w||y||2027-09-16|2027-06-30|2027-07-20 2027-08-20 2027-09-16|2027-06-30 2027-07-16 2027-08-20', 'lettura F24: ' + r.f24);
  expect(r.rate, 'stima divisa in rate');
  expect(r.saltato === 'true|0|1000|54.17|54.17|50', 'mese saltato e recupero: ' + r.saltato);
  expect(r.accantonato.join('|') === '09 1752 122 100 0 1530 1530|10 0 0 250 0 -250 1280|11 1832 122 550 390 770 2050|12 1832 122 150 0 1560 3610', 'accantonato mese per mese: ' + r.accantonato.join('|'));
  expect(JSON.stringify(r.noleggio) === '[[122,0],[122,0],[244,0],[0,0],[0,0],[0,0]]', 'noleggio auto: ' + JSON.stringify(r.noleggio));
  expect(r.date.includes('2027-05-17') && !r.date.includes('2027-05-16'), 'la domenica passa al lunedì: ' + r.date);
});

await test('contenitori: spenta finché non si accende, fattura da PDF, chiusura del mese, saldi', async () => {
  await show_(page, 'agenda');
  expect(await page.evaluate(() => document.getElementById('navCtn').classList.contains('hidden')), 'la voce di menu deve essere nascosta');
  await show_(page, 'settings');
  await page.click('#ctnToggle');
  await page.waitForFunction(() => !document.getElementById('navCtn').classList.contains('hidden') && window.__fake.docs('settings')[0].contenitori.attivo === true);
  await page.evaluate(() => { fatture.set('2026-11', { id: '2026-11', stato: 'emessa', totale: 2100, righe: [], voci: [] }); });
  await page.click('#navCtn');
  await page.waitForSelector('#ctnRoot');
  const col = () => page.evaluate(() => [getComputedStyle(document.querySelector('#main')).getPropertyValue('--accent').trim(), document.querySelector('meta[name=theme-color]').content, document.body.classList.contains('ctn-on')].join());
  const verde = await col(); await page.click('#navContacts'); const blu = await col(); await page.click('#navCtn');
  expect(/true$/.test(verde) && /false$/.test(blu) && verde.split(',')[0] !== blu.split(',')[0] && verde.split(',')[1] !== blu.split(',')[1], 'sezione verde, resto blu: ' + verde + ' / ' + blu);
  expect(!/Quanto verserai/.test(await ctnTxt(page)), 'senza fatture niente stima dei versamenti');
  // PDF trascinato
  await ctnDrop(page, 'fattura.pdf', fakeInvoicePdf());
  await page.waitForSelector('#ctnForm [name=lordo]');
  const f = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#ctnForm [name]')].map(x => [x.name, x.value])));
  expect(f.numero === 'X 1/26' && f.data === '2026-12-01' && f.mese === '2026-12' && f.competenza === '2026-11' && f.lordo === '2.002,00' && f.enasarco === '170,00' && f.bollo === '2,00', 'dati letti: ' + JSON.stringify(f));
  expect(!(await page.$('#ctnForm .fatt-warn')), 'avviso inatteso nella fattura letta');
  await page.fill('#ctnForm [name=lordo]', 'abc'); await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => /serve un numero/.test(document.getElementById('ctnErr').textContent));
  await page.fill('#ctnForm [name=lordo]', '2.002'); await page.click('#ctnForm [type=submit]');
  await page.waitForSelector('.ctn-resta');
  expect((await ctnDoc(page, 'm_2026-12')).fatture[0].lordo === 2002, '"2.002" deve valere duemiladue');
  expect(/in Fatturazione novembre 2026 vale\s*2\.100,00/.test((await ctnTxt(page)).replace(/ /g, ' ')), 'confronto con Fatturazione:\n' + (await ctnTxt(page)).slice(0, 800));
  // stessa fattura due volte
  await ctnDrop(page, 'fattura.pdf', fakeInvoicePdf());
  await page.waitForSelector('#ctnForm'); await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => /già registrata/.test(document.getElementById('ctnErr').textContent));
  await page.click('[data-ctn=cancel]');
  // prossima fattura (solo se il mese di oggi non e' gia' fatturato): incasso spostato allo stesso mese
  if (await page.$('#ctnIncasso')) {
    const comp = await page.getAttribute('#ctnIncasso', 'data-comp');
    await page.selectOption('#ctnIncasso', comp);
    await page.waitForFunction(c => (ctnState().incassi || {})[c] === c && ctnProssima(ctnState()).mese === c, comp);
    if (comp === '2026-12') await page.waitForFunction(() => /Fattura prevista/.test(document.querySelector('.ctn-hero').innerText) && !document.querySelector('[data-ctn=close]'));
    await page.waitForTimeout(400);
    await page.selectOption('#ctnIncasso', await page.evaluate(c => ymAdd(c, 1), comp));
    await page.waitForFunction(() => document.querySelector('[data-ctn=close]') && !/Fattura prevista/.test(document.querySelector('.ctn-hero').innerText));
  }
  // nuovo contenitore, quota cambiata a mano e subito chiusura del mese
  await page.click('[data-ctn=newcont]');
  await page.fill('#ctnForm [name=nome]', 'Vacanze <b>'); await page.fill('#ctnForm [name=importo]', '50'); await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => document.querySelectorAll('.ctn-box').length >= 3 && !document.getElementById('ctnForm'));
  expect(!(await page.$('.ctn-box b')), 'il nome va mostrato come testo');
  const id = await page.evaluate(() => ctnState().contenitori[2].id);
  // mese saltato: quote a zero, poi si riapre
  await page.click('[data-ctn=skip]');
  await page.waitForFunction(() => /mese saltato/.test(document.querySelector('.ctn-hero').innerText) && ctnDocs.get('m_2026-12').saltato && Object.values(ctnDocs.get('m_2026-12').quote).every(v => v === 0));
  await page.click('[data-ctn=reopen]');
  await page.waitForSelector('[data-ctn=close]');
  expect(!(await ctnDoc(page, 'm_2026-12')).saltato, 'riaprendo il mese non e\' piu\' saltato');
  await page.fill(`[data-ctn-quota="${id}"]`, '70,50');
  await page.click('[data-ctn=close]');
  await page.waitForFunction(() => /Riapri il mese/.test(document.getElementById('ctnRoot').innerText));
  const m = await ctnDoc(page, 'm_2026-12');
  expect(m.quote[id] === 70.5 && m.confermato, 'quote salvate alla chiusura: ' + JSON.stringify(m));
  // spesa dal contenitore
  await page.click(`[data-ctn=mov][data-id="${id}"]`);
  await page.fill('#ctnForm [name=importo]', '20,50'); await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(id => ctnSaldi(ctnState())[id] === 50, id);
  // scadenze: aggiunta, stima, pagata, annullata
  await page.click('[data-ctn=addyear][data-id="' + (year + 1) + '"]');
  await page.waitForFunction(y => ctnState().scadenze.filter(s => s.data.startsWith(String(y))).length === 8, year + 1);
  await page.waitForFunction(y => ctnState().scadenze.length && ctnImporto(ctnState().scadenze.find(s => s.id === 's_saldo-tasse-' + y), ctnState()) > 0, year + 1);
  expect(/Quanto verserai nel/.test(await ctnTxt(page)), 'riquadro dei versamenti');
  await page.click('[data-ctn=versato]');
  await page.fill('#ctnForm [name=crediti]', '10,50'); await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => Object.values(ctnState().versato).some(v => v.crediti === 10.5) && !document.getElementById('ctnForm'));
  const s4 = 's_fisso4-' + (year + 1), inps = await page.evaluate(() => ctnSaldi(ctnState()).inps);
  await page.click(`[data-ctn=pay][data-id="${s4}"]`);
  await page.waitForFunction(([a, s]) => Math.abs(ctnSaldi(ctnState()).inps - (a - 1152.91)) < 0.01 && ctnDocs.get(s).pagata, [inps, s4]);
  await page.click(`[data-ctn=unpay][data-id="${s4}"]`);
  await page.waitForFunction(([a, s]) => ctnSaldi(ctnState()).inps === a && ctnDocs.get(s).importo === null, [inps, s4]);
  // giugno in tre rate, poi un F24 vero prende il posto della seconda
  const y1 = year + 1, saldo = () => page.evaluate(y => ctnState().scadenze.filter(s => s.id.startsWith('s_saldo-tasse-' + y)).map(s => [s.id.slice(-2), s.data, ctnImporto(s, ctnState())]), y1), intero = (await saldo())[0][2];
  await page.click('[data-ctn=rate]'); await page.selectOption('#ctnForm [name=rate]', '3'); await page.fill('#ctnForm [name=data]', y1 + '-07-20'); await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(y => ctnState().scadenze.filter(s => /^s_saldo-/.test(s.id)).length === 6, y1);
  const tre = await saldo();
  expect(tre.length === 3 && tre[0][1] === y1 + '-07-20' && Math.abs(tre.reduce((s, x) => s + x[2], 0) - intero) < 0.03, 'tre rate: ' + JSON.stringify(tre));
  await page.evaluate(d => { ctnQueue = [{ f24: true, data: d, rata: 2, di: 3, inps: 210.4, tasse: 99.9, fisso: false }]; ctnNext(); }, tre[1][1]);
  await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(id => { const s = ctnDocs.get(id); return s && s.importo === 99.9 && !document.getElementById('ctnForm'); }, 's_saldo-tasse-' + y1 + '-r2');
  expect(await page.evaluate(id => ctnDocs.get(id).importo === 210.4 && ctnState().scadenze.filter(s => /^s_saldo-/.test(s.id)).length === 6, 's_saldo-inps-' + y1 + '-r2'), 'l\'F24 sostituisce la stima senza doppioni');
  await page.click('[data-ctn=rate]'); await page.selectOption('#ctnForm [name=rate]', '1'); await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => ctnState().scadenze.filter(s => /^s_saldo-/.test(s.id)).length === 2);
  // fattura eliminata: conferma nella pagina
  await page.click('[data-ctn=editfatt]');
  await page.click('[data-ctn=ask][data-id=delfatt]'); await page.click('[data-ctn=delfatt]');
  await page.waitForFunction(() => !window.__fake.docs('contenitori').some(d => d.id === 'm_2026-12'));
});

await test('contenitori: foglio delle spese, trasferimento dal PC, previsione, telefono', async () => {
  await page.evaluate(async () => { for (const d of window.__fake.docs('contenitori')) await ctnDel(d.id); fatture.delete('2026-11'); });
  await show_(page, 'contenitori', 'ctnEdit=null; ctnMsg=""; ctnMese=null');
  // trasferimento: file sbagliato rifiutato, poi quello giusto, poi mai sopra dati esistenti
  await ctnDrop(page, 'dati.json', '{"altro":1}');
  await page.waitForFunction(() => /Non letto/.test(document.getElementById('ctnRoot').innerText));
  await ctnDrop(page, 'dati.json', JSON.stringify({ contenitori: [{ id: 'm_2026-12', tipo: 'mese', mese: '2026-12', modifiche: {}, fatture: [{ id: 'a', numero: 'X', data: '2026-12-01', competenza: '2026-11', lordo: 2002, enasarco: 170, bollo: 2, netto: 1832 }] }] }));
  await page.waitForFunction(() => /Dati aggiunti/.test(document.getElementById('ctnRoot').innerText));
  const giaDentro = { id: 'm_2026-12', tipo: 'mese', mese: '2026-12', fatture: [{ id: 'z', numero: 'X', data: '2026-12-01', lordo: 1 }] };
  await ctnDrop(page, 'dati.json', JSON.stringify({ contenitori: [giaDentro] }));
  await page.waitForFunction(() => /non ho cambiato niente/.test(document.getElementById('ctnRoot').innerText));
  await ctnDrop(page, 'dati.json', JSON.stringify({ contenitori: [giaDentro, { id: 'config', tipo: 'config', imp: { inizio: '2026-12' }, versato: { 2025: { crediti: 7 } } }, { id: 'm_2026-11', tipo: 'mese', mese: '2026-11', fatture: [{ id: 'b', numero: 'W', data: '2026-11-03', lordo: 1002, enasarco: 85, bollo: 2, netto: 917 }] }] }));
  await page.waitForFunction(() => /Dati aggiunti/.test(document.getElementById('ctnRoot').innerText) && /Fatture e soldi accantonati/.test(document.getElementById('ctnRoot').innerText));
  expect((await ctnDoc(page, 'm_2026-12')).fatture.length === 1 && (await ctnDoc(page, 'm_2026-12')).fatture[0].lordo === 2002, 'una fattura già registrata non va toccata');
  // foglio: due case, con il totale in cima
  await page.evaluate(async () => {
    await loadXLSX();
    const ws = XLSX.utils.aoa_to_sheet([[null, 1200, 2400], [null, 2025, 2026], ['MARE', 0, 1200], ['LUCE', 0, 1200], ['MONTE', 0, 1200], ['GAS', 0, 600], ['IMU', 0, 600]]);
    XLSX.utils.sheet_add_aoa(ws, [['GAS'], ['MONTE', 2025, 2026], ['GENNAIO', null, 20], ['FEBBRAIO', null, 30.5]], { origin: 'J1' });
    ws.B3.f = 'SUM(B4:B4)'; ws.B5.f = 'SUM(B6:B7)';
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Foglio1');
    await ctnTakeFiles([new File([XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], 'spese.xlsx')]);
  });
  await page.waitForFunction(() => /Foglio letto: 3 voci/.test(document.getElementById('ctnRoot').innerText));
  const q = await page.evaluate(() => Object.fromEntries(ctnCalc(ctnState()).mesi.find(m => !m.storico).righe.map(r => [r.c.nome, r.quota])));
  const tab = await page.evaluate(() => ctnState().casa.voci.map(v => v.voce + (v.mesi ? JSON.stringify(Object.keys(v.mesi)) + v.mesi[2026].slice(0, 3) : '')));
  expect(tab.join('|') === 'LUCE|GAS["2026"]20,30.5,0|IMU', 'tabelle mensili del foglio: ' + tab.join('|'));
  expect(q['Casa Mare'] === 100 && q['Casa Monte'] === 100, 'spese di casa al mese: ' + JSON.stringify(q));
  expect(!/controlla il file Excel/.test(await ctnTxt(page)), 'il totale del foglio torna');
  // F24 aggiunto a mano nella tabella mese per mese, poi eliminato
  await page.evaluate(() => { document.querySelector('[data-ctn-det=storici]').open = true; });
  await page.click('[data-ctn=newusc]'); await page.fill('#ctnForm [name=importo]', '123,45'); await page.fill('#ctnForm [name=data]', '2026-11-30'); await page.click('#ctnForm button[type=submit]');
  await page.waitForFunction(() => ctnState().uscite.length === 1 && /123,45/.test(document.querySelector('[data-ctn-det=storici]').innerText));
  await page.evaluate(() => { document.querySelector('[data-ctn-det=storici]').open = true; document.querySelector('[data-ctn-det=usc]').open = true; });
  await page.click('[data-ctn=ask][data-id^="delusc:"]'); await page.click('[data-ctn=delusc]');
  await page.waitForFunction(() => ctnState().uscite.length === 0);
  // il foglio Excel non si usa piu': niente riquadro della quota; con le spese registrate la quota viene da quelle
  expect(!(await page.$('[data-ctn-det=casa]')), 'il riquadro della quota dal foglio non deve esserci');
  const qs = await page.evaluate(() => { const st = { ...ctnState(), spese: [{ id: 'q1', casa: 'MARE', voce: 'LUCE', importo: 60, data: '2026-09-10', pagata: '2026-09-10' }, { id: 'q2', casa: 'MARE', voce: 'LUCE', importo: 90, data: '2026-11-10', pagata: '2026-11-10' }, { id: 'q3', casa: 'MARE', voce: 'TARI', importo: 240, data: '2026-06-10', pagata: '2026-06-10' }, { id: 'q4', casa: 'MARE', voce: 'TARI', importo: 120, data: '2024-06-10', pagata: '2024-06-10' }] };
    return Object.entries(ctnQuotaCase(st, '2026-12-14')).map(([k, v]) => k + ' ' + v).join(', '); });
  expect(qs === 'mare 70, monte 100', 'quota delle case dalle spese: ' + qs);
  // previsione: auto + fisso + ordini confermati; con il forecast non può essere di meno
  const pr = await page.evaluate(() => { const st = ctnState(); ctnConFc = false; const a = ctnPrevisione(st); ctnConFc = true; const b = ctnPrevisione(st); ctnConFc = false; return { a, b, netto: round2((2 + fattCfg().auto + fattCfg().fisso) * 0.915), noleggio: round2(fattCfg().auto * 1.22) }; });
  expect(pr.a.length === 6 && pr.a.every((m, i) => m.netto >= pr.netto - 0.01 && pr.b[i].netto >= m.netto - 0.01 && m.noleggio === pr.noleggio && Math.abs(m.netto - m.noleggio - m.acc - m.resta) < 0.011), 'previsione: ' + JSON.stringify(pr.a.map(m => [m.mese, m.netto, m.acc, m.resta])));
  // un modulo aperto non viene ridisegnato da un aggiornamento in arrivo
  await page.click('[data-ctn=newcont]'); await page.fill('#ctnForm [name=nome]', 'In corso');
  await page.evaluate(() => { document.activeElement.blur(); window.__fake.put('contenitori', 'v_zz', { tipo: 'movimento', data: '2026-12-02', contenitore: 'inps', importo: 5, nota: '' }); });
  await page.waitForTimeout(500);
  expect(await page.inputValue('#ctnForm [name=nome]') === 'In corso', 'il modulo aperto è stato ridisegnato');
  await page.click('[data-ctn=cancel]');
  expect(!/resta pulito|Contributi INPS/.test(await show_(page, 'agenda')), 'in Oggi non devono comparire i contenitori');
  await page.setViewportSize({ width: 390, height: 844 });
  await show_(page, 'contenitori');
  await page.evaluate(() => document.querySelectorAll('[data-ctn-det]').forEach(d => { d.open = true; }));
  const w = await page.evaluate(() => ({ s: document.getElementById('main').scrollWidth, c: document.getElementById('main').clientWidth }));
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'contenitori-telefono.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(w.s <= w.c + 1, `pagina più larga dello schermo: ${w.s} > ${w.c}`);
});

// ---------- Spese delle case (dati inventati: repository pubblico) ----------
function fakeLinesPdf(lines) {
  const st = 'BT /F1 11 Tf 13 TL 40 760 Td ' + lines.map(x => `(${x}) Tj T*`).join(' ') + ' ET';
  const obj = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>',
    `<</Length ${st.length}>>stream\n${st}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  let p = '%PDF-1.4\n'; const off = [];
  obj.forEach((x, i) => { off.push(p.length); p += `${i + 1} 0 obj${x}endobj\n`; });
  const xr = p.length;
  return p + 'xref\n0 6\n0000000000 65535 f \n' + off.map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('') + `trailer<</Size 6/Root 1 0 R>>\nstartxref\n${xr}\n%%EOF`;
}

await test('spese delle case: lettura di F24, bonifici e bollette, ripetute, mancanti, saldi', async () => {
  const r = await page.evaluate((EC_RIGHE) => {
    const ric = ctnParseTributi(['Ricevuta di presa in carico F24', 'Importo in euro 213,00', 'Data di pagamento 13/12/2026', 'IMU/TRIB.LOCALI Z999 3918 |-|-|-|x|2| 0000 2026 213,00 0,00'], 'x.pdf');
    const due = ctnParseTributi(['Modello F24', 'Z999 3918 2026 100,00', 'Y888 3944 2026 50,00', 'SALDO FINALE EURO + 150,00'], 'IMU 16 DICEMBRE.pdf');
    const bon = ctnParseBonifico(['OGGETTO : Contabile Bonifico Istantaneo', 'VALUTA DI ADDEBITO 09/01/2026', 'DATI BENEFICIARIO', 'BENEFICIARIO CONDOMINIO PROVA', 'IBAN IT00X0000000000000000000001',
      'IMPORTO IN EURO 1.054,91 €', 'DESCRIZIONE SPESE STAORDINARIE TETTO', 'CODICE DI RIFERIMENTO X', 'OGGETTO : Contabile Bonifico Istantaneo', 'VALUTA DI ADDEBITO 25/09/2026', 'BENEFICIARIO CONDOMINIO PROVA', 'IMPORTO IN EURO 810,00 €', 'DESCRIZIONE RATE ORDINARIE']);
    const cb = ctnParseCbill(['Contabile bollettino CBill/PagoPA', 'DATA PAGAMENTO 24-06-2026', 'NOME AZIENDA/ENTE COMUNE DI PROVA', 'INDICAZIONI AGGIUNTIVE C.V.: 123 TARI 2026 - AVVISO N. 1', 'DEL 09/06/2026,BENEFICIARIO: COMUNE DI PROVA', 'IMPORTO 100,00 €', 'IMPORTO TOTALE 102,50 €']);
    const nonBolletta = ctnParseBolletta(['FATTURA', 'nr. X del 01/12/2026', 'Totale documento 2.002,00', 'Ritenuta previdenziale (ENASARCO) -170,00', 'Netto a pagare 1.832,00'], 'f.pdf');
    const base = o => ({ imp: { ...CTN_DEF, annoCasa: '2026', inizio: '2026-12' }, contenitori: [...CTN_BASE, { id: 'casa-mare', nome: 'Casa Mare', tipo: 'casa', gruppo: 'MARE', saldoIniziale: 0 }], casa: { anni: ['2026'], totali: {}, voci: [{ gruppo: 'MARE', voce: 'LUCE', importi: { 2026: 1200 } }], modifiche: {} },
      mesi: [], scadenze: [], movimenti: [], uscite: [], versato: {}, incassi: {}, regole: {}, spese: [], ...o });
    const mutuo = base({ spese: [{ id: 'h_m', casa: 'MARE', voce: 'MUTUO', importo: 500, data: '2026-09-30', pagata: '2026-09-30', ripeti: true, fino: '' }, { id: 'h_v', casa: 'MARE', voce: 'mutuo', importo: 520, data: '2026-11-05', pagata: '2026-11-05' }] });
    const luce = base({ spese: [['2026-04-30', 40], ['2026-06-30', 42], ['2026-08-31', 44]].map(([al, importo], i) => ({ id: 'h_' + i, casa: 'MARE', voce: 'LUCE', importo, data: al, pagata: al, al })) });
    const saldi = base({ spese: [{ id: 'a', casa: 'mare', voce: 'GAS', importo: 100, data: '2026-12-01', pagata: '2026-12-01' }, { id: 'b', casa: 'MARE', voce: 'GAS', importo: 50, data: '2026-11-01', pagata: '2026-11-01' }, { id: 'c', casa: 'MARE', voce: 'GAS', importo: 30, data: '2026-12-02', pagata: '' }] });
    const casaMese = base({ spese: [{ id: 'a', casa: 'MARE', voce: 'luce', importo: 45.6, data: '2026-11-20', pagata: '2026-11-20' }] });
    const regola = base({ regole: { 'pod:X': { casa: 'MARE', voce: 'LUCE' } } });
    return {
      ric: [ric.length, ric[0].voce, ric[0].importo, ric[0].pagata, ric[0].nota, ric[0].chiave].join('|'),
      due: [due.length, due[0].importo, due[1].importo, due[1].voce, due[0].data.slice(5), due[0].pagata, due[0].avvisi.length].join('|'),
      bon: bon.map(b => [b.voce, b.importo, b.pagata, b.chiave.slice(0, 5)].join(' ')).join('|'),
      cb: [cb.voce, cb.importo, cb.pagata, cb.nota, cb.chiave].join('|'), nonBolletta,
      // rimborso dell'asilo: regola della voce dal mese di settembre, mai piu' della retta, scritto a mano sulla spesa
      rimb: (() => { const st = base({ rimborsi: { 'mare/asilo': { importo: 327.27, dal: '2026-09' } } }), r = (o) => ({ id: 'r', casa: 'MARE', voce: 'ASILO', importo: 535, data: '2026-11-30', pagata: '2026-11-30', ...o });
        st.spese = [r({ id: 'r1', dal: '2026-10-01', al: '2026-10-31' }), r({ id: 'r2', importo: 268.5, dal: '2026-09-01', al: '2026-09-30' }), r({ id: 'r3', importo: 458.02, data: '2026-09-05', pagata: '2026-09-05', dal: '2026-07-01', al: '2026-07-31' }), r({ id: 'r4', rimborso: 100 })];
        return ctnSpese(st).map(x => x.importo).join(' ') + '|' + ctnParseBonifico(['OGGETTO : Contabile Bonifico Istantaneo', 'VALUTA DI ADDEBITO 06/11/2026', 'BENEFICIARIO ASILO PROVA', 'IMPORTO IN EURO 535,00 €', 'DESCRIZIONE RETTA SETTEMBRE 2026 - FIGLIO A', 'COMMISSIONI 0,00 €']).map(b => b.dal + ' ' + b.al).join(''); })(),
      trn: ctnParseBonifico(['OGGETTO : Contabile Bonifico Istantaneo', 'VALUTA DI ADDEBITO 30/11/2026', 'BENEFICIARIO ASILO PROVA', 'IMPORTO IN EURO 535,00 €', 'DESCRIZIONE RETTA OTTOBRE - FIGLIO A', 'CODICE DI RIFERIMENTO (TRN) CPUPROVA0000000001', 'COMMISSIONI 0,00 €'])[0].rif
        + '|' + [[{ rif: 'A' }, { rif: 'B' }], [{ rif: 'A' }, { rif: 'A' }], [{ chiave: 'ben:x', nota: 'RETTA - FIGLIO A' }, { chiave: 'ben:x', nota: 'RETTA - FIGLIO B' }], [{ chiave: 'comune:Z', nota: 'TARI' }, { chiave: 'comune:Z', nota: '' }]].map(([a, b]) => ctnPagamentiDiversi(a, b)).join(' '),
      date: [ctnData('7 febbraio 2022'), ctnData('30.12.2026'), ctnData('31/13/2026')].join('|'),
      ripete: [ctnSpese(mutuo, '2026-12-31').map(s => s.data).sort().join(' '), ctnSpese(mutuo, '2026-12-15').length].join('|'),
      manca: ctnMancanti(luce, '2026-12-13').map(m => [m.voce, m.ogni].join(' ')).join('|') + '/' + ctnMancanti(luce, '2026-09-20').length,
      saldo: ctnSaldi(saldi)['casa-mare'],
      casaMese: ['2026-10', '2026-11', '2026-12'].map(m => ctnCasaMese(casaMese, m)).join('|'),
      // bolletta di due mesi: divisa in proporzione ai giorni; letta dal periodo "DIC. 2025 - GEN. 2026", non dall'autolettura
      quote: [ctnQuote({ importo: 350.5, dal: '2025-12-01', al: '2026-01-31', data: '2026-03-16', pagata: '2026-03-16' }), ctnQuote({ importo: 45.6, dal: '2026-09-01', al: '2026-10-31', data: '2026-11-20' }), ctnQuote({ importo: 30, dal: '2026-09-21', al: '2026-10-10', data: '2026-11-20' }), ctnQuote({ importo: 9, data: '2026-11-20', pagata: '' })]
        .map(q => q.map(x => x.join(':')).join(' ')).join('|'),
      competenza: ['2025-12', '2026-01', '2026-03'].map(m => ctnCasaMese(base({ casa: { anni: [], totali: {}, voci: [], modifiche: {} }, spese: [{ id: 'e', casa: 'MARE', voce: 'GAS', importo: 350.5, data: '2026-03-16', pagata: '2026-03-16', dal: '2025-12-01', al: '2026-01-31' }] }), m)).join('|'),
      mesiRif: [ctnMesiRif('2025-12-01', '2026-01-31'), ctnMesiRif('2026-11-01', '2026-11-30'), ctnMesiRif('2021-09-18', '2021-09-30'), ctnMesiRif('2020-11-25', '2021-01-22'),
        (b => ctnMesiRif(b.dal, b.al))(ctnParseBolletta(['TIM', 'Informazioni cliente Fattura Luglio 2026 Scadenza', 'Codice cliente: 123456', '€ 42,21 08 Agosto', 'Importo addebitato salvo buon fine', 'Fattura n.: X del 16/07/2026', 'Linea fissa e fibra', 'Totale da pagare € 42,21'], 't.pdf'))].map(x => x.join(' ')).join('|'),
      // fattura del telefono con piu' servizi: una spesa per voce, le righe tornano con il totale
      tim: (() => { const l = ['Fattura Novembre 2026', 'Fibra e linea di casa', 'Totale da pagare € 51,02', 'Offerta TIM Fisso Periodo Rif. IVA IVA incl.', 'Premium Fibra 01 ott 26 - 31 ott 26 22% 26,90', 'Opzione Voce 01 nov 26 - 30 nov 26 22% 5,00', 'Sconto Opzione Voce 01 nov 26 - 30 nov 26 22% -5,00', 'Offerta TIM Fisso Totale 26,90',
          'TIM Unica Periodo Rif. IVA IVA incl.', 'TIM Unica Power 01 nov 26 - 30 nov 26 22% 1,90', 'TIM Unica Totale 1,90', 'Offerte TIM Mobile Periodo Rif. IVA IVA incl.', 'Incluse in TIM UNICA', 'Ricarica automatica per rinnovo offerta n. 3000000000 01 ott 26 F.C.I. 9,99', 'Ricarica automatica su base soglia n. 3000000000 04 ott 26 F.C.I. 5,00',
          'Bonus Giga illimitati n. 3000000000 F.C.I. 0,00', 'Offerte TIM Mobile Totale 14,99', 'Offerte TV Periodo Rif. IVA IVA incl.', 'TIMVISION con Disney+ 07 ott 26 - 31 ott 26 22% 3,23', 'TIMVISION con Disney+ 01 nov 26 - 30 nov 26 22% 4,00', 'Offerte TV Totale 7,23', 'Totale da pagare € 51,02'];
        const b = ctnParseBolletta(l, 't.pdf'), solo = ['Fattura Dicembre 2025', 'Fibra', 'Offerta TIM Periodo Rif. IVA IVA incl.', 'TIM WiFi Fibra 01 dic 25 - 31 dic 25 22% 23,80', 'Offerta TIM Totale 23,80', 'Altri importi Periodo Rif. IVA IVA incl.', 'Promo Special 01 dic 25 - 31 dic 25 22% -3,00', 'Rata modem 21/24 F.C.I. 10,00', 'Totale da pagare € 30,80'];
        const sbagliata = l.map(x => x.replace('14,99', '14,99').replace('F.C.I. 5,00', 'F.C.I. 6,00'));
        return [ctnDividiTelefonia(l, b).map(x => x.voce + ' ' + x.importo).join(', '), ctnDividiTelefonia(solo, ctnParseBolletta(solo, 's.pdf')).map(x => x.voce + ' ' + x.importo).join(', '), ctnDividiTelefonia(sbagliata, ctnParseBolletta(sbagliata, 'x.pdf'))].join('|'); })(),
      mobile: (b => b.voce + ' ' + b.importo)(ctnParseBolletta(['Fattura n. 1 del 05/11/2026', 'Il tuo piano mobile: Giga illimitati e minuti', 'SIM 3000000000', 'Totale da pagare 12,99 €', 'Scadenza 20/11/2026'], 'm.pdf')),
      // promemoria: luce pagata l'8 del mese dopo, ottobre manca; due rette al mese, agosto manca, di novembre ce n'e' una sola
      prom: (() => {
        const sp = [];
        ['2026-06', '2026-07', '2026-08', '2026-09', '2026-11'].forEach((m, i) => sp.push({ id: 'l' + i, casa: 'MARE', voce: 'LUCE', importo: 40, dal: m + '-01', al: ctnFineMese(m), data: ymAdd(m, 1) + '-08', pagata: ymAdd(m, 1) + '-08', fornitore: 'Prova Spa' }));
        ['2026-06', '2026-07', '2026-09', '2026-10'].forEach((m, i) => ['A', 'B'].forEach(f => sp.push({ id: 'a' + i + f, casa: 'MARE', voce: 'ASILO', importo: 535, dal: m + '-01', al: ctnFineMese(m), data: ymAdd(m, 1) + '-20', pagata: ymAdd(m, 1) + '-20', nota: 'FIGLIO ' + f })));
        sp.push({ id: 'a9', casa: 'MARE', voce: 'ASILO', importo: 535, dal: '2026-11-01', al: '2026-11-30', data: '2026-12-10', pagata: '2026-12-10' });
        const st = base({ spese: sp }), l = x => x.map(y => `${y.voce} ${y.mese} ${y.mancano}/${y.quante} ${y.atteso}${y.arriva ? ' arriva' : ''}`).join(', ');
        return l(ctnDaCaricare(st, '2026-12-14')) + '|' + l(ctnDaCaricare({ ...st, saltati: ['mare/asilo|2026-08', 'mare/luce|2026-10'] }, '2026-12-14'));
      })(),
      anomOk: ctnAnomale(base({ vaBene: ['a|x2'], spese: [['x1', 60, '2025-11'], ['x2', 90, '2026-11']].map(([id, importo, m]) => ({ id, casa: 'MARE', voce: 'GAS', importo, dal: m + '-01', al: ctnFineMese(m), data: ymAdd(m, 1) + '-10', pagata: ymAdd(m, 1) + '-10' })) }), '2026-12-14').length,
      anom: ctnAnomale(base({ spese: [['x1', 'GAS', 60, '2025-11-01', '2025-11-30'], ['x2', 'GAS', 90, '2026-11-01', '2026-11-30'], ['x3', 'LUCE', 40, '2025-10-01', '2025-11-30'], ['x4', 'LUCE', 50, '2026-10-01', '2026-11-30']]
        .map(([id, voce, importo, dal, al]) => ({ id, casa: 'MARE', voce, importo, dal, al, data: ymAdd(al.slice(0, 7), 1) + '-10', pagata: ymAdd(al.slice(0, 7), 1) + '-10' })) }), '2026-12-14').map(x => `${x.s.voce} ${x.ora} ${x.allora} ${x.piu}`).join('|'),
      // previsione: la luce di un anno prima per ogni mese (dicembre gia' pagata), il gas da pagare a gennaio
      cassa: (() => { const sp = []; for (let m = '2025-12'; m <= '2026-12'; m = ymAdd(m, 1)) sp.push({ id: 'p' + m, casa: 'MARE', voce: 'LUCE', importo: 40, data: m + '-08', pagata: m + '-08' });
        sp.push({ id: 'g', casa: 'MARE', voce: 'GAS', importo: 100, data: '2027-01-15', pagata: '' });
        return ctnCassa(base({ spese: sp }), '2026-12-14').slice(0, 3).map(m => m.r['casa-mare'].esce).join(' '); })(),
      estratto: (() => {
        const it = (str, x, w = 20) => ({ str, transform: [1, 0, 0, 1, x, 700], width: w });
        const col = ctnColonne([it('USCITE', 199), it('ENTRATE', 268), it('10,00 €', 230, 24), it('2.000,00 €', 290, 33)]).map(i => i.str).join(' ');
        const e = ctnParseEstratto(EC_RIGHE), sp = (id, voce, importo, pagata, o = {}) => ({ id, casa: 'MARE', voce, importo, data: pagata, pagata, ...o });
        const st = base({ estratti: [e], rimborsi: { 'mare/asilo': { importo: 327.27, dal: '2026-09' } }, spese: [sp('l1', 'LUCE', 40, '2026-10-08'), sp('l2', 'LUCE', 42, '2026-11-09'), sp('g', 'GAS', 30, '2026-11-20'),
          sp('ra', 'ASILO', 500, '2026-11-15', { dal: '2026-10-01', al: '2026-10-31', nota: 'RETTA OTTOBRE 2026 - FIGLIO A' }), sp('rb', 'ASILO', 500, '2026-11-16', { dal: '2026-10-01', al: '2026-10-31', nota: 'RETTA OTTOBRE 2026 - FIGLIO B' })] });
        const b = ctnBanca(st);
        return [col, [e.conto, e.dal, e.al, e.movimenti.length, e.quadra, ctnChi(e.movimenti[0].desc)].join(' '), [...b.sp2m.keys()].sort().join(' '), b.nonTrovate.map(x => x.voce).join(' '),
          b.daReg.map(r => r.x.imp + ' ' + (r.come || {}).voce).join(' '), b.doppi.map(([x, y]) => x.d + ' ' + y.d + ' ' + x.imp).join(' '), b.rimborsi.map(r => [r.mese, r.atteso, r.arrivato].join(' ')).join(' '),
          b.mov.filter(x => x.stornato).map(x => x.imp).join(' '), ctnBanca({ ...st, vaBene: ['r|2026-10'] }).rimborsi.length].join('|');
      })(),
      // una spesa che per caso ha l'importo di un pagamento PayPal non fa diventare PayPal un fornitore di casa
      inter: (() => { const sdd = (d, imp, chi) => ({ d, v: d, imp, desc: `ADDEBITO DIRETTO - ADDEBITO SDD CORE CREDITOR ID. IBAN ${chi} ID MANDATO X` });
        const st = base({ estratti: [{ conto: '1', dal: '2026-09-30', al: '2026-12-31', quadra: true, movimenti: [sdd('2026-11-20', -47.79, 'PAYPAL EUROPE S.A.R.L. ET CIE S.C.A'), sdd('2026-12-01', -10, 'PAYPAL EUROPE S.A.R.L. ET CIE S.C.A'), sdd('2026-11-05', -20, 'TELEPASS SPA'), sdd('2026-12-05', -25, 'TELEPASS SPA')] }],
          spese: [{ id: 't1', casa: 'MARE', voce: 'TELEPASS', importo: 47.79, data: '2026-11-20', pagata: '2026-11-20', fornitore: 'Telepass S.p.A.' }, { id: 't2', casa: 'MARE', voce: 'TELEPASS', importo: 20, data: '2026-11-05', pagata: '2026-11-05', fornitore: 'Telepass S.p.A.' }] });
        return ctnBanca(st).daReg.map(r => r.x.imp + ' ' + r.come.voce).join(' '); })(),
      // le parti di una fattura divisa si abbinano insieme al loro addebito, anche se c'e' un altro movimento con l'importo di una parte
      parti: (() => { const mv = (d, imp, desc) => ({ d, v: d, imp, desc });
        const st = base({ estratti: [{ conto: '1', dal: '2026-06-30', al: '2026-09-30', quadra: true, movimenti: [mv('2026-08-08', -9.99, 'ADDEBITO DIRETTO - CREDITOR ID. IBAN RICARICHE PROVA ID MANDATO X'), mv('2026-08-08', -42.21, 'ADDEBITO DIRETTO - CREDITOR ID. IBAN TELEFONI PROVA SPA ID MANDATO X')] }],
          spese: [['i', 'INTERNET', 32.22], ['t', 'TELEFONO', 9.99]].map(([id, voce, importo]) => ({ id, casa: 'MARE', voce, importo, data: '2026-08-08', pagata: '2026-08-08', fornitore: 'Telefoni Prova S.p.A.', nota: 'Fibra (parte di una fattura da 42,21 €)' })) });
        const ab = ctnAbbina(st); return ['i', 't'].map(k => ab.sp2m.get(k).imp).join(' ') + '|' + ctnMeseInNota('RETTA NOVEMBRE 2025 - FIGLIO A'); })(),
      // il mutuo: prima un giroconto ogni due mesi con MUTUO nella causale, poi un bonifico al mese di un euro in meno della rata
      mutuo: (() => { const mv = (d, imp, desc) => ({ d, v: d, imp, desc });
        const st = base({ estratti: [{ conto: '1', dal: '2026-03-31', al: '2026-09-30', quadra: true, movimenti: [mv('2026-04-07', -400, 'GIROCONTO - GIROCONTO DA VOI DISPOSTO N. X A FAVORE DI MARIO PROVA IBAN BENEFICIARIO IT00X NOTE: MUTUO CASA'),
          mv('2026-06-02', -100, 'GIROCONTO - GIROCONTO DA VOI DISPOSTO N. Y A FAVORE DI MARIO PROVA IBAN BENEFICIARIO IT00X NOTE: SPESA'), mv('2026-06-24', -200, 'GIROCONTO - GIROCONTO DA VOI DISPOSTO N. Z A FAVORE DI MARIO PROVA IBAN BENEFICIARIO IT00X NOTE: MUTUO CASA'),
          mv('2026-08-12', -199, 'BONIFICO IN USCITA - BONIFICO DA VOI DISPOSTO N. W A FAVORE DI MARIO PROVA IBAN BENEFICIARIO IT00Y NOTE: MUTUO CASA')] }],
          spese: [{ id: 'mu', casa: 'MARE', voce: 'MUTUO', importo: 200, data: '2026-04-14', pagata: '2026-04-14', ripeti: true }] });
        const ab = ctnAbbina(st, '2026-09-20'); return ab.spese.map(x => x.pagata.slice(5, 7) + ':' + (ab.sp2m.has(x.id) ? -ab.sp2m.get(x.id).imp : '-')).join(' '); })(),
      enel: (() => { const b = ctnParseBolletta(['Prova Luce e Gas - Mercato Libero', 'GAS', 'Periodo DIC. 2025 - GEN. 2026 - spesa per il GAS NATURALE', 'Bolletta sintetica riferita alla fattura elettronica n. 1 del 23/02/2026', 'Quanto pago per questa bolletta?', '350,50 €',
          'Quando Scade? 16/03/2026', 'Metodo di pagamento addebito automatico su C/C', 'Per Posta: scrivendo ad Prova', 'Energia S.p.A. - Casella Postale 1', 'PDR:', '00000000000001', 'Se ci comunichi l\'autolettura dal 13.03.2026 al 16.03.2026', 'Valori applicati nel periodo 01/12/2025 - 31/12/2025',
          'TOTALE DA PAGARE 350,50 €', 'Prova Energia S.p.A. – Società con unico socio'], 'x.pdf'); return [b.importo, b.pagata, b.dal, b.al, b.fornitore].join('|'); })(),
      doppi: (() => { const av = { id: 'av', casa: 'MARE', voce: 'TARI', importo: 95.6, data: '2024-12-05', pagata: '2026-12-13', chiave: '' }, f24 = { id: 'f', casa: 'MARE', voce: 'TARI', importo: 96, data: '2025-04-17', pagata: '2025-04-17', chiave: 'comune:Z999' };
        const l1 = { id: 'l1', casa: 'MARE', voce: 'LUCE', importo: 60, data: '2026-10-01', pagata: '2026-10-01', dal: '2026-09-01', al: '2026-09-30', chiave: 'pod:X' }, l2 = { ...l1, id: 'l2', importo: 61, data: '2026-11-01', pagata: '2026-11-01', dal: '2026-10-01', al: '2026-10-31' };
        const t1 = { id: 't1', casa: 'MARE', voce: 'TELEFONO', importo: 29.9, data: '2026-10-05', pagata: '2026-10-05', chiave: 'cliente:1' }, t2 = { ...t1, id: 't2', data: '2026-11-05', pagata: '2026-11-05' };
        return [...ctnDoppioni([av, f24, l1, l2, t1, t2]).keys()].sort().join(' ') + '|' + ctnDataDaNome('2021_12_07_ENI_GAS.pdf') + '|' + ctnDoppioni([av, f24], [ctnCoppia(f24, av)]).size; })(),
      indovina: [ctnIndovina(regola, { chiave: 'pod:X', voce: '' }).casa, ctnIndovina(regola, { chiave: 'pod:X', voce: '' }).voce, ctnIndovina(base(), { luogo: 'Indirizzo di fornitura: Via Finta 1, Mare', testo: 'x\nMare', voce: 'luce' }).voce, ctnIndovina(base(), { testo: 'niente', voce: 'GAS' }).casa].join('|'),
    };
  }, EC_RIGHE);
  expect(r.ric === '1|IMU|213|2026-12-13|IMU 2026, saldo|comune:Z999', 'ricevuta F24 IMU: ' + r.ric);
  expect(r.due === '2|100|50|TARI|12-16||2', 'F24 con due comuni: ' + r.due);
  expect(r.bon === 'SPESE STRA. 1054.91 2026-01-09 iban:|SPESE ORD. 810 2026-09-25 ben:c', 'bonifici: ' + r.bon);
  expect(r.cb === 'TARI|102.5|2026-06-24|TARI 2026 - AVVISO N. 1 DEL 09/06/2026|ente:comune di prova', 'pagoPA: ' + r.cb);
  expect(r.trn === 'CPUPROVA0000000001|true false true false', 'codice del bonifico e pagamenti diversi: ' + r.trn);
  expect(r.rimb === '207.73 0 458.02 435|2026-09-01 2026-09-30', 'rette al netto del rimborso, mese dalla causale: ' + r.rimb);
  expect(r.nonBolletta === null, 'la fattura delle provvigioni non è una bolletta');
  expect(r.date === '2022-02-07|2026-12-30|', 'date: ' + r.date);
  expect(r.ripete === '2026-09-30 2026-10-30 2026-11-05 2026-12-30|3', 'spesa ripetuta ogni mese: ' + r.ripete);
  expect(r.manca === 'LUCE 2/0', 'bollette mancanti: ' + r.manca);
  expect(r.saldo === -100, 'saldo della casa: solo le spese pagate da quando si usano i contenitori: ' + r.saldo);
  expect(r.casaMese === '100|45.6|0', 'casa mese per mese, dalla prima spesa registrata: ' + r.casaMese);
  expect(r.quote === '2025-12:175.25 2026-01:175.25|2026-09:22.8 2026-10:22.8|2026-09:15 2026-10:15|2026-11:9', 'importo diviso sui mesi del periodo: ' + r.quote);
  expect(r.competenza === '175.25|175.25|0', 'la bolletta conta nei mesi di competenza, non in quello del pagamento: ' + r.competenza);
  expect(r.mesiRif === '2025-12 2026-01|2026-11 2026-11|2021-09 2021-09|2020-12 2021-01|2026-07 2026-07', 'mese di riferimento dal periodo e da "Fattura Luglio 2026": ' + r.mesiRif);
  expect(r.mobile === 'TELEFONO 12.99', 'bolletta di solo telefono mobile: ' + r.mobile);
  expect(r.tim === 'INTERNET 28.8, TELEFONO 14.99, TV 7.23|INTERNET 30.8|', 'fattura del telefono divisa per servizio: ' + r.tim);
  expect(r.prom === 'ASILO 2026-08 2/2 2026-09-20, LUCE 2026-10 1/1 2026-11-08, ASILO 2026-11 1/2 2026-12-20 arriva, LUCE 2026-12 1/1 2027-01-08 arriva, ASILO 2026-12 2/2 2027-01-20 arriva|ASILO 2026-11 1/2 2026-12-20 arriva, LUCE 2026-12 1/1 2027-01-08 arriva, ASILO 2026-12 2/2 2027-01-20 arriva', 'da caricare: ' + r.prom);
  expect(r.anom === 'GAS 90 60 50', 'bollette fuori misura: ' + r.anom);
  expect(r.cassa === '0 140 40', 'spese attese nella previsione: ' + r.cassa);
  expect(r.estratto === 'USCITE ENTRATE 10,00 € +2.000,00 €|9999 2026-09-30 2026-12-31 9 true LUCE PROVA S P A|l1 l2 ra rb|GAS|-45 LUCE|2026-11-15 2026-11-15 -500|2026-10 654.54 327.27|-100|0', 'estratto conto: ' + r.estratto);
  expect(r.inter === '-25 TELEPASS', 'PayPal non e\' un fornitore di casa: ' + r.inter);
  expect(r.parti === '-42.21 -42.21|2025-11', 'parti di una fattura nel conto: ' + r.parti);
  expect(r.mutuo === '04:400 05:400 06:200 07:- 08:199 09:-', 'mutuo pagato con giroconti e bonifici: ' + r.mutuo);
  expect(r.enel === '350.5|2026-03-16|2025-12-01|2026-01-31|Prova Energia S.p.A.', 'bolletta con periodo a mesi e "Quando scade?": ' + r.enel);
  expect(r.indovina === 'MARE|LUCE|LUCE|', 'casa e voce proposte: ' + r.indovina);
  expect(r.anomOk === 0, 'bolletta segnata come giusta: ' + r.anomOk);
  expect(r.doppi === 'av f|2021-12-07|0', 'doppioni (avviso e F24, non bollette mensili) e data dal nome: ' + r.doppi);
});

await test('spese delle case: bolletta trascinata, PDF salvato, ricevuta che completa l\'avviso, doppioni', async () => {
  await show_(page, 'contenitori', 'ctnEdit=null; ctnMsg=""; ctnQueue=[]');
  // pagina a se': dal tasto nel titolo di Contenitori, e ritorno
  await page.evaluate(() => { ctnPagina = ''; renderMain(); });
  expect(!(await page.$('[data-ctn=newspesa]')), 'le spese delle case non devono stare nella pagina principale');
  await page.click('[data-ctn=pagina][data-id=costi]');
  await page.waitForFunction(() => /Costi delle case/.test(document.querySelector('.ctn-title').innerText) && document.querySelector('[data-ctn=newspesa]') && !document.querySelector('.ctn-hero'));
  await page.click('[data-ctn=pagina][data-id=""]');
  await page.waitForSelector('.ctn-title [data-ctn=pagina][data-id=costi]');
  if (shotsDir) await page.screenshot({ path: shotsDir + '/contenitori-principale.png', fullPage: true });
  expect(/Costi delle case/.test(await ctnTxt(page)), 'manca il tasto dei costi delle case');
  await ctnDrop(page, 'luce.pdf', fakeLinesPdf(['BOLLETTA LUCE', 'Totale da pagare 45,60 EUR', 'Entro il 20/11/2026', 'Metodo pagamento: Addebito diretto SDD', 'Periodo di riferimento: dal 01/09/2026 al 31/10/2026',
    'Codice POD: IT001E12345678', 'Indirizzo di fornitura:', 'Via Finta 1, 00000 Mare', 'Consumo 120 kWh']));
  await page.waitForSelector('#ctnForm [name=casa]');
  const f = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#ctnForm [name]')].map(x => [x.name, x.type === 'checkbox' ? x.checked : x.value])));
  expect(f.casa === 'MARE' && f.voce === 'LUCE' && f.importo === '45,60' && f.data === '2026-11-20' && f.pagata === true && f.meseDa === '2026-09' && f.meseA === '2026-10', 'bolletta letta: ' + JSON.stringify(f));
  await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => !document.getElementById('ctnForm') && ctnState().spese.length === 1);
  const s = await page.evaluate(() => ({ s: ctnState().spese[0], r: ctnState().regole['pod:IT001E12345678'], files: [...window.__fake.files.keys()] }));
  expect(s.s.pdf.length === 1 && s.files.includes(s.s.pdf[0].path) && /^users\/test-user\/contenitori\/h_/.test(s.s.pdf[0].path), 'PDF non salvato: ' + JSON.stringify(s));
  expect(s.r && s.r.casa === 'MARE' && s.r.voce === 'LUCE', 'regola della fornitura: ' + JSON.stringify(s.r));
  // la stessa bolletta di nuovo: doppione
  await ctnDrop(page, 'luce.pdf', fakeLinesPdf(['BOLLETTA LUCE', 'Totale da pagare 45,60 EUR', 'Entro il 20/11/2026', 'Addebito diretto SDD', 'Codice POD: IT001E12345678', 'Consumo 120 kWh']));
  await page.waitForSelector('#ctnForm [name=casa]');
  expect(await page.inputValue('#ctnForm [name=casa]') === 'MARE', 'la regola salvata deve dire la casa');
  await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => /già registrata/.test(document.getElementById('ctnErr').textContent));
  await page.click('[data-ctn=cancel]');
  // avviso da pagare scritto a mano su una casa nuova, poi la ricevuta con le commissioni lo completa
  await page.click('[data-ctn=newspesa]');
  await page.fill('#ctnForm [name=casa]', 'lago'); await page.fill('#ctnForm [name=voce]', 'tari'); await page.fill('#ctnForm [name=importo]', '100');
  await page.fill('#ctnForm [name=data]', '2026-11-30'); await page.uncheck('#ctnForm [name=pagata]');
  await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => ctnState().spese.length === 2 && ctnState().contenitori.some(c => c.id === 'casa-lago' && c.tipo === 'casa'));
  expect(/Da pagare/.test(await ctnTxt(page)), 'la spesa da pagare deve comparire');
  await page.evaluate(() => { ctnQueue = [{ casaSpesa: true, voce: 'TARI', importo: 102.5, data: '2026-11-20', pagata: '2026-11-20', chiave: 'ente:comune di lago', luogo: 'COMUNE DI LAGO', fornitore: 'COMUNE DI LAGO', avvisi: [] }]; ctnNext(); });
  await page.waitForSelector('#ctnForm [name=casa]');
  expect(await page.inputValue('#ctnForm [name=casa]') === 'LAGO', 'casa dal nome dell\'ente');
  await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => !document.getElementById('ctnForm') && /Segnata come pagata/.test(document.getElementById('ctnRoot').innerText));
  const t = await page.evaluate(() => ctnState().spese.filter(x => x.casa === 'LAGO').map(x => [x.importo, x.pagata, x.chiave].join(' ')));
  expect(t.length === 1 && t[0] === '102.5 2026-11-20 ente:comune di lago', 'la ricevuta completa l\'avviso: ' + JSON.stringify(t));
  // due rette uguali (stesso importo, stesso giorno) per due figli: codici del bonifico diversi, entrambe salvate; la stessa
  // contabile caricata di nuovo no; il codice non si vede
  const retta = (rif, nota) => ({ casaSpesa: true, voce: 'ASILO', importo: 535, data: '2026-11-30', pagata: '2026-11-30', nota, chiave: 'iban:IT00X1', rif, fornitore: 'ASILO PROVA', luogo: '', avvisi: [] });
  for (const [rif, nota] of [['TRNPROVA0001', 'RETTA OTTOBRE - FIGLIO A'], ['TRNPROVA0002', 'RETTA OTTOBRE - FIGLIO B']]) {
    await page.evaluate(q => { ctnQueue = [q]; ctnNext(); }, retta(rif, nota));
    await page.waitForSelector('#ctnForm [name=casa]');
    await page.fill('#ctnForm [name=casa]', 'LAGO');
    await page.click('#ctnForm [type=submit]');
    await page.waitForFunction(() => !document.getElementById('ctnForm'));
  }
  const rette = await page.evaluate(() => ctnState().spese.filter(x => x.voce === 'ASILO').map(x => x.rif).sort().join(' '));
  expect(rette === 'TRNPROVA0001 TRNPROVA0002', 'due rette uguali con codici diversi: ' + rette);
  await page.evaluate(q => { ctnQueue = [q]; ctnNext(); }, retta('TRNPROVA0002', 'RETTA OTTOBRE - FIGLIO B'));
  await page.waitForSelector('#ctnForm [name=casa]');
  await page.fill('#ctnForm [name=casa]', 'LAGO');
  await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => /già registrato/.test(document.getElementById('ctnRoot').innerText));
  expect(await page.evaluate(() => ctnState().spese.filter(x => x.voce === 'ASILO').length) === 2, 'la stessa contabile salvata due volte');
  // rimborso per ogni retta, dalla voce aperta: le due rette contano al netto
  await page.evaluate(() => { ctnEdit = null; ctnMsg = ''; ctnSpVoci.add('lago/asilo'); renderMain(); });
  await page.fill('[data-rimb-imp="lago/asilo"]', '327,27');
  await page.fill('[data-rimb-dal="lago/asilo"]', '2026-09');
  await page.click('[data-ctn=rimborso][data-id="lago/asilo"]');
  await page.waitForFunction(() => (ctnState().rimborsi['lago/asilo'] || {}).importo === 327.27 && /415,46/.test(document.querySelector('.ctn-spdett').innerText) && /di rimborso/.test(document.querySelector('.ctn-spdett').innerText));
  if (shotsDir) await page.locator('.ctn-spdett').screenshot({ path: shotsDir + '/spese-asilo-rimborso.png' });
  await page.evaluate(() => { document.querySelectorAll('[data-ctn-det]').forEach(d => { d.open = true; }); });
  const txtRette = await page.evaluate(() => document.getElementById('ctnRoot').innerText);
  expect(!/TRNPROVA/.test(txtRette) && !/doppione\?/.test(txtRette), 'codice del bonifico a video o rette segnate come doppioni');
  await page.evaluate(async () => { ctnSpVoci.delete('lago/asilo'); for (const x of ctnState().spese.filter(x => x.voce === 'ASILO')) await ctnDel(x.id); await ctnSaveCfg({ rimborsi: {} }); });
  // fattura del telefono trascinata: tre spese (internet, telefono, TV) da confermare una dopo l'altra, ognuna con il PDF
  await ctnDrop(page, 'tim.pdf', fakeLinesPdf(['Fattura Novembre 2026', 'Codice cliente: 7777777', 'Fibra e linea di casa', 'Offerta Fisso Periodo Rif. IVA IVA incl.', 'Fibra 01 nov 26 - 30 nov 26 22% 28,80', 'Offerta Fisso Totale 28,80',
    'Offerte Mobile Periodo Rif. IVA IVA incl.', 'Ricarica automatica n. 3000000000 01 ott 26 F.C.I. 14,99', 'Offerte Mobile Totale 14,99', 'Offerte TV Periodo Rif. IVA IVA incl.', 'TIMVISION con Disney+ 01 nov 26 - 30 nov 26 22% 7,23', 'Offerte TV Totale 7,23', 'Totale da pagare € 51,02', 'Addebito diretto SDD', 'Scadenza 09/12/2026']));
  const vociTim = [];
  for (let i = 0; i < 3; i++) {
    await page.waitForSelector('#ctnForm [name=casa]');
    vociTim.push(await page.inputValue('#ctnForm [name=voce]') + ' ' + await page.inputValue('#ctnForm [name=importo]') + ' ' + await page.inputValue('#ctnForm [name=meseDa]'));
    await page.fill('#ctnForm [name=casa]', 'LAGO');
    await page.click('#ctnForm [type=submit]');
    await page.waitForFunction(n => ctnState().spese.filter(x => x.casa === 'LAGO' && x.voce !== 'TARI').length === n, i + 1);
  }
  expect(vociTim.join('|') === 'INTERNET 28,80 2026-11|TELEFONO 14,99 2026-11|TV 7,23 2026-11', 'parti della fattura: ' + vociTim.join('|'));
  const tim = await page.evaluate(() => ctnState().spese.filter(x => x.casa === 'LAGO' && x.voce !== 'TARI').map(x => x.voce + ':' + (x.pdf || []).length).sort().join(' '));
  expect(tim === 'INTERNET:1 TELEFONO:1 TV:1', 'tre spese con il PDF: ' + tim);
  await page.evaluate(async () => { for (const x of ctnState().spese.filter(x => x.casa === 'LAGO' && x.voce !== 'TARI')) await ctnDel(x.id); });
  // promemoria "Da caricare": acqua di LAGO pagata ogni mese, manca il mese scorso. "carica" compila il modulo, c'e' in
  // Oggi -> Da fare, "non c'e'" lo toglie; il riepilogo dell'anno si scarica in Excel
  const meseScorso = await page.evaluate(async () => { const ora = todayISO().slice(0, 7);
    for (const n of [5, 4, 3, 2]) { const m = ymAdd(ora, -n); await ctnWrite('h_pr' + n, { tipo: 'spesa', casa: 'LAGO', voce: 'ACQUA', importo: 20, data: ymAdd(m, 1) + '-01', pagata: ymAdd(m, 1) + '-01', dal: m + '-01', al: ctnFineMese(m), fornitore: 'Acque Prova' }); }
    return ymAdd(ora, -1); });
  await page.waitForFunction(() => /ACQUA di Lago/i.test(document.querySelector('.ctn-prom')?.innerText || ''));
  await page.click('.ctn-prom [data-ctn=caricamese]');
  await page.waitForSelector('#ctnForm [name=meseDa]');
  const pre = await page.evaluate(() => ['casa', 'voce', 'meseDa', 'fornitore'].map(n => document.querySelector(`#ctnForm [name=${n}]`).value).join('|'));
  expect(pre === `LAGO|ACQUA|${meseScorso}|Acque Prova`, 'modulo compilato dal promemoria: ' + pre);
  await page.click('[data-ctn=cancel]');
  await page.evaluate(() => { view = 'agenda'; renderMain(); });
  await page.waitForSelector('[data-todo-ctn]');
  expect(/Portafoglio: spese da caricare \(1\)[\s\S]*ACQUA di Lago/i.test(await page.innerText('#main')), 'promemoria in Oggi');
  await page.click('[data-todo-ctn]');
  await page.waitForSelector('.ctn-prom [data-ctn=ask]');
  if (shotsDir) await (await page.$('.ctn-prom')).screenshot({ path: path.join(shotsDir, 'portafoglio-da-caricare.png') });
  await page.click('.ctn-prom [data-ctn=ask]');
  await page.click('.ctn-prom [data-ctn=saltamese]');
  await page.waitForFunction(m => ctnState().saltati.includes('lago/acqua|' + m) && !/ACQUA di Lago · /i.test(document.querySelector('.ctn-prom')?.innerText || ''), meseScorso);
  const [xdl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-ctn=esporta]')]);
  const xb = fs.readFileSync(await xdl.path()).toString('base64');
  const xls = await page.evaluate(b => { const wb = XLSX.read(b, { type: 'base64' }); return wb.SheetNames.join(',') + '|' + XLSX.utils.sheet_to_json(wb.Sheets['Per voce'], { header: 1 })[0].slice(0, 4).join(',') + '|' + XLSX.utils.sheet_to_json(wb.Sheets.Spese, { header: 1 })[0][0]; }, xb);
  expect(/^spese-case-\d{4}\.xlsx$/.test(xdl.suggestedFilename()) && xls === 'Per voce,Spese|Casa,Voce,Gen,Feb|Mese di riferimento', 'Excel delle spese: ' + xdl.suggestedFilename() + ' ' + xls);
  await page.click('[data-ctn=pagina][data-id=""]');
  await page.waitForFunction(() => document.querySelector('.ctn-title-t')?.textContent === 'Portafoglio' && /Saldo dei contenitori nei prossimi 12 mesi/.test(document.getElementById('ctnRoot').innerText));
  if (shotsDir) await page.locator('#ctnRoot .card', { hasText: 'Saldo dei contenitori' }).screenshot({ path: path.join(shotsDir, 'portafoglio-cassa.png') });
  await page.evaluate(async () => { for (const n of [5, 4, 3, 2]) await ctnDel('h_pr' + n); await ctnSaveCfg({ saltati: [] }); ctnPagina = 'costi'; renderMain(); });
  // estratto conto trascinato: salvato, riquadro "Dalla banca" con la bolletta non registrata, "registra" e "non e' di casa"
  await page.evaluate(async () => { for (const [id, importo, d] of [['h_b1', 40, '2026-10-08'], ['h_b2', 42, '2026-11-09']]) await ctnWrite(id, { tipo: 'spesa', casa: 'LAGO', voce: 'LUCE', importo, data: d, pagata: d }); });
  await ctnDrop(page, 'estratto.pdf', fakeLinesPdf(EC_RIGHE.map(l => l.replace(/€/g, 'EUR'))));   // il PDF finto non sa scrivere €
  await page.waitForFunction(() => /Letti un estratto conto .*: 9 movimenti, tornano tutti con i saldi/.test(document.getElementById('ctnRoot').innerText) && ctnState().estratti.length === 1);
  const banca = await page.evaluate(() => [...document.querySelectorAll('.ctn-sp-card')].find(c => /Dalla banca/.test(c.innerText)).innerText);
  expect(/Addebiti di casa non registrati \(1\)[\s\S]*10\/12\/2026 · 45,00\s€ · LUCE PROVA SPA[\s\S]*di solito LUCE di Lago/.test(banca) && /Pagati due volte\? \(1\)/.test(banca), 'riquadro Dalla banca: ' + banca.slice(0, 600).replace(/\n/g, ' / '));
  if (shotsDir) await page.locator('.ctn-sp-card', { hasText: 'Dalla banca' }).screenshot({ path: path.join(shotsDir, 'portafoglio-banca.png') });
  await page.click('[data-ctn=ecreg]');
  await page.waitForSelector('#ctnForm [name=importo]');
  const reg = await page.evaluate(() => ['casa', 'voce', 'importo'].map(n => document.querySelector(`#ctnForm [name=${n}]`).value).join('|'));
  expect(reg === 'LAGO|LUCE|45,00', 'modulo dalla banca: ' + reg);
  await page.click('[data-ctn=cancel]');
  await page.click('[data-ctn=ecign]');
  await page.waitForFunction(() => ctnState().ecIgnora.length === 1 && !/Addebiti di casa non registrati/.test(document.getElementById('ctnRoot').innerText));
  await page.evaluate(async () => { for (const id of ['h_b1', 'h_b2', 'ec_9999_2026-12-31']) await ctnDel(id); await ctnSaveCfg({ ecIgnora: [] }); });
  // "non e' un doppione": l'avviso sparisce e resta sparito
  await page.evaluate(async () => { for (const [id, d, chiave] of [['h_v1', '2026-06-10', ''], ['h_v2', '2026-09-10', 'comune:Z999']]) await ctnWrite(id, { tipo: 'spesa', casa: 'LAGO', voce: 'TARI', importo: 80, data: d, pagata: d, chiave }); });
  await page.waitForFunction(() => ctnDoppioni(ctnState().spese).size === 2 && /2 spese sembrano contate due volte/.test(document.getElementById('ctnRoot').innerText), null, { timeout: 5000 }).catch(async () => { throw new Error('doppione non segnalato: ' + await page.evaluate(() => [...ctnDoppioni(ctnState().spese).keys()].join(' '))); });
  await page.evaluate(() => document.querySelector('[data-ctn=vabene]').click());   // il link e' nell'elenco chiuso
  await page.waitForFunction(() => ctnState().vaBene.length === 1 && !/contate due volte|doppione\?/.test(document.getElementById('ctnRoot').innerText));
  await page.evaluate(async () => { for (const id of ['h_v1', 'h_v2']) await ctnDel(id); await ctnSaveCfg({ vaBene: [] }); });
  // un avviso gia' pagato non si riaggiunge
  await page.click('[data-ctn=newspesa]');
  await page.fill('#ctnForm [name=casa]', 'LAGO'); await page.fill('#ctnForm [name=voce]', 'TARI'); await page.fill('#ctnForm [name=importo]', '100'); await page.fill('#ctnForm [name=data]', '2026-11-30'); await page.uncheck('#ctnForm [name=pagata]');
  await page.click('#ctnForm [type=submit]');
  await page.waitForFunction(() => /già registrata come pagata/.test(document.getElementById('ctnErr').textContent));
  await page.click('[data-ctn=cancel]');
  // filtri per casa e categoria
  await page.selectOption('#ctnSpCasa', 'lago');
  await page.waitForFunction(() => ctnSpeseFiltro.casa === 'lago' && /con i filtri \(1\)/.test(document.querySelector('[data-ctn-det=spelenco]').innerText));
  await page.selectOption('#ctnSpVoce', 'tari');
  await page.waitForFunction(() => ctnSpeseFiltro.voce === 'tari' && /102,50/.test(document.querySelector('.fc-tiles').innerText));
  await page.click('[data-ctn=spfiltro]');
  await page.waitForFunction(() => !ctnSpeseFiltro.casa && !ctnSpeseFiltro.voce && /\(2\)/.test(document.querySelector('[data-ctn-det=spelenco] summary').innerText));
  // tabella di ogni casa: gli ultimi 5 anni
  const intest = await page.evaluate(() => [...document.querySelector('.ctn-anni.fatt-th').children].map(x => x.textContent).join('|'));
  const y0 = new Date().getFullYear();
  if (shotsDir) await page.locator('.ctn-sp-card').nth(1).screenshot({ path: shotsDir + '/spese-casa-anni.png' });
  expect(intest.endsWith([0, 1, 2, 3, 4].map(i => y0 - i).join('|') + '|Ultima'), 'colonne degli anni: ' + intest);
  // clic su una voce: le spese che la compongono, con il loro PDF
  await page.click('[data-ctn=spvoce][data-id="mare/luce"]');
  await page.waitForSelector('.ctn-spdett');
  const dett = await page.evaluate(() => ({ t: document.querySelector('.ctn-spdett').innerText, pdf: document.querySelectorAll('.ctn-spdett [data-ctn=pdfspesa]').length }));
  expect(/2026: una spesa, 45,60/.test(dett.t) && /45,60/.test(dett.t) && dett.pdf === 1 && /2025: (nessuna spesa|[^:\n]+ dal foglio Excel)/.test(dett.t), 'dettaglio della voce: ' + JSON.stringify(dett));
  if (shotsDir) await page.locator('.ctn-spdett').screenshot({ path: shotsDir + '/spese-voce-mesi.png' });
  const mesi = await page.evaluate(() => [...document.querySelectorAll('.ctn-spdett .ctn-12m')[0].children].map(d => d.className + ':' + d.querySelector('strong').textContent));
  // la bolletta di 45,60 per settembre-ottobre: divisa sui due mesi; gli altri mesi passati vuoti (meno della meta' pieni: non segnati)
  expect(mesi[8] === 'pieno:22,80' && mesi[9] === 'pieno:22,80' && mesi[0] === ':—' && mesi[11] === (new Date().getMonth() === 11 ? ':—' : 'futuro:'), 'mesi della voce: ' + mesi.join(' '));
  await page.click('[data-ctn=spvoce][data-id="mare/luce"]');
  await page.waitForFunction(() => !document.querySelector('.ctn-spdett'));
  // con la voce presente in quasi tutti i mesi, quello dimenticato si vede
  const buco = await page.evaluate(() => { const st = ctnState(); st.spese = ['01','02','03','05','06','07','08'].map((m, i) => ({ id: 'g' + i, casa: 'MARE', voce: 'GAS', importo: 10, data: `2026-${m}-15`, pagata: `2026-${m}-15`, dal: `2026-${m}-01`, al: `2026-${m}-10` }));
    const d = document.createElement('div'); ctnSpVoci.add('mare/gas'); d.innerHTML = ctnSpeseHtml(st, null); ctnSpVoci.delete('mare/gas');
    return [...d.querySelectorAll('.ctn-spdett .ctn-12m')[0].children].slice(0, 6).map(x => x.className).join(' '); });
  expect(buco === 'pieno pieno pieno manca pieno pieno', 'mese dimenticato segnato: ' + buco);
  if (shotsDir) { await page.evaluate(() => { const st = ctnState(); st.spese = ['01','02','03','05','06','07','08'].map((m, i) => ({ id: 'g' + i, casa: 'MARE', voce: 'GAS', importo: 10 + i, data: `2026-${m}-15`, pagata: `2026-${m}-15`, dal: `2026-${m}-01`, al: `2026-${m}-10` }));
    ctnSpVoci.add('mare/gas'); const d = document.createElement('div'); d.id = 'provaMesi'; d.className = 'card'; d.innerHTML = ctnSpeseHtml(st, null); document.getElementById('ctnRoot').prepend(d); ctnSpVoci.delete('mare/gas'); });
    await page.locator('#provaMesi .ctn-spdett').first().screenshot({ path: shotsDir + '/spese-voce-buco.png' }); await page.evaluate(() => { document.getElementById('provaMesi').remove(); }); }
  // elenco, modifica ed eliminazione con il PDF
  const id = await page.evaluate(() => ctnState().spese.find(x => x.voce === 'LUCE').id), pdfPath = await page.evaluate(id => ctnDocs.get(id).pdf[0].path, id);
  await page.evaluate(() => { document.querySelector('[data-ctn-det=spelenco]').open = true; });
  await page.click(`[data-ctn=editspesa][data-id="${id}"]`);
  await page.click('[data-ctn=ask][data-id=delspesa]'); await page.click('[data-ctn=delspesa]');
  await page.waitForFunction(([id, p]) => !ctnDocs.has(id) && !window.__fake.files.has(p), [id, pdfPath]);
  await page.setViewportSize({ width: 390, height: 844 });
  await show_(page, 'contenitori');
  await page.evaluate(() => document.querySelectorAll('[data-ctn-det]').forEach(d => { d.open = true; }));
  const w = await page.evaluate(() => ({ s: document.getElementById('main').scrollWidth, c: document.getElementById('main').clientWidth }));
  if (shotsDir) await page.screenshot({ path: path.join(shotsDir, 'spese-case-telefono.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(w.s <= w.c + 1, `pagina più larga dello schermo: ${w.s} > ${w.c}`);
  expect(await page.evaluate(() => ctnPagina) === 'costi', 'dopo aver salvato una spesa si resta nella pagina dei costi');
  await page.click('[data-ctn=pagina][data-id=""]');
  await page.waitForFunction(() => !ctnPagina && document.querySelector('.ctn-hero, .ctn-grid, #ctnRoot') && !document.querySelector('#ctnSpCasa'));
});

await test('portafoglio cifrato: password, dati e PDF illeggibili su Firebase, blocco, recupero, copie di sicurezza', async () => {
  await show_(page, 'contenitori', "ctnPagina = ''; ctnOpen.add('cifra')");
  const prima = await page.evaluate(async () => {
    CTN_KDF_ITER = 2000;   // nei controlli: abbastanza per provare, senza attese
    const tutti = window.__fake.docs('contenitori');
    window.__fake.files.set('users/x/contenitori/h_cif.pdf', new Blob(['%PDF-1.4 bolletta segreta']));
    await ctnWrite('h_cif', { tipo: 'spesa', casa: 'LAGO', voce: 'LUCE', importo: 12.34, data: '2026-12-01', pagata: '2026-12-01', fornitore: 'Luce Segreta SpA', pdf: [{ path: 'users/x/contenitori/h_cif.pdf', nome: 'bolletta-segreta.pdf' }] });
    renderMain();
    return tutti;
  });
  const txt = () => page.evaluate(() => document.getElementById('ctnRoot').innerText);
  const invia = async (form, campi) => { for (const [k, v] of Object.entries(campi)) await page.fill(`[data-cifra=${form}] [name=${k}]`, v); await page.click(`[data-cifra=${form}] [type=submit]`); };
  // password troppo corta, poi giusta: chiave di recupero da salvare prima di cifrare
  await invia('prepara', { pwd: 'corta', ripeti: 'corta' });
  await page.waitForFunction(() => /almeno 10 caratteri/.test(document.querySelector('[data-cifra=prepara] .ctn-cifra-err').textContent));
  await invia('prepara', { pwd: 'password di prova', ripeti: 'password di prova' });
  await page.waitForSelector('#ctnRecCode');
  const rec = (await page.textContent('#ctnRecCode')).trim();
  expect(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/.test(rec), 'chiave di recupero: ' + rec);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-ctn=recscarica]')]);
  expect(fs.readFileSync(await dl.path(), 'utf8').includes(rec) && dl.suggestedFilename() === 'chiave-recupero-portafoglio.txt', 'file della chiave di recupero');
  await page.click('[data-ctn=cifra]');
  await page.waitForFunction(() => /Prima salva la chiave/.test(document.getElementById('ctnCifraErr').textContent));
  await page.check('#ctnRecOk');
  await page.click('[data-ctn=cifra]');
  await page.waitForFunction(() => /il Portafoglio è cifrato/.test(document.getElementById('ctnRoot').innerText), null, { timeout: 30000 }).catch(async () => { throw new Error('cifratura non finita: ' + (await txt()).slice(-600)); });
  // su Firebase: solo id casuali e testo cifrato; nell'app tutto come prima; il PDF cifrato si riapre
  const dopo = await page.evaluate(async () => {
    const p = ctnDocs.get('h_cif').pdf[0], fuori = await (await fetch(await firebase.storage().ref(p.path).getDownloadURL())).text();
    return { docs: window.__fake.docs('contenitori'), n: ctnDocs.size, p, vecchio: window.__fake.files.has('users/x/contenitori/h_cif.pdf'), fuori, dentro: new TextDecoder().decode(await ctnPdfByte(p)) };
  });
  expect(dopo.docs.every(d => d.id === '_cifra' || (/^c_[0-9a-f]{32}$/.test(d.id) && Object.keys(d).sort().join() === 'e,id')), 'documenti non cifrati: ' + dopo.docs.filter(d => d.id !== '_cifra' && !d.e).map(d => d.id).join(' '));
  expect(!/LAGO|Segreta|12\.34|bolletta|config|h_cif/.test(JSON.stringify(dopo.docs)), 'dati leggibili su Firebase');
  expect(dopo.n === prima.length + 1, `documenti nell'app: ${dopo.n} invece di ${prima.length + 1}`);
  expect(dopo.p.cif === 1 && /\.bin$/.test(dopo.p.path) && !dopo.vecchio && !dopo.fuori.includes('PDF') && dopo.dentro === '%PDF-1.4 bolletta segreta', 'PDF cifrato: ' + JSON.stringify([dopo.p, dopo.vecchio, dopo.dentro]));
  await page.evaluate(() => ctnWrite('v_cif', { tipo: 'movimento', data: '2026-12-02', contenitore: 'inps', importo: 7, nota: 'nota segreta' }));
  expect(!JSON.stringify(await page.evaluate(() => window.__fake.docs('contenitori'))).includes('nota segreta'), 'nuovo documento scritto in chiaro');
  expect(!/ancora in chiaro/.test(await txt()), 'dopo la cifratura risultano documenti in chiaro');
  if (shotsDir) await page.locator('[data-ctn-det=cifra]').screenshot({ path: path.join(shotsDir, 'portafoglio-cifrato.png') });
  // copie di sicurezza: il Portafoglio in chiaro si toglie dopo la conferma
  await page.click('[data-ctn=ask][data-id=bkp]'); await page.click('[data-ctn=pulisci]');
  await page.waitForFunction(() => /tolto da 2 copie/.test(document.getElementById('ctnRoot').innerText) && ctnCifraDoc.backupPuliti);
  expect(backupCalls.includes('POST pulisci'), 'pulizia delle copie non chiesta: ' + backupCalls.join(', '));
  // bloccato: niente dati; password sbagliata; giusta e ricordata sul dispositivo
  await page.click('[data-ctn=blocca]');
  await page.waitForSelector('[data-cifra=apri]');
  expect(await page.evaluate(() => ctnDocs.size === 0 && ctnState().spese.length === 0 && !document.querySelector('[data-ctn-drop]')), 'dati visibili con il Portafoglio bloccato');
  if (shotsDir) await page.locator('#ctnRoot').screenshot({ path: path.join(shotsDir, 'portafoglio-bloccato.png') });
  await page.uncheck('[data-cifra=apri] [name=ricorda]'); await invia('apri', { pwd: 'password sbagliata' });
  await page.waitForFunction(() => /Password sbagliata/.test(document.querySelector('[data-cifra=apri] .ctn-cifra-err').textContent));
  await page.check('[data-cifra=apri] [name=ricorda]'); await invia('apri', { pwd: 'password di prova' });
  await page.waitForFunction(() => ctnDocs.get('h_cif') && ctnDocs.get('v_cif') && document.querySelector('[data-ctn-det=cifra]'));
  expect(await page.evaluate(async () => { ctnK = null; ctnProvato = false; ctnDecCache.clear(); await ctnApplica(); return !!(ctnK && ctnDocs.get('h_cif')); }), 'la chiave ricordata sul dispositivo non apre il Portafoglio');
  // password dimenticata: chiave di recupero e nuova password
  await page.click('[data-ctn=blocca]'); await page.waitForSelector('[data-cifra=apri]');
  expect(await page.evaluate(async () => { ctnK = null; ctnProvato = false; await ctnApplica(); return !ctnK; }), 'dopo "Blocca" la chiave è rimasta sul dispositivo');
  await page.click('#ctnRoot details summary');
  await invia('recupera', { rec: 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF', nuova: 'nuova password 1', ripeti: 'nuova password 1' });
  await page.waitForFunction(() => /Chiave di recupero sbagliata/.test(document.querySelector('[data-cifra=recupera] .ctn-cifra-err').textContent));
  await invia('recupera', { rec: rec.toLowerCase().replace(/-/g, ' '), nuova: 'nuova password 1', ripeti: 'nuova password 1' });
  await page.waitForFunction(() => ctnDocs.get('h_cif') && /Nuova password impostata/.test(document.getElementById('ctnRoot').innerText));
  // cambio della password; la vecchia non apre piu'
  await page.click('[data-ctn-det=cifra] details summary');
  await invia('cambia', { vecchia: 'nuova password 1', nuova: 'terza password', ripeti: 'terza password' });
  await page.waitForFunction(() => /Password cambiata/.test(document.getElementById('ctnRoot').innerText));
  await page.click('[data-ctn=blocca]'); await page.waitForSelector('[data-cifra=apri]');
  await invia('apri', { pwd: 'nuova password 1' });
  await page.waitForFunction(() => /Password sbagliata/.test(document.querySelector('[data-cifra=apri] .ctn-cifra-err').textContent));
  await invia('apri', { pwd: 'terza password' });
  await page.waitForFunction(() => ctnDocs.get('h_cif'));
  // si torna al Portafoglio in chiaro di prima, per i controlli che seguono
  await page.evaluate(async prima => {
    for (const d of window.__fake.docs('contenitori')) await db.collection('contenitori').doc(d.id).delete();
    ctnBlocca(); ctnCifraDoc = null; ctnProvato = false; ctnCifraNota = ''; CTN_KDF_ITER = 600000;
    for (const { id, ...d } of prima) window.__fake.put('contenitori', id, d);
  }, prima);
  await page.waitForFunction(n => ctnDocs.size === n && !ctnDocs.has('h_cif'), prima.length);
});

await ctx.close();
await browser.close();
server.close();
const failed = results.filter(r => !r[0]);
console.log(failed.length ? `\n${failed.length} controlli NON superati su ${results.length}.` : `\nTutti i ${results.length} controlli superati.`);
process.exit(failed.length ? 1 : 0);
