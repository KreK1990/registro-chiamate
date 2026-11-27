const crypto = require('crypto');
const admin = require('firebase-admin');

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    }),
  });
}
const db = admin.firestore();

// Gli appuntamenti sono salvati come ora locale italiana ("YYYY-MM-DDTHH:MM"),
// quindi il feed li dichiara esplicitamente in Europe/Rome: senza TZID Google
// Calendar tende a interpretarli come UTC e li sposta di 1-2 ore.
const TZID = 'Europe/Rome';
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  'TZID:Europe/Rome',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:+0100',
  'TZOFFSETTO:+0200',
  'TZNAME:CEST',
  'DTSTART:19700329T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:+0200',
  'TZOFFSETTO:+0100',
  'TZNAME:CET',
  'DTSTART:19701025T030000',
  'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
].join('\r\n') + '\r\n';

function fullName(c) {
  if (c.cognome) return `${c.cognome} ${c.nome || ''}`.trim();
  if (c.nome) return c.nome;
  return c.azienda || c.telefono || c.email || '(senza nome)';
}
function fullAddress(c) {
  if (c.via || c.citta) return [c.via, c.citta].filter(Boolean).join(', ');
  return c.indirizzo || '';
}
function pad(n) { return String(n).padStart(2, '0'); }
// Legge "YYYY-MM-DDTHH:MM" come ora "da muro" (indipendente dal fuso del server).
function parseLocal(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(s || ''));
  if (!m) return null;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]));
}
function toICS(d) {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00`;
}
function icsEsc(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
function foldLine(line) {
  const max = 73;
  if (line.length <= max) return line;
  let out = line.slice(0, max);
  let rest = line.slice(max);
  while (rest.length > 0) {
    out += '\r\n ' + rest.slice(0, max - 1);
    rest = rest.slice(max - 1);
  }
  return out;
}
function tokenOk(given) {
  // trim: un copia-incolla può portarsi dietro spazi o a capo invisibili.
  const expected = (process.env.CALENDAR_TOKEN || '').trim();
  if (!expected || typeof given !== 'string') return false;
  const a = Buffer.from(given.trim());
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Trova l'archivio a cui appartiene il token:
// - token personale (generato dall'app, salvato in users/<uid>.calendarToken)
//   -> archivio di quell'utente, users/<uid>/contacts e users/<uid>/calls;
// - token storico CALENDAR_TOKEN (variabile d'ambiente Netlify) -> archivio
//   condiviso della versione mono-utente, finché esiste.
async function resolveArchive(token) {
  if (token.length >= 32) {
    const snap = await db.collection('users').where('calendarToken', '==', token).limit(1).get();
    if (!snap.empty) return snap.docs[0].ref;
  }
  if (tokenOk(token)) return db;
  return null;
}

exports.handler = async function (event) {
  // Il feed contiene dati personali dei clienti: accesso solo con un token valido.
  const token = String((event && event.queryStringParameters && event.queryStringParameters.token) || '').trim();

  try {
    const archive = await resolveArchive(token);
    if (!archive) {
      return { statusCode: 403, body: 'Accesso negato.' };
    }
    if (event && event.httpMethod === 'HEAD') {
      return {
        statusCode: 200,
        headers: { 'Content-Type': 'text/calendar; charset=utf-8' },
        body: '',
      };
    }
    const [contactsSnap, callsSnap, sopSnap, projectsSnap] = await Promise.all([
      archive.collection('contacts').get(),
      archive.collection('calls').get(),
      archive.collection('sopralluoghi').get(),
      archive.collection('projects').get(),
    ]);

    const contactsById = {};
    contactsSnap.forEach((doc) => { contactsById[doc.id] = doc.data(); });

    const events = [];
    callsSnap.forEach((doc) => {
      const k = doc.data();
      if (k.appuntamento) events.push({ id: doc.id, ...k });
    });

    const now = new Date();
    const dtstamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

    let ics = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Registro Chiamate//IT\r\nCALSCALE:GREGORIAN\r\nX-WR-CALNAME:Appuntamenti Registro\r\nX-WR-TIMEZONE:Europe/Rome\r\nREFRESH-INTERVAL;VALUE=DURATION:PT1H\r\nX-PUBLISHED-TTL:PT1H\r\n';   // X-PUBLISHED-TTL: lo legge Outlook
    ics += VTIMEZONE;

    events.forEach((k) => {
      const start = parseLocal(k.appuntamento);
      if (!start) return;
      const c = contactsById[k.contactId] || {};
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const summary = icsEsc(fullName(c) + (k.progetto ? ' - ' + k.progetto : ''));
      const desc = icsEsc([k.progetto, k.note].filter(Boolean).join('\n'));
      const loc = icsEsc(k.luogoAppt || fullAddress(c));   // luogo dell'incontro, se non e' la sede del cliente

      ics += 'BEGIN:VEVENT\r\n';
      ics += foldLine(`UID:${k.id}@registro-chiamate`) + '\r\n';
      ics += foldLine(`DTSTAMP:${dtstamp}`) + '\r\n';
      ics += foldLine(`DTSTART;TZID=${TZID}:${toICS(start)}`) + '\r\n';
      ics += foldLine(`DTEND;TZID=${TZID}:${toICS(end)}`) + '\r\n';
      ics += foldLine(`SUMMARY:${summary}`) + '\r\n';
      if (desc) ics += foldLine(`DESCRIPTION:${desc}`) + '\r\n';
      if (loc) ics += foldLine(`LOCATION:${loc}`) + '\r\n';
      // Avviso un'ora prima. Su iPhone suona solo se nel calendario in abbonamento
      // l'opzione "Rimuovi avvisi" e' disattivata.
      ics += 'BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT1H\r\n';
      ics += foldLine(`DESCRIPTION:${summary}`) + '\r\n';
      ics += 'END:VALARM\r\n';
      ics += 'END:VEVENT\r\n';
    });

    // Sopralluoghi: indirizzo del progetto collegato o quello indicato, durata scelta.
    const projectsById = {};
    projectsSnap.forEach((doc) => { projectsById[doc.id] = doc.data(); });
    sopSnap.forEach((doc) => {
      const s = doc.data();
      const start = parseLocal(s.quando);
      if (!start) return;
      const p = s.projectId && !s.personale ? projectsById[s.projectId] : null;
      const title = p ? [p.codice, p.nome].filter(Boolean).join(' ') : (s.titolo || fullAddress(s) || (s.personale ? 'Impegno personale' : 'Cantiere'));
      const end = new Date(start.getTime() + (Number(s.durata) || 60) * 60 * 1000);
      const summary = icsEsc((s.giroRegali ? 'Regali - ' : s.personale ? 'Personale - ' : 'Sopralluogo - ') + title);
      const loc = icsEsc(p && fullAddress(p) ? fullAddress(p) : fullAddress(s));
      ics += 'BEGIN:VEVENT\r\n';
      ics += foldLine(`UID:sop-${doc.id}@registro-chiamate`) + '\r\n';
      ics += foldLine(`DTSTAMP:${dtstamp}`) + '\r\n';
      ics += foldLine(`DTSTART;TZID=${TZID}:${toICS(start)}`) + '\r\n';
      ics += foldLine(`DTEND;TZID=${TZID}:${toICS(end)}`) + '\r\n';
      ics += foldLine(`SUMMARY:${summary}`) + '\r\n';
      if (s.note) ics += foldLine(`DESCRIPTION:${icsEsc(s.note)}`) + '\r\n';
      if (loc) ics += foldLine(`LOCATION:${loc}`) + '\r\n';
      ics += 'BEGIN:VALARM\r\nACTION:DISPLAY\r\nTRIGGER:-PT1H\r\n';
      ics += foldLine(`DESCRIPTION:${summary}`) + '\r\n';
      ics += 'END:VALARM\r\n';
      ics += 'END:VEVENT\r\n';
    });

    ics += 'END:VCALENDAR\r\n';

    const headers = {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="appuntamenti.ics"',
      'Content-Length': String(Buffer.byteLength(ics, 'utf8')),
      'Cache-Control': 'no-cache, max-age=0',
    };

    return {
      statusCode: 200,
      headers,
      body: ics,
    };
  } catch (err) {
    return { statusCode: 500, body: 'Errore generazione calendario: ' + err.message };
  }
};
