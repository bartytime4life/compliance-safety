import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Accounts } from '../lib/accounts.mjs';
import { Book, visible } from '../lib/records.mjs';
import { instant } from '../lib/rules.mjs';
import { openStore } from '../lib/storage.mjs';
import { csv, stateFor } from '../lib/view.mjs';

const zone = 'America/Chicago', users = { ana:'lead', lee:'lead', max:'member', kim:'member', vi:'viewer' };
function setup(t) {
  const db = openStore(null);
  t.after(() => db.close());
  for (const [login, role] of Object.entries(users)) db.prepare("INSERT INTO users(login,role,salt,password) VALUES(?,?,'',x'')").run(login, role);
  const book = new Book(db, new Accounts(db), zone);
  let time = '2026-05-04T12:00';
  const run = (login, what, input = {}) => {
    const version = input.id && book.get(input.id).version;
    return book.apply({ do:what, ...(version && { version }), ...input }, { login, role:users[login] }, instant(time, zone));
  };
  const person = run('ana', 'person.save', { name:'Dana', job:'Welder', department:'Shop' });
  return { db, book, run, person, clock:value => time = value, state:login => stateFor(book.all(), { login, role:users[login] }, instant(time, zone), zone) };
}
const event = { type:'injury', date:'2026-05-04', time:'10:00', place:'Shop', title:'Cut hand' };
const review = { type:'injury', work_related:true, new_case:true, outcome:'medical', days_away:0, days_restricted:0, log_text:'Cut, left hand, from tube', cause:'Sharp edge' };

test('injury details stay with the leads and the person who reported them', t => {
  const { book, run, person, state } = setup(t);
  const id = run('max', 'incident.report', { ...event, person, detail:'Needed stitches' });
  run('ana', 'incident.review', { ...review, id, person, private:true });
  const seen = login => state(login).records.incident[0];
  assert.equal(seen('ana').detail, 'Needed stitches');
  assert.equal(seen('max').detail, 'Needed stitches');
  assert.equal(seen('max').review, undefined);
  for (const login of ['kim','vi']) {
    const text = JSON.stringify(state(login).records.incident) + JSON.stringify(state(login).attention);
    for (const secret of ['Cut hand','stitches',person,'max']) assert.ok(!text.includes(secret), login + ' ' + secret);
    assert.equal(state(login).logs, null);
  }
  const near = book.get(run('max', 'incident.report', { ...event, type:'near_miss' }));
  assert.equal(visible(near, { login:'kim', role:'member' }), near);
});

test('members and viewers cannot do a lead’s work', t => {
  const { run, person } = setup(t), id = run('max', 'incident.report', { ...event, person });
  for (const what of ['incident.review','incident.void','incident.close']) assert.throws(() => run('max', what, { ...review, id, person }), { status:403 });
  assert.throws(() => run('max', 'person.save', { name:'A', job:'B', department:'C' }), { status:403 });
  assert.throws(() => run('vi', 'incident.report', event), { status:403 });
  assert.throws(() => run('ana', 'constructor', {}), /Unknown change/);
  assert.throws(() => run('ana', 'incident.review', {}), /Choose a record/);
});

test('a review has to agree with itself', t => {
  const { run, person } = setup(t), id = run('max', 'incident.report', event), go = more => run('ana', 'incident.review', { ...review, id, person, ...more });
  assert.throws(() => go({ person:'' }), /Choose the employee/);
  assert.throws(() => go({ outcome:'away' }), /Enter the days away/);
  assert.throws(() => go({ days_away:2 }), /Days away from work/);
  assert.throws(() => go({ outcome:'restricted' }), /restricted days/);
  assert.throws(() => go({ days_restricted:3 }), /Restricted work/);
  assert.throws(() => go({ type:'illness' }), /kind of illness/);
  assert.throws(() => go({ work_related:null }), /work-related/);
  assert.throws(() => go({ log_text:'' }), /log description/);
  go({ outcome:'away', days_away:4, days_restricted:2 });
});

test('a severe event leads the list until OSHA has been told', t => {
  const { book, run, person, state, clock } = setup(t);
  const id = run('max', 'incident.report', { ...event, person, urgent:true });
  assert.match(state('ana').attention[0].title, /Check now/);
  assert.ok(!state('max').attention.some(a => a.level === 'urgent'));
  run('ana', 'incident.severe', { id, kind:'death', happened:'2026-05-04T11:00', learned:'2026-05-04T11:30' });
  assert.deepEqual([state('ana').attention[0].level, state('ana').attention[0].due], ['urgent','2026-05-04T19:30']);
  assert.throws(() => run('ana', 'incident.review', { ...review, id, person }), /Choose Death/);
  run('ana', 'incident.review', { ...review, id, person, outcome:'death' });
  assert.throws(() => run('ana', 'incident.close', { id }), /OSHA report first/);
  assert.throws(() => run('ana', 'incident.review', { ...review, id, person, type:'near_miss' }), /Keep it as an injury/);
  clock('2026-05-04T14:00');
  assert.throws(() => run('ana', 'incident.told', { id, kind:'death', told:true, reported:'2026-05-04T11:10', reference:'Area office' }), /before you learned/);
  run('ana', 'incident.told', { id, kind:'death', told:true, reported:'2026-05-04T13:30', reference:'Area office' });
  assert.ok(!state('ana').attention.some(a => a.level === 'urgent'));
  run('ana', 'incident.close', { id });
  assert.equal(book.get(id).state, 'closed');
});

test('someone else checks each fix before an event can close', t => {
  const { book, run, person } = setup(t), id = run('max', 'incident.report', { ...event, person });
  run('ana', 'incident.review', { ...review, id, person });
  const fix = run('ana', 'action.add', { source:id, title:'Deburr tubes', owner:'max', due:'2026-05-10' });
  assert.throws(() => run('kim', 'action.finish', { id:fix, note:'Done' }), { status:403 });
  run('ana', 'action.finish', { id:fix, note:'Done' });
  assert.throws(() => run('ana', 'action.check', { id:fix, good:true }), /Someone other than ana/);
  assert.throws(() => run('ana', 'incident.close', { id }), new RegExp(fix));
  assert.throws(() => run('lee', 'action.check', { id:fix, good:false }), /still needs work/);
  run('lee', 'action.check', { id:fix, good:false, note:'Edge still sharp' });
  run('max', 'action.finish', { id:fix, note:'Done again' });
  run('lee', 'action.check', { id:fix, good:true });
  run('ana', 'incident.close', { id });
  assert.deepEqual(book.history(fix).map(h => h.action), ['Checked and closed','Finished','Sent back','Finished','Added']);
});

test('a failed line becomes an action and the next date moves on', t => {
  const { book, run } = setup(t), list = run('ana', 'checklist.save', { name:'Forklift', place:'Dock', items:'Horn works\nForks are sound', every_days:'7', next:'2026-05-04', owner:'max' });
  const file = more => run('max', 'inspection.add', { checklist:list, checklist_version:book.get(list).version, date:'2026-05-04', results:[{ answer:'pass' }, { answer:'fail', note:'Crack' }], ...more });
  assert.throws(() => file({ results:[{ answer:'pass' }] }), /every line/);
  assert.throws(() => file({ results:[{ answer:'pass' }, { answer:'fail' }] }), /what is wrong/);
  assert.throws(() => file({ checklist_version:9 }), { status:409 });
  assert.equal(book.all().action.length, 0);
  const id = file(), [fix] = book.all().action;
  assert.deepEqual([fix.source, fix.owner, fix.due, fix.state], [id, 'max', '2026-05-11', 'open']);
  assert.equal(book.get(list).next, '2026-05-11');
  // Filing an older sheet late does not move the schedule back.
  file({ date:'2026-04-20', results:[{ answer:'pass' }, { answer:'pass' }] });
  assert.equal(book.get(list).next, '2026-05-11');
});

test('a yearly deadline keeps its date, and a single one ends', t => {
  const { book, run } = setup(t), base = { title:'Post summary', group:'OSHA', due:'2026-02-01', months:12, warn_days:30 };
  const id = run('ana', 'deadline.save', base);
  run('ana', 'deadline.complete', { id, on:'2026-05-04', evidence:'Board photo' });
  assert.equal(book.get(id).due, '2027-02-01');
  const once = run('ana', 'deadline.save', { ...base, months:0 });
  run('ana', 'deadline.complete', { id:once, on:'2026-05-04', evidence:'Receipt' });
  assert.equal(book.get(once).state, 'done');
});

test('an old version cannot overwrite a newer one, and history cannot be changed', t => {
  const { db, run, person } = setup(t);
  run('ana', 'person.save', { id:person, name:'Dana W', job:'Welder', department:'Shop' });
  assert.throws(() => run('ana', 'person.save', { id:person, version:1, name:'X', job:'Y', department:'Z' }), { status:409 });
  assert.throws(() => db.exec("UPDATE history SET note='x'"), /cannot be changed/);
  assert.throws(() => db.exec('DELETE FROM history'), /cannot be deleted/);
});

test('exported text cannot run as a formula', () => {
  assert.equal(csv([['=1+1', ' @x', 'a"b', 5]]), '\uFEFF"\'=1+1","\' @x","a""b","5"\r\n');
});
