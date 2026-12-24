import { requireThat } from './problem.mjs';
import { addDays, addMonths, categories, isCase, isDay, outcomes, severeKinds, wallClock } from './rules.mjs';

// Prefixes that no other app in the suite uses (docs/alignment/ids.json there).
const prefixes = { person:'EMP', incident:'INC', action:'CAP', checklist:'CHK', inspection:'INS',
  course:'TRN', certificate:'CERT', chemical:'CHEM', deadline:'DUE' };
export const kinds = [...Object.keys(prefixes), 'year'];
export const types = { injury:'Injury', illness:'Illness', near_miss:'Near miss', property:'Property damage', environmental:'Spill or release' };
export const signals = { danger:'Danger', warning:'Warning', none:'No signal word' };

// Field checks. Each returns the value to store or explains what to change.
function text(value, name, max = 200, needed = true) {
  const clean = value === undefined || value === null ? '' : value;
  requireThat(typeof clean === 'string', `Check ${name}.`);
  const out = clean.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
  requireThat(out.length <= max, `Keep ${name} to ${max} characters.`);
  requireThat(out || !needed, `Enter ${name}.`);
  return out;
}
function day(value, name) { requireThat(isDay(value), `Enter ${name} as a date.`); return value; }
function past(value, name, today) { requireThat(day(value, name) <= today, `${name[0].toUpperCase() + name.slice(1)} cannot be in the future.`); return value; }
function whole(value, name, min, max) {
  const n = typeof value === 'string' && /^\d{1,12}$/.test(value.trim()) ? Number(value) : value;
  requireThat(Number.isInteger(n) && n >= min && n <= max, `Enter ${name} as a whole number from ${min} to ${max}.`);
  return n;
}
function pick(value, options, name) { requireThat(typeof value === 'string' && Object.hasOwn(options, value), `Choose ${name}.`); return value; }
function yes(value, name) { requireThat(typeof value === 'boolean', `Answer ${name}.`); return value; }
function moment(value, name, now) {
  requireThat(typeof value === 'string' && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(value) && isDay(value.slice(0, 10)), `Enter ${name} as a date and time.`);
  requireThat(value <= now, `${name[0].toUpperCase() + name.slice(1)} cannot be in the future.`);
  return value;
}
function lines(value, name, max) {
  const list = (Array.isArray(value) ? value : text(value, name, 6000).split('\n')).map(v => text(v, name, 160, false)).filter(Boolean);
  requireThat(list.length && list.length <= max, `Enter 1 to ${max} lines for ${name}.`);
  requireThat(new Set(list).size === list.length, `Each line in ${name} must be different.`);
  return list;
}

export class Book {
  constructor(db, accounts, zone) { this.db = db; this.accounts = accounts; this.zone = zone; }

  all() {
    const book = Object.fromEntries(kinds.map(k => [k, []]));
    for (const row of this.db.prepare('SELECT * FROM records ORDER BY id').all())
      book[row.kind].push({ id:row.id, version:row.version, ...JSON.parse(row.data) });
    return book;
  }
  get(id, kind) {
    const row = typeof id === 'string' && this.db.prepare('SELECT * FROM records WHERE id=?').get(id);
    requireThat(row && (!kind || row.kind === kind), 'That record was not found.', 404);
    return { id:row.id, kind:row.kind, version:row.version, ...JSON.parse(row.data) };
  }
  history(id) { return this.db.prepare('SELECT at,by,action,note FROM history WHERE id=? ORDER BY n DESC').all(id).map(r => ({ ...r })); }

  write(kind, id, version, data, log) {
    const json = JSON.stringify(data);
    if (version === 1) this.db.prepare('INSERT INTO records VALUES(?,?,?,?)').run(id, kind, version, json);
    else this.db.prepare('UPDATE records SET version=?,data=? WHERE id=?').run(version, json, id);
    this.db.prepare('INSERT INTO history(id,at,by,action,note,version,data) VALUES(?,?,?,?,?,?,?)')
      .run(id, new Date(log.now).toISOString(), log.user.login, log.action, log.note ?? '', version, json);
    return id;
  }
  add(kind, data, log) {
    const n = (this.db.prepare('SELECT last FROM counters WHERE kind=?').get(kind)?.last ?? 0) + 1;
    this.db.prepare('INSERT INTO counters VALUES(?,?) ON CONFLICT(kind) DO UPDATE SET last=excluded.last').run(kind, n);
    return this.write(kind, `${prefixes[kind]}-${String(n).padStart(4, '0')}`, 1, data, log);
  }
  change(record, data, log) {
    const { id, kind, version, ...old } = record;
    return this.write(kind, id, version + 1, { ...old, ...data }, log);
  }

  // Runs one change, or none of it.
  apply(input, user, now) {
    requireThat(user.role !== 'viewer', 'Your account can only read.', 403);
    const [kind, action] = String(input.do).split('.');
    const handler = Object.hasOwn(handlers, input.do) && handlers[input.do];
    requireThat(handler, 'Unknown change.');
    const open = ['incident.report','action.add','action.finish','action.note','inspection.add'];
    requireThat(user.role === 'lead' || open.includes(input.do), 'A safety lead has to do this.', 403);
    const local = wallClock(now, this.zone);
    const cx = { book:this, input, user, now, local, today:local.slice(0, 10),
      log:(name, note) => ({ user, now, action:name, note }),
      owner:value => {
        if (!value) return null;
        const account = typeof value === 'string' && this.accounts.user(value);
        requireThat(account && account.role !== 'viewer', 'Choose an owner from the team.');
        return account.login;
      } };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      let record = null;
      if (input.id !== undefined) {
        record = this.get(input.id, kind);
        requireThat(record.version === input.version, 'Someone else changed this. Close it, look at the new version and try again.', 409);
        requireThat(record.state !== 'void', 'This record was voided.', 409);
      } else requireThat(['report','add','save','import'].includes(action), 'Choose a record.');
      const id = handler(cx, record);
      this.db.exec('COMMIT');
      return id;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
}

const save = (cx, kind, record, data, fresh = {}) => record
  ? cx.book.change(record, data, cx.log('Edited')) : cx.book.add(kind, { ...data, ...fresh }, cx.log('Added'));
const archive = name => (cx, record) => {
  requireThat(record.state !== 'done', 'This is already finished.');
  const back = record.state === 'archived';
  return cx.book.change(record, { state:back ? 'active' : 'archived' }, cx.log(back ? 'Put back in use' : name));
};

function incidentFields({ book, input, today, local }) {
  const type = pick(input.type, types, 'what kind of event it was');
  const date = past(input.date, 'the date it happened', today);
  const time = input.time ? text(input.time, 'the time', 5) : '';
  requireThat(!time || /^([01]\d|2[0-3]):[0-5]\d$/.test(time), 'Enter the time as hours and minutes.');
  requireThat(!time || date + 'T' + time <= local, 'The time cannot be in the future.');
  const person = input.person ? book.get(input.person, 'person').id : null;
  return { type, date, time, person, place:text(input.place, 'where it happened', 80), title:text(input.title, 'what happened', 120),
    detail:text(input.detail, 'the details', 4000, false), response:text(input.response, 'what was done', 2000, false) };
}
const keepsSevere = (record, type) => requireThat(!record.severe.length || isCase({ type }),
  'This has a death, hospital admission, amputation or eye loss on it. Keep it as an injury or illness.');
function actionFields({ book, input, owner, user }) {
  const source = input.source ? book.get(input.source).id : null;
  // Members raise actions. A lead decides who does them and by when.
  const lead = user.role === 'lead';
  return { title:text(input.title, 'what has to be done', 160), detail:text(input.detail, 'the details', 2000, false), source,
    owner:lead ? owner(input.owner) : null, due:lead && input.due ? day(input.due, 'the due date') : null,
    priority:pick(input.priority ?? 'normal', { high:1, normal:1 }, 'a priority') };
}
const openActions = (book, id) => book.all().action.filter(a => a.source === id && ['open','done'].includes(a.state));

const handlers = {
  'person.save'(cx, record) {
    return save(cx, 'person', record, { name:text(cx.input.name, 'a name', 80), job:text(cx.input.job, 'a job title', 80),
      department:text(cx.input.department, 'a department', 60) }, { state:'active' });
  },
  'person.archive':archive('Marked as left'),

  'incident.report'(cx) {
    const data = incidentFields(cx);
    return cx.book.add('incident', { ...data, urgent:cx.input.urgent === true, state:'reported', reported_by:cx.user.login, reported_on:cx.today,
      review:null, severe:[], closing:null }, cx.log('Reported'));
  },
  'incident.edit'(cx, record) {
    const data = incidentFields(cx);
    requireThat(!record.review || (data.type === record.type && data.person === record.person),
      'Review the event again before changing its type or person.');
    keepsSevere(record, data.type);
    return cx.book.change(record, data, cx.log('Edited the report'));
  },
  'incident.review'(cx, record) {
    const { input } = cx, type = pick(input.type, types, 'what kind of event it was');
    const person = input.person ? cx.book.get(input.person, 'person').id : null;
    keepsSevere(record, type);
    const review = { cause:text(input.cause, 'the cause', 3000, false), by:cx.user.login, on:cx.today };
    if (isCase({ type })) {
      review.work_related = yes(input.work_related, 'whether it is work-related');
      review.new_case = yes(input.new_case, 'whether it is a new case');
      review.outcome = pick(input.outcome, outcomes, 'the most serious outcome');
      review.category = type === 'injury' ? 'injury' : pick(input.category, categories, 'the kind of illness');
      requireThat(type === 'injury' || review.category !== 'injury', 'Choose the kind of illness.');
      review.days_away = whole(input.days_away ?? 0, 'days away', 0, 9999);
      review.days_restricted = whole(input.days_restricted ?? 0, 'days restricted', 0, 9999);
      review.private = input.private === true;
      requireThat(record.severe.every(s => s.kind !== 'death') || review.outcome === 'death', 'A death is on this record. Choose Death as the outcome.');
      if (review.outcome !== 'death') {
        requireThat((review.outcome === 'away') === review.days_away > 0,
          review.days_away ? 'With days away, the most serious outcome is Days away from work.' : 'Enter the days away so far.');
        requireThat(review.outcome === 'away' || (review.outcome === 'restricted') === review.days_restricted > 0,
          review.days_restricted ? 'With restricted days, the most serious outcome is Restricted work or job transfer.' : 'Enter the restricted days so far.');
      }
      const goesOnLog = review.work_related && review.new_case && !['none','first_aid'].includes(review.outcome);
      requireThat(!goesOnLog || person, 'Choose the employee. The log needs a name and job title.');
      review.log_text = text(input.log_text, 'the log description', 300, goesOnLog);
    }
    return cx.book.change(record, { type, person, review, state:record.state === 'reported' ? 'reviewed' : record.state },
      cx.log(record.review ? 'Reviewed again' : 'Reviewed'));
  },
  'incident.severe'(cx, record) {
    requireThat(isCase(record), 'Change this to an injury or illness first.');
    const kind = pick(cx.input.kind, severeKinds, 'what happened');
    requireThat(!record.severe.some(s => s.kind === kind), 'This is already on the record.');
    const happened = moment(cx.input.happened, 'the time it happened', cx.local), learned = moment(cx.input.learned, 'the time you learned of it', cx.local);
    requireThat(happened >= record.date + 'T' + (record.time || '00:00'), 'It cannot come before the event itself.');
    requireThat(learned >= happened, 'You cannot have learned of it before it happened.');
    const review = kind === 'death' && record.review ? { ...record.review, outcome:'death' } : record.review;
    return cx.book.change(record, { review, severe:[...record.severe, { kind, happened, learned, reported:null, reference:'', exempt:'' }] }, cx.log('Added: ' + severeKinds[kind]));
  },
  'incident.told'(cx, record) {
    const event = record.severe.find(s => s.kind === cx.input.kind);
    requireThat(event, 'Choose the event.');
    requireThat(!event.reported && !event.exempt, 'This is already settled.');
    const told = cx.input.told === true;
    const next = told ? { reported:moment(cx.input.reported, 'the time you told OSHA', cx.local), reference:text(cx.input.reference, 'who you spoke to or a reference', 200) }
      : { exempt:text(cx.input.exempt, 'why no report is needed', 500) };
    requireThat(!told || next.reported >= event.learned, 'The report cannot come before you learned of it.');
    return cx.book.change(record, { severe:record.severe.map(s => s === event ? { ...s, ...next } : s) },
      cx.log(told ? 'Reported to OSHA' : 'No OSHA report needed', next.reference ?? next.exempt));
  },
  'incident.close'(cx, record) {
    requireThat(record.state === 'reviewed', 'Review this first.');
    requireThat(record.review.cause, 'Add the cause to the review first.');
    requireThat(record.severe.every(s => s.reported || s.exempt), 'Settle the OSHA report first.');
    const open = openActions(cx.book, record.id);
    requireThat(!open.length, `Finish and check ${open.map(a => a.id).join(', ')} first.`);
    return cx.book.change(record, { state:'closed', closing:{ by:cx.user.login, on:cx.today } }, cx.log('Closed'));
  },
  'incident.reopen'(cx, record) {
    requireThat(record.state === 'closed', 'This is already open.');
    return cx.book.change(record, { state:'reviewed', closing:null }, cx.log('Opened again', text(cx.input.note, 'why', 500)));
  },
  'incident.void'(cx, record) {
    return cx.book.change(record, { state:'void' }, cx.log('Voided', text(cx.input.note, 'why', 500)));
  },

  'action.add'(cx) {
    return cx.book.add('action', { ...actionFields(cx), state:'open', raised_by:cx.user.login, done:null, checked:null }, cx.log('Added'));
  },
  'action.edit'(cx, record) {
    requireThat(record.state === 'open', 'Only open actions can be changed.');
    return cx.book.change(record, { ...actionFields(cx), source:record.source }, cx.log('Edited'));
  },
  'action.note'(cx, record) { return cx.book.change(record, {}, cx.log('Note', text(cx.input.note, 'a note', 1000))); },
  'action.finish'(cx, record) {
    requireThat(record.state === 'open', 'This action is not open.');
    requireThat(cx.user.role === 'lead' || record.owner === cx.user.login, 'Only the owner or a safety lead can finish this.', 403);
    const note = text(cx.input.note, 'what was done', 1000);
    return cx.book.change(record, { state:'done', done:{ by:cx.user.login, on:cx.today, note } }, cx.log('Finished', note));
  },
  // The person who did the work does not confirm it.
  'action.check'(cx, record) {
    requireThat(record.state === 'done', 'Finish this action first.');
    requireThat(record.done.by !== cx.user.login, 'Someone other than ' + record.done.by + ' has to check this.', 403);
    const good = yes(cx.input.good, 'whether it is fixed'), note = text(cx.input.note, 'what still needs work', 1000, !good);
    return cx.book.change(record, good ? { state:'closed', checked:{ by:cx.user.login, on:cx.today, note } } : { state:'open', done:null },
      cx.log(good ? 'Checked and closed' : 'Sent back', note));
  },
  'action.void'(cx, record) { return cx.book.change(record, { state:'void' }, cx.log('Voided', text(cx.input.note, 'why', 500))); },

  'checklist.save'(cx, record) {
    const { input } = cx, every = whole(input.every_days ?? 0, 'days between inspections', 0, 3660);
    return save(cx, 'checklist', record, { name:text(input.name, 'a name', 100), place:text(input.place, 'an area', 80), items:lines(input.items, 'the checklist', 60),
      every_days:every, next:input.next ? day(input.next, 'the next date') : null, owner:cx.owner(input.owner) }, { state:'active', last:null });
  },
  'checklist.archive':archive('Taken out of use'),
  'inspection.add'(cx) {
    const { input, today } = cx, list = cx.book.get(input.checklist, 'checklist');
    requireThat(list.state === 'active', 'This checklist is not in use.');
    requireThat(list.version === input.checklist_version, 'The checklist changed while you were filling it in. Open it again.', 409);
    const date = past(input.date, 'the inspection date', today);
    requireThat(Array.isArray(input.results) && input.results.length === list.items.length, 'Answer every line.');
    const results = input.results.map((r, n) => {
      const answer = pick(r?.answer, { pass:1, fail:1, na:1 }, `an answer for “${list.items[n]}”`);
      return { item:list.items[n], answer, note:text(r.note, `what is wrong with “${list.items[n]}”`, 500, answer === 'fail') };
    });
    const id = cx.book.add('inspection', { checklist:list.id, name:list.name, place:list.place, date, by:cx.user.login, results, state:'filed' }, cx.log('Filed'));
    // Each failed line becomes a corrective action, so nothing found is only written down.
    for (const r of results) if (r.answer === 'fail') cx.book.add('action', { title:'Failed check: ' + r.item.slice(0, 145), detail:r.note + '\n' + list.name + ', ' + list.place, source:id,
      owner:list.owner, due:addDays(today, 7), priority:'normal', state:'open', raised_by:cx.user.login, done:null, checked:null }, cx.log('Added', 'From ' + id));
    if (!list.last || date >= list.last) cx.book.change(list, { last:date, next:list.every_days ? addDays(date, list.every_days) : null }, cx.log('Inspected', id));
    return id;
  },

  'course.save'(cx, record) {
    const { input } = cx;
    const departments = input.departments === 'all' ? 'all' : Array.isArray(input.departments) ? input.departments.map(d => text(d, 'a department', 60)) : null;
    requireThat(departments, 'Choose who needs this training.');
    return save(cx, 'course', record, { name:text(input.name, 'a name', 100), months:whole(input.months ?? 0, 'months until it expires', 0, 240), departments,
      note:text(input.note, 'the note', 500, false) }, { state:'active' });
  },
  'course.archive':archive('Taken out of use'),
  'certificate.add'(cx) {
    const { input } = cx, course = cx.book.get(input.course, 'course'), date = past(input.date, 'the training date', cx.today);
    const trainer = text(input.trainer, 'who gave the training', 100);
    requireThat(Array.isArray(input.people) && input.people.length && input.people.length <= 500, 'Choose who was trained.');
    let id;
    for (const person of new Set(input.people)) id = cx.book.add('certificate',
      { course:course.id, person:cx.book.get(person, 'person').id, date, trainer }, cx.log('Recorded'));
    return id;
  },
  'certificate.void'(cx, record) { return cx.book.change(record, { void:true, state:'void' }, cx.log('Voided', text(cx.input.note, 'why', 500))); },

  'chemical.save'(cx, record) {
    const { input } = cx, sheet = text(input.sheet, 'the link or folder', 500, false);
    return save(cx, 'chemical', record, { name:text(input.name, 'the product name on the label', 120), maker:text(input.maker, 'the maker', 100), place:text(input.place, 'where it is kept', 100),
      signal:pick(input.signal, signals, 'the signal word on the label'), hazards:text(input.hazards, 'the hazards', 500, false), amount:text(input.amount, 'the amount', 60, false),
      sheet, sheet_date:sheet && input.sheet_date ? past(input.sheet_date, 'the sheet date', cx.today) : null }, { state:'active' });
  },
  'chemical.archive':archive('No longer on site'),

  'deadline.save'(cx, record) {
    const { input } = cx, due = day(input.due, 'the due date');
    return save(cx, 'deadline', record, { title:text(input.title, 'what is due', 140), group:text(input.group, 'a group', 60), due, day:Number(due.slice(8)),
      months:whole(input.months ?? 0, 'months between dates', 0, 240), warn_days:whole(input.warn_days ?? 30, 'days of notice', 0, 365),
      owner:cx.owner(input.owner), note:text(input.note, 'the note', 1000, false) }, { state:'active', last:null });
  },
  'deadline.complete'(cx, record) {
    requireThat(record.state === 'active', 'This deadline is not active.');
    const on = past(cx.input.on, 'the date it was done', cx.today), evidence = text(cx.input.evidence, 'where the proof is', 500);
    let due = record.due;
    if (record.months) do due = addMonths(due, record.months, record.day); while (due <= on);
    return cx.book.change(record, { due, state:record.months ? 'active' : 'done', last:{ on, evidence, by:cx.user.login, due:record.due } }, cx.log('Done', evidence));
  },
  'deadline.archive':archive('Taken off the list'),

  'year.save'(cx) {
    const year = whole(cx.input.year, 'the year', 2000, Number(cx.today.slice(0, 4))), id = 'YEAR-' + year;
    const data = { year, employees:whole(cx.input.employees, 'the average number of employees', 1, 1000000), hours:whole(cx.input.hours, 'the hours worked', 1, 1000000000) };
    const old = cx.book.all().year.find(y => y.id === id);
    return old ? cx.book.change({ kind:'year', ...old }, data, cx.log('Edited')) : cx.book.write('year', id, 1, data, cx.log('Added'));
  }
};

// Injury and illness reports are personal. Leads see them whole, the person who
// filed one sees their own report, and everyone else sees that something happened.
export function visible(incident, user) {
  if (user.role === 'lead' || !isCase(incident)) return incident;
  const { id, version, type, date, place, state, reported_by } = incident;
  if (reported_by !== user.login) return { id, version, type, date, place, state, title:types[type], hidden:true };
  const { review, severe, closing, ...own } = incident;
  return { ...own, severe:[] };
}
