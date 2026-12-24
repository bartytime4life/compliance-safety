// Dates, recordkeeping rules and the list of what needs attention. Everything
// here is plain arithmetic on the records, so each rule can be tested alone.
// References are to 29 CFR 1904, the federal OSHA recordkeeping rule.

export const outcomes = {
  none:'No treatment needed', first_aid:'First aid only', medical:'Medical treatment beyond first aid',
  consciousness:'Loss of consciousness', diagnosis:'Diagnosed cancer, chronic disease, fracture or punctured eardrum',
  restricted:'Restricted work or job transfer', away:'Days away from work', death:'Death'
};
export const categories = { injury:'Injury', skin:'Skin disorder', respiratory:'Respiratory condition',
  poisoning:'Poisoning', hearing:'Hearing loss', other:'All other illnesses' };
export const severeKinds = { death:'Death', hospital:'In-patient hospitalization', amputation:'Amputation', eye:'Loss of an eye' };
// 1904.39(a): hours to report. 1904.39(b)(6): only when it happens this soon after the incident.
const reportWithin = { death:8, hospital:24, amputation:24, eye:24 };
const happensWithin = { death:30 * 24, hospital:24, amputation:24, eye:24 };
export const dayCap = 180; // 1904.7(b)(3)(vii)
const reviewDays = 7; // 1904.29(b)(3)

const dayMs = 86400000;
export const addDays = (day, n) => new Date(Date.parse(day) + n * dayMs).toISOString().slice(0, 10);
export const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / dayMs);
export function addMonths(day, n, anchor = Number(day.slice(8))) {
  const [y, m] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0));
  last.setUTCDate(Math.min(anchor, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}
export const isDay = value => typeof value === 'string' && /^(19|20)\d\d-\d\d-\d\d$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

// The wall clock at the site, as YYYY-MM-DDTHH:MM.
export function wallClock(ms, zone) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit',
    hour:'2-digit', minute:'2-digit' }).format(ms).replace(' ', 'T');
}
// The moment a wall-clock time at the site happened. Two passes settle daylight saving changes.
export function instant(local, zone) {
  const wanted = Date.parse(local + 'Z');
  let ms = wanted;
  for (let i = 0; i < 2; i++) ms += wanted - Date.parse(wallClock(ms, zone) + 'Z');
  return ms;
}

export const isCase = incident => ['injury','illness'].includes(incident.type);
export const recordable = incident => incident.state !== 'void' && isCase(incident) && !!incident.review?.work_related &&
  incident.review.new_case && !['none','first_aid'].includes(incident.review.outcome);

// When OSHA has to hear about a severe event, or why it does not.
export function severeStatus(incident, event, zone, now) {
  const start = instant(incident.date + 'T' + (incident.time || '00:00'), zone);
  // Without a time of day, allow for the latest moment it could have been.
  const slack = incident.time ? 0 : 24 * 3600000 - 60000;
  const reportable = instant(event.happened, zone) - start - slack <= happensWithin[event.kind] * 3600000;
  const deadline = instant(event.learned, zone) + reportWithin[event.kind] * 3600000;
  const state = event.reported ? 'reported' : event.exempt ? 'exempt' : !reportable ? 'outside' : now > deadline ? 'late' : 'open';
  return { state, deadline, due:wallClock(deadline, zone) };
}

const column = outcome => ({ death:'G', away:'H', restricted:'I' })[outcome] ?? 'J';
export function capped(review) {
  const away = Math.min(dayCap, review.days_away);
  return { away, restricted:Math.min(dayCap - away, review.days_restricted) };
}
// The cases for one year, in the columns of the OSHA 300 log.
export function logFor(year, incidents, people) {
  return incidents.filter(i => recordable(i) && i.date.startsWith(year + '-'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map(i => {
      const person = people.find(p => p.id === i.person), days = capped(i.review);
      return { id:i.id, name:i.review.private ? 'Privacy case' : person?.name ?? '', job:person?.job ?? '', date:i.date, place:i.place,
        description:i.review.log_text, column:column(i.review.outcome), ...days, category:i.review.category };
    });
}
export function summaryFor(year, rows, hours) {
  const count = test => rows.filter(test).length, total = key => rows.reduce((n, r) => n + r[key], 0);
  const dart = count(r => 'HI'.includes(r.column));
  const rate = n => hours?.hours ? Math.round(n * 200000 / hours.hours * 100) / 100 : null;
  return { year:Number(year), G:count(r => r.column === 'G'), H:count(r => r.column === 'H'), I:count(r => r.column === 'I'),
    J:count(r => r.column === 'J'), K:total('away'), L:total('restricted'),
    M:Object.fromEntries(Object.keys(categories).map(c => [c, count(r => r.category === c)])),
    employees:hours?.employees ?? null, hours:hours?.hours ?? null, trir:rate(rows.length), dart:rate(dart) };
}

// Where one person stands on one course.
export function trainingStatus(person, course, certificates, today) {
  const held = certificates.filter(c => !c.void && c.person === person.id && c.course === course.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))[0];
  const needed = course.departments === 'all' || course.departments.includes(person.department);
  if (!held) return { state:needed ? 'missing' : 'none', needed };
  const expires = course.months ? addMonths(held.date, course.months) : null;
  const state = !expires ? 'current' : expires < today ? 'expired' : daysBetween(today, expires) <= 30 ? 'expiring' : 'current';
  return { state, needed, date:held.date, expires, id:held.id };
}

const soon = 7;
// One list of everything that is late, due soon or missing. A severe event leads it.
export function attention(book, now, zone, user) {
  const today = wallClock(now, zone).slice(0, 10), lead = user.role === 'lead', list = [];
  const live = kind => book[kind].filter(r => !['void','archived'].includes(r.state));
  const add = (level, record, page, title, detail, due = null, owner = null) => list.push({ level, page, id:record.id, title, detail, due, owner });
  const dueLevel = due => due < today ? 'late' : daysBetween(today, due) <= soon ? 'soon' : null;

  if (lead) for (const i of live('incident')) {
    for (const event of i.severe) {
      const s = severeStatus(i, event, zone, now);
      if (['late','open'].includes(s.state)) add('urgent', i, 'incidents', 'Report to OSHA: ' + severeKinds[event.kind].toLowerCase(),
        i.id + ' · ' + i.place, s.due);
    }
    if (i.urgent && !i.severe.length && !i.review) add('urgent', i, 'incidents', 'Check now whether OSHA must be told',
      i.id + ' was reported as a death, hospital admission, amputation or eye loss.');
    if (i.state === 'reported') {
      const due = addDays(i.reported_on, reviewDays);
      add(due < today ? 'late' : 'soon', i, 'incidents', 'Review ' + (isCase(i) ? 'a reported ' + i.type : 'a report'), i.id + ' · ' + i.title, due);
    }
  }
  for (const a of live('action')) {
    if (a.state === 'open' && a.due && dueLevel(a.due)) add(dueLevel(a.due), a, 'actions', a.title, a.id + ' · corrective action', a.due, a.owner);
    if (a.state === 'open' && !a.owner && lead) add('soon', a, 'actions', 'Give someone this action', a.id + ' · ' + a.title, a.due);
    if (a.state === 'done' && lead) add('soon', a, 'actions', 'Check that this was fixed', a.id + ' · ' + a.title, null, null);
  }
  for (const c of live('checklist')) if (c.next && dueLevel(c.next))
    add(dueLevel(c.next), c, 'inspections', c.name, 'Inspection · ' + c.place, c.next, c.owner);
  for (const d of live('deadline')) if (d.state === 'active' && (dueLevel(d.due) || daysBetween(today, d.due) <= d.warn_days))
    add(dueLevel(d.due) ?? 'soon', d, 'deadlines', d.title, d.id + ' · ' + d.group, d.due, d.owner);
  const people = live('person');
  for (const course of live('course')) {
    const states = people.map(p => trainingStatus(p, course, book.certificate, today)).filter(s => s.needed);
    const gaps = states.filter(s => ['missing','expired'].includes(s.state)).length, ending = states.filter(s => s.state === 'expiring').length;
    const people_ = n => n === 1 ? '1 person' : n + ' people';
    if (gaps) add('late', course, 'training', course.name, people_(gaps) + ' without current training');
    if (ending) add('soon', course, 'training', course.name, people_(ending) + (ending === 1 ? ' expires' : ' expire') + ' within 30 days');
  }
  for (const c of live('chemical')) if (!c.sheet) add('late', c, 'chemicals', 'Safety data sheet missing: ' + c.name, c.id + ' · ' + c.place);
  const rank = { urgent:0, late:1, soon:2 };
  return list.sort((a, b) => rank[a.level] - rank[b.level] || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id.localeCompare(b.id));
}
