// The Business Suite describes a site in <data root>/site.json. This app only
// takes the name and time zone from it, and never writes to the folder.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export function readSite(root) {
  const file = join(root, 'site.json');
  if (!existsSync(file)) throw Error('No site.json was found in COMPLIANCE_DATA_ROOT.');
  let site;
  try { site = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); }
  catch { throw Error('site.json could not be read as JSON.'); }
  if (typeof site?.site !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(site.site) || site.site.length > 40 ||
      typeof site.name !== 'string' || !site.name || site.name.length > 80)
    throw Error('site.json needs a valid site and name.');
  try { new Intl.DateTimeFormat('en-US', { timeZone:site.time_zone ?? '' }); }
  catch { throw Error('site.json needs a time_zone such as America/Chicago.'); }
  return { site:site.site, name:site.name, zone:site.time_zone };
}
