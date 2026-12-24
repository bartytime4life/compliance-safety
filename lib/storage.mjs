import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DatabaseSync, backup } from 'node:sqlite';

const synced = path => path.split(/[\\/]+/).some(part => /^(dropbox$|dropbox \(|google drive$|googledrive$|googledrive-|my drive$|onedrive)/i.test(part));

// A live database inside a synced folder can be damaged or forked, and one
// inside the program folder can be lost in an update.
function storagePath(home, root) {
  if (!home) return ':memory:';
  if (synced(resolve(home))) throw Error('Keep COMPLIANCE_HOME out of Dropbox, OneDrive and Google Drive folders.');
  let parent = resolve(home);
  while (!existsSync(parent)) {
    if (parent === dirname(parent)) throw Error('The storage folder is unavailable.');
    parent = dirname(parent);
  }
  const target = resolve(realpathSync(parent), relative(parent, resolve(home)));
  for (const dir of [join(import.meta.dirname, '..'), root].filter(Boolean).map(d => realpathSync(d))) {
    const rel = relative(dir, target);
    if (!isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep))
      throw Error('Keep COMPLIANCE_HOME outside the program and site folders.');
  }
  mkdirSync(home, { recursive:true, mode:0o700 });
  const file = join(home, 'compliance.sqlite');
  const stat = lstatSync(file, { throwIfNoEntry:false });
  if (stat && !stat.isFile()) throw Error('compliance.sqlite must be a regular file.');
  return file;
}

export function openStore(home, root) {
  const db = new DatabaseSync(storagePath(home, root));
  try {
    db.exec('PRAGMA busy_timeout=2000; PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE;');
    const { user_version:version } = db.prepare('PRAGMA user_version').get();
    const used = db.prepare('SELECT count(*) AS n FROM sqlite_schema').get().n;
    if (version > 1 || (!version && used)) throw Error('This database is from another program or a newer version. It was left unchanged.');
    if (!version) db.exec(`
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE users (login TEXT PRIMARY KEY, role TEXT NOT NULL, salt TEXT NOT NULL,
        password BLOB NOT NULL, active INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE counters (kind TEXT PRIMARY KEY, last INTEGER NOT NULL);
      CREATE TABLE records (id TEXT PRIMARY KEY, kind TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE INDEX records_kind ON records(kind);
      CREATE TABLE history (n INTEGER PRIMARY KEY, id TEXT NOT NULL, at TEXT NOT NULL, by TEXT NOT NULL,
        action TEXT NOT NULL, note TEXT NOT NULL, version INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE INDEX history_id ON history(id);
      CREATE TRIGGER history_fixed BEFORE UPDATE ON history BEGIN SELECT RAISE(ABORT, 'History cannot be changed'); END;
      CREATE TRIGGER history_kept BEFORE DELETE ON history BEGIN SELECT RAISE(ABORT, 'History cannot be deleted'); END;
      PRAGMA user_version=1;`);
    db.exec('COMMIT');
    return db;
  } catch (error) { db.close(); throw error; }
}

const keep = 14;
// One checked copy a day, made while the app runs.
export async function dailyBackup(db, home, day) {
  const dir = join(home, 'backups'), file = join(dir, `compliance-${day}.sqlite`), pending = file + '.partial';
  if (existsSync(file)) return null;
  mkdirSync(dir, { recursive:true, mode:0o700 });
  rmSync(pending, { force:true });
  await backup(db, pending);
  const copy = new DatabaseSync(pending, { readOnly:true });
  try {
    if (copy.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw Error('The backup did not pass its check.');
  } finally { copy.close(); }
  renameSync(pending, file);
  const old = readdirSync(dir).filter(name => /^compliance-\d{4}-\d\d-\d\d\.sqlite$/.test(name)).sort().slice(0, -keep);
  for (const name of old) rmSync(join(dir, name));
  return file;
}
