import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addMonths, capped, instant, logFor, recordable, severeStatus, summaryFor, trainingStatus, wallClock } from '../lib/rules.mjs';

const zone = 'America/Chicago';
const incident = (more = {}, review = {}) => ({ id:'INC-0001', type:'injury', date:'2026-05-04', time:'10:00', place:'Shop', person:'EMP-0001', state:'reviewed', severe:[], ...more,
  review:{ work_related:true, new_case:true, outcome:'medical', category:'injury', days_away:0, days_restricted:0, private:false, log_text:'Cut', ...review } });

test('months keep the day they started on', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2026-02-28', 1, 31), '2026-03-31');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.equal(addMonths('2026-12-15', 1), '2027-01-15');
});

test('site time follows daylight saving changes', () => {
  assert.equal(new Date(instant('2026-01-10T08:00', zone)).toISOString(), '2026-01-10T14:00:00.000Z');
  assert.equal(new Date(instant('2026-07-10T08:00', zone)).toISOString(), '2026-07-10T13:00:00.000Z');
  assert.equal(wallClock(Date.parse('2026-07-10T05:00:00Z'), zone), '2026-07-10T00:00');
  // 24 hours across the spring change ends an hour later on the clock.
  const s = severeStatus(incident({ date:'2026-03-07', time:'12:00' }), { kind:'hospital', happened:'2026-03-07T13:00', learned:'2026-03-07T13:00' }, zone, 0);
  assert.equal(s.due, '2026-03-08T14:00');
});

test('only work-related new cases beyond first aid are recordable', () => {
  for (const outcome of ['medical','consciousness','diagnosis','restricted','away','death']) assert.equal(recordable(incident({}, { outcome })), true, outcome);
  for (const outcome of ['none','first_aid']) assert.equal(recordable(incident({}, { outcome })), false, outcome);
  assert.equal(recordable(incident({}, { work_related:false })), false);
  assert.equal(recordable(incident({}, { new_case:false })), false);
  assert.equal(recordable(incident({ type:'near_miss' })), false);
  assert.equal(recordable(incident({ state:'void' })), false);
  assert.equal(recordable({ ...incident(), review:null }), false);
});

test('OSHA hears of a death in 8 hours and the other severe events in 24', () => {
  const event = (kind, happened, learned = happened) => ({ kind, happened, learned });
  const at = local => instant(local, zone), i = incident();
  const status = (e, now) => severeStatus(i, e, zone, at(now));
  assert.deepEqual([status(event('death', '2026-05-04T12:00'), '2026-05-04T19:59').state, status(event('death', '2026-05-04T12:00'), '2026-05-04T20:01').state], ['open','late']);
  assert.equal(status(event('hospital', '2026-05-04T12:00', '2026-05-05T09:00'), '2026-05-05T10:00').due, '2026-05-06T09:00');
  // Limits between the event and its outcome: 24 hours, and 30 days for a death.
  assert.equal(status(event('hospital', '2026-05-05T10:00'), '2026-05-05T11:00').state, 'open');
  assert.equal(status(event('amputation', '2026-05-05T10:01'), '2026-05-05T11:00').state, 'outside');
  assert.equal(status(event('death', '2026-06-03T10:00'), '2026-06-03T11:00').state, 'open');
  assert.equal(status(event('death', '2026-06-03T10:01'), '2026-06-03T11:00').state, 'outside');
  // An unknown time of day never hides a report that may be needed.
  assert.equal(severeStatus(incident({ time:'' }), event('hospital', '2026-05-05T20:00'), zone, at('2026-05-05T21:00')).state, 'open');
  assert.equal(status({ ...event('hospital', '2026-05-04T12:00'), reported:'2026-05-04T13:00' }, '2026-06-01T10:00').state, 'reported');
  assert.equal(status({ ...event('hospital', '2026-05-04T12:00'), exempt:'Observation' }, '2026-06-01T10:00').state, 'exempt');
});

test('days stop at 180 in total', () => {
  assert.deepEqual(capped({ days_away:200, days_restricted:10 }), { away:180, restricted:0 });
  assert.deepEqual(capped({ days_away:100, days_restricted:100 }), { away:100, restricted:80 });
});

test('the log and summary use the 300 and 300A columns', () => {
  const people = [{ id:'EMP-0001', name:'Dana', job:'Welder' }];
  const list = [incident({ id:'INC-0001' }), incident({ id:'INC-0002' }, { outcome:'away', days_away:6, days_restricted:10 }),
    incident({ id:'INC-0003', type:'illness' }, { outcome:'restricted', days_restricted:9, category:'respiratory', private:true }),
    incident({ id:'INC-0004' }, { outcome:'first_aid' }), incident({ id:'INC-0005', date:'2025-12-31' })];
  const rows = logFor('2026', list, people);
  assert.deepEqual(rows.map(r => [r.id, r.name, r.column]), [['INC-0001','Dana','J'],['INC-0002','Dana','H'],['INC-0003','Privacy case','I']]);
  const s = summaryFor('2026', rows, { employees:20, hours:40000 });
  assert.deepEqual([s.G, s.H, s.I, s.J, s.K, s.L, s.M.injury, s.M.respiratory, s.trir, s.dart], [0,1,1,1,6,19,2,1,15,10]);
  assert.equal(summaryFor('2026', rows, undefined).trir, null);
});

test('training runs out, and a voided record does not count', () => {
  const p = { id:'P', department:'Paint' }, c = { id:'C', months:12, departments:['Paint'] }, held = (date, more) => ({ id:date, person:'P', course:'C', date, ...more });
  assert.equal(trainingStatus(p, c, [], '2026-06-01').state, 'missing');
  assert.equal(trainingStatus(p, { ...c, departments:['Office'] }, [], '2026-06-01').state, 'none');
  assert.equal(trainingStatus(p, c, [held('2025-06-01')], '2026-06-01').state, 'expiring');
  assert.equal(trainingStatus(p, c, [held('2025-06-01')], '2026-06-02').state, 'expired');
  assert.equal(trainingStatus(p, c, [held('2025-06-01'), held('2026-05-01')], '2026-06-02').state, 'current');
  assert.equal(trainingStatus(p, c, [held('2025-06-01'), held('2026-05-01', { void:true })], '2026-06-02').state, 'expired');
  assert.equal(trainingStatus(p, { ...c, months:0 }, [held('2001-01-01')], '2026-06-02').state, 'current');
});
