import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createTLS } from 'node:https';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { Accounts } from './lib/accounts.mjs';
import { configuration } from './lib/config.mjs';
import { demoSite, demoStart, demoTeam, fillDemo } from './lib/demo.mjs';
import { Problem, requireThat } from './lib/problem.mjs';
import { Book, visible } from './lib/records.mjs';
import { wallClock } from './lib/rules.mjs';
import { readSite } from './lib/site.mjs';
import { dailyBackup, openStore } from './lib/storage.mjs';
import { logCsv, logYear, stateFor } from './lib/view.mjs';

const files = new Map([['/', ['index.html','text/html']], ['/style.css', ['style.css','text/css']], ['/app.js', ['app.js','text/javascript']],
  ['/mark.svg', ['mark.svg','image/svg+xml']], ['/help', ['help.html','text/html']]]);
const headers = {
  'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
  'Cross-Origin-Resource-Policy':'same-origin', 'Cross-Origin-Opener-Policy':'same-origin', 'X-Frame-Options':'DENY',
  'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};

async function body(req) {
  requireThat(req.headers['content-type']?.split(';')[0] === 'application/json', 'JSON required.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    requireThat(size <= 128 * 1024, 'Request too large.', 413);
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new Problem('Invalid JSON.'); }
  requireThat(value && typeof value === 'object' && !Array.isArray(value), 'Expected a JSON object.');
  return value;
}

export function buildServer(config) {
  const { demo, origin, home, root } = config;
  const shared = root ? readSite(root) : null;
  const site = demo ? demoSite : shared ?? { site:null, name:'Your workplace', zone:config.zone };
  const started = Date.now(), clock = () => demo ? demoStart + Date.now() - started : Date.now();
  const db = openStore(home, root);
  let accounts, book;
  try {
    accounts = new Accounts(db);
    if (origin && accounts.empty()) throw Error('Start locally without COMPLIANCE_ORIGIN and create the first safety lead first.');
    // One database belongs to one site, so injuries from two sites never share a log.
    const pinned = db.prepare("SELECT value FROM settings WHERE key='site'").get()?.value;
    if (pinned && pinned !== shared?.site) throw Error('This database belongs to the site ' + pinned + '. Restore its COMPLIANCE_DATA_ROOT.');
    if (shared && !pinned) db.prepare("INSERT INTO settings VALUES('site',?)").run(shared.site);
    book = new Book(db, accounts, site.zone);
    if (demo) {
      for (const [login, role] of demoTeam) db.prepare("INSERT INTO users(login,role,salt,password) VALUES(?,?,'',x'')").run(login, role);
      fillDemo(book);
    }
  } catch (error) { db.close(); throw error; }

  const cookieName = origin ? '__Host-compliance' : 'compliance_local';
  const cookie = id => cookieName + '=' + id + '; HttpOnly; SameSite=Strict; Path=/' + (origin ? '; Secure' : '') + (id ? '' : '; Max-Age=0');

  async function handle(req, res) {
    const expected = origin || 'http://127.0.0.1:' + req.socket.localPort;
    const send = (value, status = 200, type = 'application/json', extra = {}) => {
      res.writeHead(status, { ...headers, 'Content-Type':type + '; charset=utf-8', ...extra });
      res.end(type === 'application/json' ? JSON.stringify(value) : value);
    };
    try {
      const route = req.url, post = req.method === 'POST';
      // A link elsewhere may open a page. The page itself holds no records.
      const opening = !post && files.has(route) && req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document';
      requireThat(req.headers.host === new URL(expected).host && (!req.headers.origin || req.headers.origin === expected) &&
        (opening || req.headers['sec-fetch-site'] !== 'cross-site'), 'Open the configured Compliance & Safety address.', 403);
      requireThat(post || req.method === 'GET', 'Unsupported method.', 405);
      if (post) requireThat(req.headers.origin === expected, 'Use the Compliance & Safety page for changes.', 403);
      if (!post && files.has(route)) {
        const [file, type] = files.get(route);
        return send(readFileSync(new URL('./public/' + file, import.meta.url)), 200, type);
      }
      const input = post ? await body(req) : null;
      const key = (req.headers.cookie || '').split(/; */).find(s => s.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
      // The sample has no passwords. The page can switch person to show what each one sees.
      const user = demo ? accounts.user(demoTeam.some(([l]) => l === key) ? key : 'alex') : accounts.current(key);
      const me = user && { login:user.login, role:user.role };
      if (!post && route === '/api/session') return send({ demo:!!demo, setup:!demo && accounts.empty(), user:me });
      if (demo && post && route === '/api/person') {
        requireThat(demoTeam.some(([l]) => l === input.login), 'Choose someone from the sample team.');
        return send({ ok:true }, 200, undefined, { 'Set-Cookie':cookie(input.login) });
      }
      if (!demo && post && ['/api/setup','/api/login'].includes(route)) {
        const setup = route === '/api/setup';
        if (setup) requireThat(!origin && accounts.empty(), 'Setup is available on this computer only, before the first sign-in.', 403);
        const next = setup ? await accounts.create(input, true) : await accounts.verify(input);
        accounts.sessions.delete(key);
        return send({ user:next }, 200, undefined, { 'Set-Cookie':cookie(accounts.session(next)) });
      }
      if (!demo && post && route === '/api/logout') {
        accounts.sessions.delete(key);
        return send({ ok:true }, 200, undefined, { 'Set-Cookie':cookie('') });
      }
      requireThat(me, 'Sign in again.', 401);
      const lead = me.role === 'lead';
      if (!post && route === '/api/state') {
        const team = accounts.list();
        return send({ ...stateFor(book.all(), me, clock(), site.zone), demo:!!demo, site:{ name:site.name, zone:site.zone },
          owners:team.filter(u => u.active && u.role !== 'viewer').map(u => u.login), team:lead || demo ? team : [] });
      }
      if (!post && /^\/api\/history\/[A-Z]{3,4}-\d{4,9}$/.test(route)) {
        const id = route.split('/').pop(), record = book.get(id);
        const seen = record.kind === 'incident' ? visible(record, me) : record;
        requireThat(seen === record, 'Only a safety lead can read this history.', 403);
        return send(book.history(id));
      }
      if (!post && /^\/api\/log\/\d{4}\.csv$/.test(route)) {
        requireThat(lead, 'Only a safety lead can export the log.', 403);
        const year = route.slice(9, 13);
        return send(logCsv(logYear(book.all(), year)), 200, 'text/csv', { 'Content-Disposition':`attachment; filename="${demo ? 'Sample-' : ''}injury-log-${year}.csv"` });
      }
      if (post && route === '/api/change') return send({ id:book.apply(input, me, clock()) });
      if (!demo && post && route === '/api/password') {
        await accounts.password(input, me);
        return send({ ok:true }, 200, undefined, { 'Set-Cookie':cookie('') });
      }
      if (!demo && post && route === '/api/team') {
        requireThat(lead, 'A safety lead has to do this.', 403);
        if (input.action === 'toggle') accounts.toggle(input, me);
        else await accounts.create(input);
        return send({ ok:true });
      }
      throw new Problem('Not found.', 404);
    } catch (error) {
      if (error instanceof Problem) return send({ error:error.message }, error.status);
      console.error('Request failed:', error.code ?? error.name);
      return send({ error:'The change could not be completed. Refresh, then check the server.' }, 500);
    }
  }

  const server = config.tls ? createTLS(config.tls, handle) : createServer(handle);
  let copying = Promise.resolve();
  const copy = () => { copying = dailyBackup(db, home, wallClock(Date.now(), site.zone).slice(0, 10))
    .catch(error => console.error('The daily backup failed:', error.message)); };
  let timer;
  if (!demo) { copy(); timer = setInterval(copy, 3600000).unref(); }
  server.once('close', async () => { clearInterval(timer); await copying; if (db.isOpen) db.close(); server.emit('stored'); });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  const { values } = parseArgs({ options:{ demo:{ type:'boolean' }, open:{ type:'boolean' } } });
  const config = configuration(process.env, values.demo);
  const url = config.origin || 'http://127.0.0.1:' + config.port;
  const show = () => {
    const launch = { win32:['rundll32.exe','url.dll,FileProtocolHandler'], darwin:['open'] }[process.platform] ?? ['xdg-open'];
    spawn(launch[0], [...launch.slice(1), url], { stdio:'ignore' }).on('error', () => console.log('Open', url)).unref();
  };
  let server;
  try { server = buildServer(config); }
  catch (error) {
    if (!values.open || error.errcode !== 5) throw error; // SQLITE_BUSY: it is already open.
    console.log('Compliance & Safety is already running.');
    show();
  }
  if (server) {
    server.once('error', error => {
      if (error.code !== 'EADDRINUSE') throw error;
      server.emit('close');
      console.error(`Port ${config.port} is already in use. Close the program that uses it${config.demo ? '' : ' or set COMPLIANCE_PORT to another number'}, then start again.`);
      process.exitCode = 1;
    });
    server.listen(config.port, config.host, () => {
      console.log(config.demo ? 'Compliance & Safety sample · resets when stopped' : 'Compliance & Safety', url);
      if (values.open) show();
    });
    for (const signal of ['SIGTERM','SIGINT']) process.once(signal, () => { server.close(); server.closeIdleConnections(); });
  }
}
