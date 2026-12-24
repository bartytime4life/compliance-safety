import { categories, dayCap, isCase, logFor, outcomes, recordable, severeKinds, severeStatus, summaryFor, trainingStatus, attention, wallClock, daysBetween } from './rules.mjs';
import { signals, types, visible } from './records.mjs';

export const options = { types, outcomes, categories, severe:severeKinds, signals, dayCap };

function months(incidents, today) {
  const [year, month] = today.split('-').map(Number);
  return Array.from({ length:12 }, (_, n) => {
    const key = new Date(Date.UTC(year, month - 12 + n, 1)).toISOString().slice(0, 7);
    const own = incidents.filter(i => i.state !== 'void' && i.date.startsWith(key)), cases = own.filter(isCase);
    const serious = cases.filter(recordable).length;
    return { month:key, recordable:serious, other:cases.length - serious, near:own.length - cases.length };
  });
}

export function logYear(book, year) {
  const rows = logFor(year, book.incident, book.person);
  return { rows, summary:summaryFor(year, rows, book.year.find(y => y.year === Number(year))),
    waiting:book.incident.filter(i => i.state === 'reported' && isCase(i) && i.date.startsWith(year + '-')).length };
}

// Everything the page shows, limited to what this person may see.
export function stateFor(book, user, now, zone) {
  const local = wallClock(now, zone), today = local.slice(0, 10), lead = user.role === 'lead';
  const training = {};
  let needed = 0, held = 0;
  const courses = book.course.filter(c => c.state === 'active');
  for (const p of book.person.filter(p => p.state === 'active')) {
    training[p.id] = {};
    for (const c of courses) {
      const s = training[p.id][c.id] = trainingStatus(p, c, book.certificate, today);
      if (s.needed) { needed++; if (['current','expiring'].includes(s.state)) held++; }
    }
  }
  const last = book.incident.filter(recordable).map(i => i.date).sort().at(-1);
  const years = [...new Set([today.slice(0, 4), ...book.incident.filter(isCase).map(i => i.date.slice(0, 4)), ...book.year.map(y => String(y.year))])].sort().reverse();
  return { user, today, local, options, training, attention:attention(book, now, zone, user),
    stats:{ sinceRecordable:last ? daysBetween(last, today) : null, lastRecordable:last ?? null,
      unreviewed:book.incident.filter(i => i.state === 'reported' && isCase(i)).length, needed, held, months:months(book.incident, today) },
    logs:lead ? Object.fromEntries(years.map(y => [y, logYear(book, y)])) : null,
    records:{ ...book, year:undefined, certificate:book.certificate.filter(c => !c.void),
      incident:book.incident.filter(i => lead || i.state !== 'void').map(i => {
        const seen = visible(i, user);
        return lead ? { ...seen, recordable:recordable(i), severe:i.severe.map(s => ({ ...s, status:severeStatus(i, s, zone, now) })) } : seen;
      }) } };
}

// Spreadsheet programs run cells that start like a formula, so those get a quote mark first.
export function csv(rows) {
  const cell = value => {
    const raw = String(value ?? ''), safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]/.test(raw) ? "'" + raw : raw;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
export function logCsv({ rows }) {
  const mark = (r, c) => r.column === c ? 'X' : '';
  return csv([['(A) Case no.','(B) Employee','(C) Job title','(D) Date of injury or onset','(E) Where it occurred','(F) Description','(G) Death','(H) Days away','(I) Job transfer or restriction','(J) Other recordable','(K) Days away from work','(L) Days on transfer or restriction',
    ...Object.values(categories).map((c, n) => `(M${n + 1}) ${c}`)],
  ...rows.map(r => [r.id, r.name, r.job, r.date, r.place, r.description, ...['G','H','I','J'].map(c => mark(r, c)), r.away, r.restricted,
    ...Object.keys(categories).map(c => r.category === c ? 'X' : '')])]);
}
