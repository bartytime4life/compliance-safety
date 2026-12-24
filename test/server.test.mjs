import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { configuration } from '../lib/config.mjs';
import { openStore } from '../lib/storage.mjs';
import { buildServer } from '../server.mjs';

const password = 'synthetic lead password';
function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'compliance-test-')), env = { COMPLIANCE_HOME:join(dir, 'home') };
  let server;
  const stop = async () => { if (!server) return; const s = server; server = null; const done = once(s, 'stored'); s.close(); s.closeAllConnections(); await done; };
  t.after(async () => { await stop(); rmSync(dir, { recursive:true, force:true, maxRetries:4 }); });
  const start = async (more = {}, demo = false) => {
    await stop();
    server = buildServer(configuration({ ...env, ...more }, demo));
    await once(server.listen(0, '127.0.0.1'), 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    return () => { let cookie = ''; return async (path, body, { status = 200, headers = {} } = {}) => {
      const res = await fetch(base + path, { method:body ? 'POST' : 'GET', body:body && JSON.stringify(body), headers:{ cookie, ...(body && { 'content-type':'application/json', origin:base }), ...headers } });
      if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0];
      const text = await res.text();
      assert.equal(res.status, status, path + ' ' + text.slice(0, 200));
      return res.headers.get('content-type').startsWith('application/json') ? JSON.parse(text) : text;
    }; };
  };
  return { dir, env, start, stop };
}

test('accounts protect every record', async t => {
  const { start } = workspace(t), browser = await start(), lead = browser(), member = browser(), out = browser();
  assert.equal((await out('/api/session')).setup, true);
  await out('/api/state', null, { status:401 });
  await lead('/api/setup', { login:'ana', password });
  await out('/api/setup', { login:'eve', password }, { status:403 });
  await lead('/api/team', { login:'max', password:password + '2', role:'member' });
  await member('/api/login', { login:'max', password:'wrong password here' }, { status:401 });
  await member('/api/login', { login:'max', password:password + '2' });
  await member('/api/team', { login:'eve', password, role:'lead' }, { status:403 });
  const { id } = await lead('/api/change', { do:'incident.report', type:'injury', date:'2026-01-05', place:'Dock', title:'Private words' });
  assert.ok(!JSON.stringify(await member('/api/state')).includes('Private words'));
  await member('/api/history/' + id, null, { status:403 });
  await member('/api/log/2026.csv', null, { status:403 });
  assert.equal((await lead('/api/history/' + id)).length, 1);
  await lead('/api/team', { action:'toggle', login:'max', active:false });
  await member('/api/state', null, { status:401 });
});

test('other websites cannot read or change anything', async t => {
  const { start } = workspace(t), user = (await start())();
  await user('/api/setup', { login:'ana', password });
  await user('/api/change', { do:'person.save' }, { status:403, headers:{ origin:'https://example.test' } });
  await user('/api/state', null, { status:403, headers:{ 'sec-fetch-site':'cross-site' } });
  await user('/api/change', { do:'person.save' }, { status:415, headers:{ 'content-type':'text/plain' } });
  await user('/lib/config.mjs', null, { status:404 });
  await user('/../server.mjs', null, { status:404 });
});

test('records survive a restart, and each day leaves one checked backup', async t => {
  const { env, start, stop } = workspace(t);
  let user = (await start())();
  await user('/api/setup', { login:'ana', password });
  await user('/api/change', { do:'person.save', name:'Dana', job:'Welder', department:'Shop' });
  user = (await start())();
  await user('/api/login', { login:'ana', password });
  assert.equal((await user('/api/state')).records.person[0].name, 'Dana');
  await stop();
  const dir = join(env.COMPLIANCE_HOME, 'backups'), files = readdirSync(dir);
  assert.equal(files.length, 1);
  const copy = new DatabaseSync(join(dir, files[0]), { readOnly:true });
  assert.equal(copy.prepare('PRAGMA user_version').get().user_version, 1);
  copy.close();
});

test('the shared site names the business and is never changed', async t => {
  const { dir, start } = workspace(t), root = join(dir, 'site');
  mkdirSync(root);
  const file = join(root, 'site.json'), text = JSON.stringify({ site:'prairie-test', name:'Prairie Test', time_zone:'America/Denver' });
  writeFileSync(file, text);
  const user = (await start({ COMPLIANCE_DATA_ROOT:root }))();
  await user('/api/setup', { login:'ana', password });
  assert.deepEqual((await user('/api/state')).site, { name:'Prairie Test', zone:'America/Denver' });
  assert.deepEqual([readdirSync(root), readFileSync(file, 'utf8')], [['site.json'], text]);
  await assert.rejects(start(), /belongs to the site prairie-test/);
});

test('unsafe places and settings are refused', t => {
  const { dir } = workspace(t);
  assert.throws(() => openStore(join(dir, 'Dropbox', 'x')), /Dropbox/);
  assert.throws(() => openStore(join(import.meta.dirname, 'x')), /outside the program/);
  assert.equal(existsSync(join(import.meta.dirname, 'x')), false);
  const other = join(dir, 'other');
  mkdirSync(other);
  const db = new DatabaseSync(join(other, 'compliance.sqlite'));
  db.exec('CREATE TABLE notes(x)');
  db.close();
  assert.throws(() => openStore(other), /left unchanged/);
  assert.throws(() => configuration({ COMPLIANCE_BIND:'0.0.0.0' }), /private IPv4/);
  assert.throws(() => configuration({ COMPLIANCE_ORIGIN:'http://x.test' }), /HTTPS/);
});

test('the sample opens without an account and shows each person their own view', async t => {
  const { start } = workspace(t), user = (await start({}, true))(), first = await user('/api/state');
  assert.equal(first.attention[0].title, 'Report to OSHA: in-patient hospitalization');
  assert.equal(first.attention[0].due, '2026-12-22T19:40');
  const log = await user('/api/log/2026.csv');
  assert.match(log, /Privacy case/);
  assert.ok(!log.includes('Marcus Hale'));
  await user('/api/person', { login:'casey' });
  const next = await user('/api/state');
  assert.equal(next.user.role, 'member');
  assert.ok(!JSON.stringify(next.records.incident).includes('tube bender'));
});
