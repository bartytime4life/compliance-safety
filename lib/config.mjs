import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { isIPv4 } from 'node:net';

function port(value) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 65535) throw Error('Use a port between 1 and 65535.');
  return number;
}
function https(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.origin !== value) throw Error('Use an HTTPS origin without a path or trailing slash.');
  return url.origin;
}

export function configuration(env = process.env, demo = false) {
  if (demo) return { demo:true, port:4381, host:'127.0.0.1' };
  const home = env.COMPLIANCE_HOME ?? join(homedir(), '.compliance-safety');
  if (!isAbsolute(home)) throw Error('COMPLIANCE_HOME must be a full path to a local folder.');
  const root = env.COMPLIANCE_DATA_ROOT;
  if (root !== undefined && !isAbsolute(root)) throw Error('COMPLIANCE_DATA_ROOT must be a full path.');
  const zone = env.COMPLIANCE_ZONE ?? 'America/Chicago';
  try { new Intl.DateTimeFormat('en-US', { timeZone:zone }); }
  catch { throw Error('COMPLIANCE_ZONE must be a time zone name such as America/Chicago.'); }
  const origin = env.COMPLIANCE_ORIGIN === undefined ? null : https(env.COMPLIANCE_ORIGIN);
  const host = env.COMPLIANCE_BIND ?? '127.0.0.1';
  let tls;
  if (env.COMPLIANCE_CERT || env.COMPLIANCE_KEY || host !== '127.0.0.1') {
    if (!origin || !env.COMPLIANCE_CERT || !env.COMPLIANCE_KEY || !isIPv4(host) ||
        !/^(127\.0\.0\.1$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host))
      throw Error('Direct HTTPS requires a private IPv4 address, COMPLIANCE_ORIGIN, COMPLIANCE_CERT and COMPLIANCE_KEY.');
    tls = { cert:readFileSync(env.COMPLIANCE_CERT), key:readFileSync(env.COMPLIANCE_KEY), minVersion:'TLSv1.2' };
  }
  const listen = port(env.COMPLIANCE_PORT ?? 4380);
  if (tls && Number(new URL(origin).port || 443) !== listen) throw Error('Use the listening port in COMPLIANCE_ORIGIN.');
  return { home, root, zone, host, port:listen, tls, origin };
}
