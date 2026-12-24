const $ = (s, root = document) => root.querySelector(s);
const app = $('#app'), drawer = $('#drawer'), notice = $('#notice'), tip = $('#tip');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' })[c]);
const icons = {
  overview:'M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z', incidents:'M12 3 2.5 20h19zM12 10v4m0 3v.2',
  actions:'M9 11l3 3 8-8M20 12v8H4V4h11', inspections:'M8 4H5v17h14V4h-3M8 2.5h8v4H8zM8.5 13l2.5 2.5 4.5-5',
  training:'M2 9l10-5 10 5-10 5zM6 11.5V17q6 4 12 0v-5.5M22 9v6', chemicals:'M9 3h6M10 3v6L4.5 19q-1 2 1.5 2h12q2.5 0 1.5-2L14 9V3M7.5 15h9',
  deadlines:'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M8 15l2.5 2.5L16 13', log:'M5 3h10l4 4v14H5zM14 3v5h5M8.5 12h7M8.5 16h7',
  team:'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M13 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M17 4a4 4 0 0 1 0 7m1 4q4 1 3 6',
  plus:'M12 5v14M5 12h14', close:'M6 6l12 12M6 18 18 6', arrow:'M5 12h14m-6-6 6 6-6 6', clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  search:'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M15.5 15.5 21 21', logout:'M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v5m0-9v.5', help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9.4a3 3 0 1 1 4.6 2.5q-1.6 1-1.6 2.3M12 17v.5',
  refresh:'M20 4v6h-6m6 0a8 8 0 1 0-1 7', lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4', download:'M12 4v11m-5-5 5 5 5-5M4 20h16', print:'M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7z'
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const brand = '<div class="brand"><img src="/mark.svg" alt=""><span>Compliance <br>&amp; Safety</span></div>';
const button = (attrs, label, kind = '', symbol = '') => `<button type="button" class="button ${kind}" ${attrs}>${symbol ? icon(symbol) : ''}${label}</button>`;
const act = (name, label, kind, symbol) => button(`data-act="${name}"`, label, kind, symbol);
const tool = (attrs, symbol, label) => `<button type="button" class="icon" ${attrs} title="${label}" aria-label="${label}">${icon(symbol)}</button>`;
const badge = (kind, label) => `<span class="badge ${kind}">${esc(label)}</span>`;
const date = value => value ? new Date(value.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' }) : '';
const clock = value => new Date('2000-01-01T' + value.slice(-5)).toLocaleTimeString('en-US', { hour:'numeric', minute:'2-digit' });
const moment = value => `${date(value)}, ${clock(value)}`;
const plural = (n, word, more = word + 's') => `${n} ${n === 1 ? word : more}`;
const days = day => Math.round((Date.parse(day) - Date.parse(data.today)) / 86400000);
const avatar = name => `<span class="avatar" aria-hidden="true">${esc(name.slice(0, 2).toUpperCase())}</span>`;
const empty = (title, note, extra = '') => `<div class="empty"><h3>${title}</h3><p>${note}</p>${extra}</div>`;

const pages = { overview:'Overview', incidents:'Incidents', actions:'Actions', inspections:'Inspections', training:'Training', chemicals:'Chemicals', deadlines:'Deadlines', log:'Injury log', team:'Team' };
const access = { lead:'Safety lead', member:'Member', viewer:'Read only' };
let data, page = 'overview', filter = {}, query = '', year, showAll = false, active = null, dirty = false, timer;
const lead = () => data.user.role === 'lead', writes = () => data.user.role !== 'viewer';
const find = id => Object.values(data.records).flat().find(r => r?.id === id);
const person = id => data.records.person.find(p => p.id === id);
const live = kind => data.records[kind].filter(r => r.state !== 'archived');

async function api(path, body) {
  let res;
  try {
    res = await fetch('/api/' + path, body ? { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body) } : {});
  } catch { throw Error('The app cannot be reached. Check that it is running, then try again.'); }
  const reply = await res.json();
  if (!res.ok) {
    if (res.status === 401 && !['login','password'].includes(path)) { closeDrawer(true); data = null; auth(false); }
    throw Error(reply.error);
  }
  return reply;
}
function toast(message) {
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => notice.hidden = true, 3600);
}
function fail(error) {
  const box = $('.error', drawer.open ? drawer : app);
  if (!box) return toast(error.message);
  box.textContent = error.message;
  box.scrollIntoView({ block:'nearest' });
}

// ---- Signing in
function auth(setup) {
  document.title = 'Compliance & Safety';
  app.innerHTML = `<section class="auth"><div>${brand}<div class="card"><h2>${setup ? 'Create the first account' : 'Sign in'}</h2>
    <p class="muted">${setup ? 'This person is a safety lead. They can see injury details and add everyone else.' : 'Use the account from your safety lead.'}</p>
    <form class="stack" data-auth="${setup ? 'setup' : 'login'}">
      ${field('login', 'Username', { autocomplete:'username', minlength:2, maxlength:48 })}
      ${field('password', setup ? 'New password, at least 12 characters' : 'Password', { type:'password', autocomplete:setup ? 'new-password' : 'current-password', minlength:12, maxlength:256 })}
      <div class="error" role="alert"></div><button class="button primary">${setup ? 'Create account' : 'Sign in'}${icon('arrow')}</button></form></div></div></section>`;
}
async function refresh() {
  data = await api('state');
  render();
}

// ---- Form pieces
const attrs = props => Object.entries(props).map(([k, v]) => v === false || v === undefined ? '' : v === true ? ` ${k}` : ` ${k}="${esc(v)}"`).join('');
function field(name, label, { value = '', hint = '', optional = false, rows, ...props } = {}) {
  const more = { name, required:!optional, ...props };
  return `<label>${label}${optional ? ' <em>optional</em>' : ''}${hint ? `<small>${hint}</small>` : ''}${rows
    ? `<textarea rows="${rows}"${attrs(more)}>${esc(value)}</textarea>` : `<input value="${esc(value)}"${attrs(more)}>`}</label>`;
}
function select(name, label, list, value, { hint = '', optional = false, blank, type } = {}) {
  const entries = Array.isArray(list) ? list.map(v => [v, v]) : Object.entries(list);
  return `<label>${label}${optional ? ' <em>optional</em>' : ''}${hint ? `<small>${hint}</small>` : ''}<select name="${name}" ${optional ? '' : 'required'} ${type ? `data-type="${type}"` : ''}>
    ${blank !== undefined || value === undefined || value === null ? `<option value="">${blank ?? 'Choose…'}</option>` : ''}
    ${entries.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
}
const yesNo = (name, label, value, hint) => select(name, label, { true:'Yes', false:'No' }, value, { type:'bool', hint });
const tick = (name, label, on = false) => `<label class="check"><input type="checkbox" name="${name}" data-type="check" ${on ? 'checked' : ''}><span>${label}</span></label>`;
const pair = (...kids) => `<div class="grid">${kids.join('')}</div>`;
const owners = () => Object.fromEntries(data.owners.map(o => [o, o === data.user.login ? o + ' (you)' : o]));
const employees = () => Object.fromEntries(live('person').map(p => [p.id, `${p.name}, ${p.job}`]));
const form = (what, kids, label, record, extra = '') => `<form class="stack" data-do="${what}" ${record ? `data-id="${record.id}" data-version="${record.version}"` : ''}>
  ${kids}<div class="error" role="alert"></div><div class="row"><button class="button primary">${label}</button>${extra}</div></form>`;
function read(el) {
  const out = {};
  for (const input of el.querySelectorAll('[name]')) {
    const { name, value, type } = input, as = input.dataset.type;
    if (as === 'list') { (out[name] ??= []); if (input.checked) out[name].push(value); }
    else if (as === 'check') out[name] = input.checked;
    else if (as === 'bool') out[name] = value === '' ? null : value === 'true';
    else if (type === 'radio') { if (input.checked) out[name] = value; }
    else out[name] = value;
  }
  return out;
}

// ---- Drawer
function openDrawer(eyebrow, title, body) {
  drawer.innerHTML = `<div class="drawer-head between"><div><span class="eyebrow">${eyebrow}</span><h2 id="dialogTitle">${title}</h2></div>${tool('data-act="close"', 'close', 'Close')}</div><div class="drawer-body">${body}</div>`;
  dirty = false;
  if (!drawer.open) drawer.showModal();
  drawer.scrollTop = 0;
}
function closeDrawer(sure = false) {
  if (!drawer.open) return true;
  if (!sure && dirty && !confirm('Close without saving what you typed?')) return false;
  drawer.close();
  drawer.replaceChildren();
  dirty = false;
  active = null;
  return true;
}
drawer.addEventListener('cancel', e => { e.preventDefault(); closeDrawer(); });
const facts = rows => `<dl class="facts">${rows.filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const part = (title, body) => `<section class="segment stack small"><h3>${title}</h3>${body}</section>`;
const fold = (title, body, open = false) => `<details class="fold" ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
async function history(id) {
  const target = $('#history', drawer);
  if (!target) return;
  try {
    const rows = await api('history/' + id);
    target.innerHTML = `<h3>History</h3><ol class="history">${rows.map(r => `<li><b>${esc(r.action)}</b> · ${esc(r.by)}${r.note ? `<p>${esc(r.note)}</p>` : ''}
      <small>${new Date(r.at).toLocaleString('en-US', { month:'short', day:'numeric', year:'numeric', hour:'numeric', minute:'2-digit', timeZone:data.site.zone })}</small></li>`).join('')}</ol>`;
  } catch { target.remove(); }
}
const historyBox = '<section class="segment stack small" id="history"></section>';
const voidForm = (what, r) => fold('Void this record', form(what, `<p class="muted">Use this for duplicates and mistakes. The record stays in the history.</p>${field('note', 'Why?', { maxlength:500 })}`, 'Void', r));

// ---- Shell
function render() {
  tip.hidden = true;
  if (page === 'log' && !lead() || page === 'team' && (!lead() || data.demo)) page = 'overview';
  const late = data.attention.filter(a => a.level !== 'soon').length;
  const nav = Object.entries(pages).filter(([id]) => id === 'log' ? lead() : id === 'team' ? lead() && !data.demo : true).map(([id, label]) =>
    `${id === 'log' ? '<span class="eyebrow extra">Safety lead</span>' : ''}<button data-page="${id}" class="nav ${id === page ? 'active' : ''}" ${id === page ? 'aria-current="page"' : ''}>${icon(id)}<span>${label}</span>
    ${id === 'overview' && late ? `<b class="count" title="${late} late">${late}</b>` : ''}</button>`).join('');
  document.title = pages[page] + ' · Compliance & Safety';
  const main = { overview:'report', incidents:'report', actions:'action', inspections:'checklist', training:'certificate', chemicals:'chemical', deadlines:'deadline', team:'member' }[page];
  const labels = { report:'Report an event', action:'New action', checklist:'New checklist', certificate:'Record training', chemical:'Add chemical', deadline:'Add deadline', member:'Add account' };
  const allowed = main && writes() && (lead() || ['report','action'].includes(main));
  app.innerHTML = `<div class="shell"><aside>${brand}<nav aria-label="Workspace">${nav}</nav>
    <div class="bottom"><div class="site-switch"><b>${esc(data.site.name)}</b><small>${data.demo ? 'Sample workspace' : 'On this computer'}</small></div>
      <div class="profile">${avatar(data.user.login)}<div class="grow">${data.demo ? esc(data.user.login) : `<button data-act="password" title="Change password">${esc(data.user.login)}</button>`}<br><small>${access[data.user.role]}</small></div>
      ${data.demo ? '' : tool('data-act="logout"', 'logout', 'Sign out')}</div></div></aside>
    <main>${data.demo ? `<div class="demo-note">${icon('info')}<span>Sample company. Every person and event is made up, and changes reset on restart.</span>
      <label>See it as <select id="as">${data.team.map(t => `<option value="${t.login}" ${t.login === data.user.login ? 'selected' : ''}>${t.login}, ${access[t.role].toLowerCase()}</option>`).join('')}</select></label></div>` : ''}
      <div class="between heading"><div><h1>${pages[page]}</h1><p class="muted">${esc(data.site.name)} · ${date(data.today)}</p></div>
        <div class="row"><a class="icon" href="/help#${page}" target="compliance-help" title="Help" aria-label="Help">${icon('help')}</a>${tool('data-act="refresh"', 'refresh', 'Refresh')}
        ${allowed ? act('new-' + main, labels[main], 'primary', 'plus') : ''}</div></div>
      <div class="error" role="alert"></div>${views[page]()}</main></div>`;
  $('.nav.active')?.scrollIntoView({ block:'nearest', inline:'center' });
}
const chips = (key, options, fallback) => {
  const now = filter[key] ?? fallback;
  return `<div class="filters" role="group" aria-label="Show">${Object.entries(options).map(([id, [label, list]]) => `<button class="chip ${id === now ? 'active' : ''}" data-filter="${key}:${id}" aria-pressed="${id === now}">${label}<span>${list.length}</span></button>`).join('')}</div>`;
};
const searchBox = label => `<label class="search">${icon('search')}<input id="search" type="search" value="${esc(query)}" placeholder="${label}" aria-label="${label}"></label>`;
const matches = (...parts) => parts.join(' ').toLowerCase().includes(query.trim().toLowerCase());
const row = (id, title, detail, tags, side = '') => `<li class="task" data-open="${id}"><div><h4><button data-open="${id}">${esc(title)}</button></h4>${detail ? `<p>${esc(detail)}</p>` : ''}<div class="meta">${tags}</div></div><div class="side">${side}</div></li>`;
const list = rows => `<ul class="tasks">${rows.join('')}</ul>`;
function due(day) {
  if (!day) return badge('', 'No date');
  const n = days(day);
  return n < 0 ? badge('late', plural(-n, 'day') + ' late') : n === 0 ? badge('soon', 'Due today') : badge(n <= 7 ? 'soon' : '', 'Due ' + date(day));
}
const idTag = id => badge('id', id);
const who = login => `<span class="who">${esc(login ? login === data.user.login ? 'You' : login : 'Nobody yet')}</span>`;

// ---- Overview
const views = {};
views.overview = () => {
  const { stats, attention } = data, urgent = attention.filter(a => a.level === 'urgent'), late = attention.filter(a => a.level === 'late'), soon = attention.filter(a => a.level === 'soon');
  const kpi = (go, name, figure, note, symbol, style = '') => `<button class="card kpi ${style}" data-page="${go}"><span class="between">${name}${icon(symbol)}</span><span class="amount">${figure}</span><span class="label">${note}</span></button>`;
  const share = stats.needed ? Math.floor(stats.held / stats.needed * 100) + '%' : '—';
  const rest = [...late, ...soon], shown = showAll ? rest : rest.slice(0, 7);
  return `${urgent.map(a => `<div class="urgent" role="alert">${icon('clock')}<div><b>${esc(a.title)}</b><p>${a.due ? `${days(a.due) < 0 || a.due < data.local ? 'This was due' : 'Due'} ${moment(a.due)} · ` : ''}${esc(a.detail)}</p></div>${button(`data-open="${a.id}"`, 'Open', 'slim')}</div>`).join('')}
    <section class="kpis" aria-label="Summary">
      <button class="card kpi highlight" data-scroll="#attention"><span class="between">Late or missing${icon('clock')}</span><span class="amount">${late.length + urgent.length}</span><span class="label"><b>${soon.length}</b> more coming up</span></button>
      ${kpi('actions', 'Open actions', live('action').filter(a => a.state === 'open').length, `<b>${live('action').filter(a => a.state === 'done').length}</b> waiting to be checked`, 'actions')}
      ${kpi('incidents', 'Days since last recordable', stats.sinceRecordable ?? '—', stats.unreviewed ? `<b class="warn">${plural(stats.unreviewed, 'case')} not reviewed yet</b>` : stats.lastRecordable ? date(stats.lastRecordable) : 'None on record', 'incidents')}
      ${kpi('training', 'Required training in date', share, `<b>${stats.held}</b> of ${stats.needed}`, 'training')}</section>
    <div class="split"><section class="card panel" id="attention"><div class="section-title"><h3>Needs attention<span>${rest.length}</span></h3></div>
      ${rest.length ? list(shown.map(a => `<li class="task" data-go="${a.page}:${a.id}"><div><h4><button data-go="${a.page}:${a.id}">${esc(a.title)}</button></h4><p>${esc(a.detail)}</p></div>
        <div class="side">${a.owner ? who(a.owner) : ''}${a.due ? due(a.due) : badge(a.level === 'late' ? 'late' : 'soon', a.level === 'late' ? 'Missing' : 'To do')}</div></li>`)) : empty('Nothing is late', 'New dates, gaps and reports show up here by themselves.')}
      ${rest.length > 7 ? `<div class="foot"><button class="link" data-act="all">${showAll ? 'Show fewer' : `Show all ${rest.length}`}</button></div>` : ''}</section>
    <section class="card panel"><div class="section-title"><h3>Events by month</h3></div>${chart(stats.months)}</section></div>`;
};
const series = [['recordable','On the injury log'], ['other','Other injuries and illnesses'], ['near','Near misses and damage']];
function chart(months) {
  const w = 460, h = 210, left = 24, base = h - 26, top = 12, step = (w - left) / months.length, bar = Math.min(20, step - 10);
  const peak = Math.max(4, ...months.map(m => m.recordable + m.other + m.near)), unit = (base - top) / peak, every = Math.ceil(peak / 4);
  const name = m => new Date(m.month + '-15T12:00:00').toLocaleDateString('en-US', { month:'short' });
  const grid = Array.from({ length:Math.floor(peak / every) + 1 }, (_, n) => n * every).map(v => `<line x1="${left}" x2="${w}" y1="${base - v * unit}" y2="${base - v * unit}"/><text x="${left - 8}" y="${base - v * unit + 4}" text-anchor="end">${v}</text>`).join('');
  const bars = months.map((m, n) => {
    const x = left + n * step + (step - bar) / 2, used = series.filter(([k]) => m[k]);
    let y = base;
    const parts = used.map(([k], i) => {
      const tall = m[k] * unit, lift = i ? 2 : 0, r = i === used.length - 1 ? 4 : 0, y1 = y - tall, y0 = y - lift;
      y = y1;
      return `<path class="${k}" d="M${x} ${y0}V${y1 + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${y0}z"/>`;
    }).join('');
    const label = `${name(m)}: ` + series.map(([k, t]) => `${m[k]} ${t.toLowerCase()}`).join(', ');
    return `<g data-tip="${n}" tabindex="0" role="img" aria-label="${label}"><rect class="hit" x="${left + n * step}" y="${top}" width="${step}" height="${base - top}"/>${parts}<text x="${x + bar / 2}" y="${h - 8}" text-anchor="middle">${name(m)}</text></g>`;
  }).join('');
  return `<div class="legend">${series.map(([k, t]) => `<span><i class="${k}"></i>${t}</span>`).join('')}</div><svg class="chart" viewBox="0 0 ${w} ${h}"><g class="gridlines">${grid}</g>${bars}</svg>
    ${fold('See the numbers', `<div class="scroll"><table><thead><tr><th>Month</th>${series.map(([, t]) => `<th>${t}</th>`).join('')}</tr></thead><tbody>${months.map(m => `<tr><td>${name(m)} ${m.month.slice(0, 4)}</td>${series.map(([k]) => `<td>${m[k]}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`)}`;
}

// ---- Incidents
const stateBadge = i => ({ reported:badge('soon', 'To review'), reviewed:badge('sample', 'Open'), closed:badge('good', 'Closed'), void:badge('', 'Voided') })[i.state];
views.incidents = () => {
  const all = data.records.incident.toSorted((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const sets = { open:['Open', all.filter(i => ['reported','reviewed'].includes(i.state))], cases:['Injuries and illnesses', all.filter(i => ['injury','illness'].includes(i.type) && i.state !== 'void')],
    near:['Near misses', all.filter(i => i.type === 'near_miss' && i.state !== 'void')], all:['All', all] };
  const rows = sets[filter.incidents ?? 'open'][1].filter(i => matches(i.id, i.title, i.place, i.detail, data.options.types[i.type]));
  return `<section class="card panel"><div class="between toolbar">${chips('incidents', sets, 'open')}${searchBox('Search events…')}</div>
    ${rows.length ? list(rows.map(i => row(i.id, i.title, `${date(i.date)} · ${i.place}`, stateBadge(i) + idTag(i.id) + badge('plain', data.options.types[i.type]) + (i.recordable ? badge('late', 'On the injury log') : '') + (i.hidden ? badge('plain', 'Details are private') : ''))))
      : empty('No events here', 'Report near misses too. They show where the next injury could happen.')}</section>`;
};
function incidentForm(i) {
  return `${select('type', 'What kind of event?', data.options.types, i?.type)}
    ${field('title', 'What happened?', { value:i?.title, maxlength:120, hint:'One line, without names.' })}
    ${pair(field('date', 'Date', { type:'date', value:i?.date ?? data.today, max:data.today }), field('time', 'Time', { type:'time', value:i?.time, optional:true }))}
    ${pair(field('place', 'Where?', { value:i?.place, maxlength:80 }), select('person', 'Who was hurt?', employees(), i?.person ?? '', { optional:true, blank:'Nobody, or not listed' }))}
    ${field('detail', 'What led up to it?', { value:i?.detail, rows:4, maxlength:4000, optional:true })}
    ${field('response', 'What was done right away?', { value:i?.response, rows:2, maxlength:2000, optional:true })}`;
}
const reportForm = () => openDrawer('New report', 'Report an event', `<p class="message">Get help first. Make the area safe, then write it down.</p>
  ${form('incident.report', incidentForm() + tick('urgent', '<b>Someone died, was admitted to a hospital, or lost a limb, part of a limb or an eye.</b> Call your safety lead now. OSHA has to hear about some of these within hours.'), 'Send report')}`);
function reviewForm(i) {
  const r = i.review ?? {}, o = data.options;
  return form('incident.review', `${pair(select('type', 'Kind of event', o.types, i.type), select('person', 'Employee', employees(), i.person ?? '', { optional:true, blank:'Nobody' }))}
    <div class="stack" data-when="case">
      ${pair(yesNo('work_related', 'Work-related?', r.work_related), yesNo('new_case', 'New case?', r.new_case, 'Not an earlier one coming back.'))}
      ${select('outcome', 'Most serious outcome so far', o.outcomes, r.outcome, { hint:'<a href="/help#first-aid" target="compliance-help">What counts as first aid?</a>' })}
      <div data-when="illness">${select('category', 'Kind of illness', Object.fromEntries(Object.entries(o.categories).filter(([k]) => k !== 'injury')), r.category === 'injury' ? undefined : r.category)}</div>
      ${pair(field('days_away', 'Days away', { type:'number', min:0, max:9999, value:r.days_away ?? 0, hint:'Calendar days, from the day after.' }), field('days_restricted', 'Days restricted or transferred', { type:'number', min:0, max:9999, value:r.days_restricted ?? 0, hint:'Not counting days away.' }))}
      ${field('log_text', 'Description for the log', { value:r.log_text, maxlength:300, optional:true, hint:'Injury, body part and what caused it. Needed for cases on the log.' })}
      ${tick('private', 'Privacy case. Leave the name off the log. <a href="/help#privacy" target="compliance-help">Which cases?</a>', r.private)}</div>
    ${field('cause', 'Why did it happen?', { value:r.cause, rows:3, maxlength:3000, optional:true, hint:'Needed before you can close it.' })}`, i.review ? 'Save review' : 'Finish review', i);
}
// Show the questions that fit the kind of event.
function fitReview() {
  const type = $('form[data-do="incident.review"] [name=type]', drawer)?.value;
  if (!type) return;
  const show = { case:['injury','illness'].includes(type), illness:type === 'illness' };
  for (const el of drawer.querySelectorAll('[data-when]')) {
    el.hidden = !show[el.dataset.when];
  }
  for (const el of drawer.querySelectorAll('[data-when] [name]')) el.disabled = !!el.closest('[hidden]');
}
const severeText = { reported:s => `Reported ${moment(s.reported)} · ${esc(s.reference)}`, exempt:s => 'No report needed: ' + esc(s.exempt),
  outside:() => 'It came too long after the event for a report under federal OSHA rules. Check your state’s rules, then settle it below.',
  open:s => `Report by <b>${moment(s.status.due)}</b>`, late:s => `The report was due <b>${moment(s.status.due)}</b>. Call now.` };
function severeBox(i) {
  const now = data.local, left = Object.fromEntries(Object.entries(data.options.severe).filter(([k]) => !i.severe.some(s => s.kind === k)));
  return i.severe.map(s => { const settled = ['reported','exempt'].includes(s.status.state);
    return `<div class="severe ${settled ? 'settled' : 'open'}"><b>${data.options.severe[s.kind]}</b><p>${severeText[s.status.state](s)}</p>
    ${settled ? '' : `${s.status.state === 'outside' ? '' : '<p>Call 1-800-321-OSHA (6742), your local OSHA office, or use osha.gov/report. A state plan may have its own number and shorter limits.</p>'}
      ${fold('I told OSHA', form('incident.told', `<input type="hidden" name="kind" value="${s.kind}"><input type="hidden" name="told" data-type="bool" value="true">${pair(field('reported', 'When?', { type:'datetime-local', value:now, max:now }), field('reference', 'Who, or a reference', { maxlength:200 }))}`, 'Save', i))}
      ${fold('No report is needed', form('incident.told', `<input type="hidden" name="kind" value="${s.kind}"><input type="hidden" name="told" data-type="bool" value="false">${field('exempt', 'Why not?', { maxlength:500, hint:'For example, admitted only for observation.' })}`, 'Save', i))}`}</div>`; }).join('') +
    (Object.keys(left).length ? fold('Add a death, hospital admission, amputation or eye loss', form('incident.severe', `${select('kind', 'What happened?', left)}
      ${pair(field('happened', 'When did it happen?', { type:'datetime-local', max:now, hint:'The admission or loss itself.' }), field('learned', 'When did you learn of it?', { type:'datetime-local', max:now }))}`, 'Start the clock', i), i.urgent && !i.severe.length) : '');
}
function incidentDrawer(i) {
  const o = data.options, isCase = ['injury','illness'].includes(i.type);
  if (i.hidden) return openDrawer(i.id, esc(i.title), `${stateBadge(i)}<p class="message">${icon('lock')}Only the safety leads and the person who reported this can read it.</p>${facts([['Date', date(i.date)], ['Where', esc(i.place)]])}`);
  const actions = data.records.action.filter(a => a.source === i.id && a.state !== 'void'), editable = lead() && i.state !== 'void';
  const r = i.review;
  openDrawer(i.id + ' · ' + o.types[i.type], esc(i.title), `<div class="meta">${stateBadge(i)}${i.recordable ? badge('late', 'On the injury log') : r && isCase ? badge('good', 'Not on the log') : ''}${r?.private ? badge('plain', 'Privacy case') : ''}</div>
    ${facts([['When', date(i.date) + (i.time ? ', ' + clock(i.time) : '')], ['Where', esc(i.place)], ['Employee', i.person ? esc(person(i.person)?.name) : ''], ['Reported', `${esc(i.reported_by)}, ${date(i.reported_on)}`],
      ['Outcome', r && isCase ? o.outcomes[r.outcome] : ''], ['Days away', r?.days_away || ''], ['Days restricted', r?.days_restricted || '']])}
    ${i.detail ? `<p>${esc(i.detail)}</p>` : ''}${i.response ? `<p><b>Done right away:</b> ${esc(i.response)}</p>` : ''}${r?.cause ? `<p><b>Cause:</b> ${esc(r.cause)}</p>` : ''}
    ${editable && isCase ? part('Telling OSHA', severeBox(i)) : ''}
    ${part('Corrective actions', (actions.length ? list(actions.map(actionRow)) : '<p class="muted">None yet.</p>') + (writes() && i.state !== 'void' ? `<div>${button(`data-act="new-action" data-source="${i.id}"`, 'Add action', 'slim', 'plus')}</div>` : ''))}
    ${editable ? part(r ? 'Review' : 'Review this report', r ? fold('Change the review', reviewForm(i)) : reviewForm(i)) : ''}
    ${editable && i.state === 'reviewed' ? part('Close', form('incident.close', '<p class="muted">Possible once the cause is written down and every action is checked.</p>', 'Close this event', i)) : ''}
    ${editable && i.state === 'closed' ? fold('Open again', form('incident.reopen', field('note', 'Why?', { maxlength:500 }), 'Open again', i)) : ''}
    ${editable ? fold('Edit the report', form('incident.edit', incidentForm(i), 'Save', i)) + voidForm('incident.void', i) : ''}${lead() || !isCase ? historyBox : ''}`);
  fitReview();
}

// ---- Actions
const actionState = a => a.state === 'open' ? due(a.due) : a.state === 'done' ? badge('soon', 'To check') : a.state === 'closed' ? badge('good', 'Closed') : badge('', 'Voided');
const actionRow = a => row(a.id, a.title, '', actionState(a) + idTag(a.id) + (a.priority === 'high' && a.state === 'open' ? badge('late', 'High priority') : ''), who(a.state === 'open' ? a.owner : a.done?.by));
views.actions = () => {
  const all = data.records.action.toSorted((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id.localeCompare(b.id)), open = all.filter(a => a.state === 'open');
  const sets = { open:['Open', open], mine:['Mine', open.filter(a => a.owner === data.user.login)], late:['Late', open.filter(a => a.due && a.due < data.today)], check:['To check', all.filter(a => a.state === 'done')], closed:['Closed', all.filter(a => a.state === 'closed').reverse()] };
  const rows = sets[filter.actions ?? 'open'][1].filter(a => matches(a.id, a.title, a.detail, a.owner, a.source));
  return `<section class="card panel"><div class="between toolbar">${chips('actions', sets, 'open')}${searchBox('Search actions…')}</div>${rows.length ? list(rows.map(actionRow)) : empty('No actions here', 'Actions come from events, failed inspection lines, or anything you add.')}</section>`;
};
const actionForm = (a, source) => `${field('title', 'What has to be done?', { value:a?.title, maxlength:160, hint:'Everyone can read this, so leave out names and medical details.' })}
  ${field('detail', 'Details', { value:a?.detail, rows:3, maxlength:2000, optional:true })}${source ? `<input type="hidden" name="source" value="${source}">` : ''}
  ${lead() ? pair(select('owner', 'Who does it?', owners(), a?.owner ?? '', { optional:true, blank:'Nobody yet' }), field('due', 'By when?', { type:'date', value:a?.due, optional:true })) : ''}
  ${select('priority', 'Priority', { normal:'Normal', high:'High' }, a?.priority ?? 'normal')}`;
function actionDrawer(a) {
  const source = a.source && find(a.source), mine = a.owner === data.user.login;
  openDrawer(a.id, esc(a.title), `<div class="meta">${actionState(a)}${a.priority === 'high' ? badge('late', 'High priority') : ''}</div>${a.detail ? `<p>${esc(a.detail)}</p>` : ''}
    ${facts([['Owner', esc(a.owner ?? 'Nobody yet')], ['Raised by', esc(a.raised_by)], ['Comes from', source ? `<button class="link" data-open="${source.id}">${source.id}</button>` : ''], ['Finished', a.done ? `${esc(a.done.by)}, ${date(a.done.on)}` : ''], ['What was done', esc(a.done?.note)], ['Checked', a.checked ? `${esc(a.checked.by)}, ${date(a.checked.on)}` : '']])}
    ${a.state === 'open' && writes() && (mine || lead()) ? part('Finish', form('action.finish', field('note', 'What was done?', { rows:2, maxlength:1000 }), 'Mark as finished', a)) : ''}
    ${a.state === 'done' && lead() ? part('Check the work', a.done.by === data.user.login ? '<p class="message">You finished this one, so another safety lead has to check it.</p>'
      : form('action.check', yesNo('good', 'Is it fixed?') + field('note', 'Note', { optional:true, maxlength:1000, hint:'Needed when it goes back.' }), 'Save', a)) : ''}
    ${writes() && ['open','done'].includes(a.state) ? fold('Add a note', form('action.note', field('note', 'Note', { rows:2, maxlength:1000 }), 'Add note', a)) : ''}
    ${lead() && a.state === 'open' ? fold('Edit', form('action.edit', actionForm(a), 'Save', a)) : ''}${lead() && a.state !== 'void' ? voidForm('action.void', a) : ''}${historyBox}`);
}

// ---- Inspections
views.inspections = () => {
  const lists = live('checklist').toSorted((a, b) => (a.next ?? '9999').localeCompare(b.next ?? '9999')), done = data.records.inspection.toSorted((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return `<div class="stack"><section class="card panel"><div class="section-title"><h3>Checklists<span>${lists.length}</span></h3></div>${lists.length ? list(lists.map(c => row(c.id, c.name, `${c.place} · ${plural(c.items.length, 'line')} · ${c.every_days ? 'every ' + plural(c.every_days, 'day') : 'when needed'}`,
      (c.next ? due(c.next) : badge('', 'No date')) + (c.last ? badge('plain', 'Last ' + date(c.last)) : ''), who(c.owner) + (writes() ? button(`data-inspect="${c.id}"`, 'Start', 'slim') : '')))) : empty('No checklists yet', 'Add the rounds your team walks, such as forklifts, guards or exits.')}</section>
    <section class="card panel"><div class="section-title"><h3>Finished inspections<span>${done.length}</span></h3></div>${done.length ? list(done.slice(0, 50).map(i => { const bad = i.results.filter(r => r.answer === 'fail').length;
      return row(i.id, i.name, `${date(i.date)} · ${i.by}`, (bad ? badge('late', plural(bad, 'problem')) : badge('good', 'No problems')) + idTag(i.id)); })) : empty('None yet', 'Start a checklist above.')}</section></div>`;
};
const checklistForm = c => `${pair(field('name', 'Name', { value:c?.name, maxlength:100 }), field('place', 'Area', { value:c?.place, maxlength:80 }))}
  ${field('items', 'What to check, one per line', { value:c?.items.join('\n'), rows:7, hint:'Write each line so that “yes” means safe.' })}
  ${pair(field('every_days', 'Repeat after how many days?', { type:'number', min:0, max:3660, value:c?.every_days ?? 30, hint:'0 means only when needed.' }), field('next', 'Next one', { type:'date', value:c?.next, optional:true }))}
  ${select('owner', 'Who does it?', owners(), c?.owner ?? '', { optional:true, blank:'Nobody yet', hint:'Problems found go to this person too.' })}`;
const archiver = (kind, r, label) => lead() ? form(kind + '.archive', '', label, r) : '';
const checklistDrawer = c => openDrawer(c.id, esc(c.name), `${facts([['Area', esc(c.place)], ['Repeats', c.every_days ? 'Every ' + plural(c.every_days, 'day') : 'When needed'], ['Next', date(c.next)], ['Last', date(c.last)], ['Owner', esc(c.owner ?? 'Nobody yet')]])}
  <ol class="lines">${c.items.map(i => `<li>${esc(i)}</li>`).join('')}</ol>${writes() ? `<div>${button(`data-inspect="${c.id}"`, 'Start inspection', 'primary')}</div>` : ''}
  ${lead() ? fold('Edit', form('checklist.save', checklistForm(c), 'Save', c)) + fold('Take out of use', archiver('checklist', c, 'Take out of use')) : ''}${historyBox}`);
const inspectDrawer = c => openDrawer(c.id, esc(c.name), `<form class="stack" data-do="inspection.add" data-list="${c.id}" data-list-version="${c.version}">${field('date', 'Date', { type:'date', value:data.today, max:data.today })}
  ${c.items.map((item, n) => `<fieldset class="answer"><legend>${esc(item)}</legend><div class="switch">${[['pass','Yes'],['fail','No'],['na','Does not apply']].map(([v, t]) => `<label><input type="radio" name="r${n}" value="${v}" required><span>${t}</span></label>`).join('')}</div>
    <label hidden>What is wrong?<textarea name="n${n}" rows="2" maxlength="500"></textarea></label></fieldset>`).join('')}
  <p class="muted">Every “No” becomes a corrective action, due in a week.</p><div class="error" role="alert"></div><div><button class="button primary">File inspection</button></div></form>`);
const inspectionDrawer = i => openDrawer(i.id, esc(i.name), `${facts([['Date', date(i.date)], ['By', esc(i.by)], ['Area', esc(i.place)]])}<ul class="results">${i.results.map(r => `<li>${badge(...({ pass:['good','Yes'], fail:['late','No'], na:['','Does not apply'] })[r.answer])}<div>${esc(r.item)}${r.note ? `<p class="muted">${esc(r.note)}</p>` : ''}</div></li>`).join('')}</ul>
  ${(rows => rows.length ? part('Corrective actions', list(rows.map(actionRow))) : '')(data.records.action.filter(a => a.source === i.id))}`);

// ---- Training
const trainText = { current:'In date', expiring:'Ends soon', expired:'Expired', missing:'Missing', none:'Not needed' };
views.training = () => {
  const courses = live('course'), people = live('person').filter(p => matches(p.name, p.job, p.department)).sort((a, b) => a.department.localeCompare(b.department) || a.name.localeCompare(b.name));
  const gap = p => courses.some(c => ['missing','expired','expiring'].includes(data.training[p.id][c.id].state) && data.training[p.id][c.id].needed);
  const sets = { all:['Everyone', people], gaps:['With gaps', people.filter(gap)] }, rows = sets[filter.training ?? 'all'][1];
  const cell = s => s.state === 'none' ? '<td class="cell"><span class="muted" aria-label="Not needed">·</span></td>'
    : `<td class="cell">${badge({ current:'good', expiring:'soon', expired:'late', missing:'late' }[s.state], trainText[s.state])}<small>${s.expires ? (s.state === 'expired' ? 'ended ' : 'until ') + date(s.expires) : s.date ? date(s.date) : ''}</small></td>`;
  return `<section class="card panel"><div class="between toolbar">${chips('training', sets, 'all')}${searchBox('Search people…')}<div class="row wrap">${lead() ? act('new-person', 'Add person', 'slim', 'plus') + act('new-course', 'Add course', 'slim', 'plus') : ''}</div></div>
    ${rows.length && courses.length ? `<div class="scroll"><table class="matrix"><thead><tr><th scope="col">Person</th>${courses.map(c => `<th scope="col"><button data-open="${c.id}">${esc(c.name)}</button></th>`).join('')}</tr></thead><tbody>
      ${rows.map(p => `<tr><th scope="row"><button data-open="${p.id}">${esc(p.name)}</button><small>${esc(p.job)} · ${esc(p.department)}</small></th>${courses.map(c => cell(data.training[p.id][c.id])).join('')}</tr>`).join('')}</tbody></table></div>`
      : empty(query || filter.training === 'gaps' ? 'Nobody matches' : 'Nothing to show yet', query || filter.training === 'gaps' ? 'Try a different search or show everyone.' : 'Add your people and the courses they need.')}</section>`;
};
const departments = () => [...new Set(live('person').map(p => p.department))].sort();
const personForm = p => `${field('name', 'Name', { value:p?.name, maxlength:80 })}${pair(field('job', 'Job title', { value:p?.job, maxlength:80 }), field('department', 'Department', { value:p?.department, maxlength:60, list:'departments' }))}<datalist id="departments">${departments().map(d => `<option value="${esc(d)}">`).join('')}</datalist>`;
const checks = (name, legend, options, on) => `<fieldset class="checks"><legend>${legend}</legend>${options.map(([v, t]) => `<label class="check"><input type="checkbox" name="${name}" value="${esc(v)}" data-type="list" ${on.includes(v) ? 'checked' : ''}><span>${esc(t)}</span></label>`).join('')}</fieldset>`;
const courseForm = c => `${pair(field('name', 'Course', { value:c?.name, maxlength:100 }), field('months', 'Good for how many months?', { type:'number', min:0, max:240, value:c?.months ?? 12, hint:'0 means it does not expire.' }))}
  ${tick('everyone', 'Everyone needs it', !c || c.departments === 'all')}<div data-departments ${!c || c.departments === 'all' ? 'hidden' : ''}>${checks('departments', 'Or only these departments', departments().map(d => [d, d]), Array.isArray(c?.departments) ? c.departments : [])}</div>${field('note', 'Note', { value:c?.note, optional:true, maxlength:500 })}`;
const certificateForm = course => form('certificate.add', `${select('course', 'Course', Object.fromEntries(live('course').map(c => [c.id, c.name])), course)}${pair(field('date', 'Date', { type:'date', value:data.today, max:data.today }), field('trainer', 'Who taught it?', { maxlength:100 }))}
  ${checks('people', 'Who was trained?', live('person').map(p => [p.id, p.name]), [])}`, 'Save training');
const personDrawer = p => { const held = data.records.certificate.filter(c => c.person === p.id).sort((a, b) => b.date.localeCompare(a.date));
  openDrawer(p.id, esc(p.name), `${facts([['Job', esc(p.job)], ['Department', esc(p.department)]])}${part('Training on file', held.length ? `<ul class="results">${held.map(c => `<li><div class="grow"><b>${esc(find(c.course)?.name)}</b><p class="muted">${date(c.date)} · ${esc(c.trainer)}</p>${lead() ? fold('Void', form('certificate.void', field('note', 'Why?', { maxlength:500 }), 'Void', c)) : ''}</div></li>`).join('')}</ul>` : '<p class="muted">None yet.</p>')}
    ${lead() ? fold('Edit', form('person.save', personForm(p), 'Save', p)) + fold('No longer works here', '<p class="muted">Their past records stay.</p>' + archiver('person', p, 'Mark as left')) : ''}${historyBox}`); };
const courseDrawer = c => openDrawer(c.id, esc(c.name), `${facts([['Good for', c.months ? plural(c.months, 'month') : 'Does not expire'], ['Needed by', c.departments === 'all' ? 'Everyone' : esc(c.departments.join(', '))], ['Note', esc(c.note)]])}
  ${lead() ? part('Record training', certificateForm(c.id)) + fold('Edit', form('course.save', courseForm(c), 'Save', c)) + fold('Take out of use', archiver('course', c, 'Take out of use')) : ''}${historyBox}`);

// ---- Chemicals
views.chemicals = () => {
  const all = live('chemical').sort((a, b) => a.name.localeCompare(b.name)), sets = { all:['All', all], missing:['No data sheet', all.filter(c => !c.sheet)] };
  const rows = sets[filter.chemicals ?? 'all'][1].filter(c => matches(c.id, c.name, c.maker, c.place, c.hazards));
  return `<section class="card panel"><div class="between toolbar">${chips('chemicals', sets, 'all')}${searchBox('Search chemicals…')}</div>${rows.length ? list(rows.map(c => row(c.id, c.name, `${c.maker} · ${c.place}${c.hazards ? ' · ' + c.hazards : ''}`,
    badge({ danger:'late', warning:'soon', none:'' }[c.signal], data.options.signals[c.signal]) + (c.sheet ? badge('good', 'Data sheet on file') : badge('late', 'No data sheet')), `<span class="who">${esc(c.amount)}</span>`))) : empty('No chemicals here', 'List every hazardous product on site, and where its data sheet is.')}</section>`;
};
const chemicalForm = c => `${field('name', 'Product name, as on the label', { value:c?.name, maxlength:120 })}${pair(field('maker', 'Maker', { value:c?.maker, maxlength:100 }), field('place', 'Where is it kept?', { value:c?.place, maxlength:100 }))}
  ${pair(select('signal', 'Signal word on the label', data.options.signals, c?.signal), field('amount', 'Usual amount', { value:c?.amount, maxlength:60, optional:true }))}${field('hazards', 'Hazards on the label', { value:c?.hazards, rows:2, maxlength:500, optional:true })}
  ${pair(field('sheet', 'Where is the data sheet?', { value:c?.sheet, maxlength:500, optional:true, hint:'A web link, folder or binder.' }), field('sheet_date', 'Date on the sheet', { type:'date', value:c?.sheet_date, max:data.today, optional:true }))}`;
const chemicalDrawer = c => openDrawer(c.id, esc(c.name), `<div class="meta">${badge({ danger:'late', warning:'soon', none:'' }[c.signal], data.options.signals[c.signal])}</div>${c.hazards ? `<p>${esc(c.hazards)}</p>` : ''}
  ${facts([['Maker', esc(c.maker)], ['Kept in', esc(c.place)], ['Amount', esc(c.amount)], ['Data sheet', /^https?:\/\//i.test(c.sheet) ? `<a href="${esc(c.sheet)}" target="_blank" rel="noopener noreferrer">Open the sheet</a>` : esc(c.sheet || 'Missing')], ['Sheet date', date(c.sheet_date)]])}
  ${lead() ? fold('Edit', form('chemical.save', chemicalForm(c), 'Save', c), !c.sheet) + fold('No longer on site', archiver('chemical', c, 'Take off the list')) : ''}${historyBox}`);

// ---- Deadlines
views.deadlines = () => {
  const all = live('deadline').sort((a, b) => a.due.localeCompare(b.due)), sets = { active:['Coming up', all.filter(d => d.state === 'active')], done:['Finished', all.filter(d => d.state === 'done')] };
  const rows = sets[filter.deadlines ?? 'active'][1].filter(d => matches(d.id, d.title, d.group, d.note));
  return `<section class="card panel"><div class="between toolbar">${chips('deadlines', sets, 'active')}${searchBox('Search deadlines…')}</div>${rows.length ? list(rows.map(d => row(d.id, d.title, d.note, (d.state === 'done' ? badge('good', 'Finished') : due(d.due)) + badge('plain', d.group) + (d.months ? badge('plain', d.months % 12 ? 'Every ' + plural(d.months, 'month') : d.months === 12 ? 'Every year' : `Every ${d.months / 12} years`) : ''), who(d.owner))))
    : empty('No deadlines here', 'Permits, filings, yearly services and reviews belong here.')}</section>${lead() && suggestions.some(s => !all.some(d => d.title === s.title)) ? `<section class="card panel tips"><div class="section-title"><h3>Common dates in the United States</h3><p class="muted">These do not apply to everyone. Check yours before you add one.</p></div>
    ${list(suggestions.filter(s => !all.some(d => d.title === s.title)).map(s => `<li class="task"><div><h4>${s.title}</h4><p>${s.note}</p></div><div class="side">${button(`data-suggest="${suggestions.indexOf(s)}"`, 'Add', 'slim')}</div></li>`))}</section>` : ''}`;
};
const suggestions = [
  { title:'Post the OSHA 300A summary', group:'OSHA records', on:'02-01', months:12, warn_days:60, note:'Last year’s signed summary, posted February 1 to April 30. 29 CFR 1904.32.' },
  { title:'Send the OSHA 300A data online', group:'OSHA records', on:'03-02', months:12, warn_days:60, note:'Required for some sizes and industries. 29 CFR 1904.41.' },
  { title:'Yearly fire extinguisher service', group:'Fire safety', months:12, warn_days:30, note:'Portable extinguishers get a maintenance check every year. 29 CFR 1910.157(e).' },
  { title:'Yearly check of lockout procedures', group:'Machines', months:12, warn_days:30, note:'Each energy control procedure is inspected at least once a year. 29 CFR 1910.147(c)(6).' }
];
const deadlineForm = d => `${field('title', 'What is due?', { value:d?.title, maxlength:140 })}${pair(field('group', 'Group', { value:d?.group, maxlength:60, hint:'Such as Permits or Fire safety.' }), field('due', 'Due date', { type:'date', value:d?.due }))}
  ${pair(field('months', 'Repeat after how many months?', { type:'number', min:0, max:240, value:d?.months ?? 12, hint:'0 means only once.' }), field('warn_days', 'Days of notice', { type:'number', min:0, max:365, value:d?.warn_days ?? 30 }))}
  ${select('owner', 'Who looks after it?', owners(), d?.owner ?? '', { optional:true, blank:'Nobody yet' })}${field('note', 'Note', { value:d?.note, rows:2, maxlength:1000, optional:true })}`;
const deadlineDrawer = d => openDrawer(d.id, esc(d.title), `<div class="meta">${d.state === 'done' ? badge('good', 'Finished') : due(d.due)}</div>${d.note ? `<p>${esc(d.note)}</p>` : ''}
  ${facts([['Group', esc(d.group)], ['Due', date(d.due)], ['Owner', esc(d.owner ?? 'Nobody yet')], ['Last done', d.last ? `${date(d.last.on)}, ${esc(d.last.by)}` : ''], ['Proof', esc(d.last?.evidence)]])}
  ${lead() && d.state === 'active' ? part('Done?', form('deadline.complete', field('on', 'Date it was done', { type:'date', value:data.today, max:data.today }) + field('evidence', 'Where is the proof?', { maxlength:500, hint:'A receipt number, folder or link.' }), 'Mark as done', d)) + fold('Edit', form('deadline.save', deadlineForm(d), 'Save', d)) + fold('Take off the list', archiver('deadline', d, 'Take off the list')) : ''}${historyBox}`);

// ---- Injury log
views.log = () => {
  const years = Object.keys(data.logs).sort().reverse();
  year = years.includes(year) ? year : years[0];
  const { rows, summary:s, waiting } = data.logs[year], c = Object.values(data.options.categories), k = Object.keys(data.options.categories);
  const box = (label, value, note = '') => `<div><small>${label}</small><b>${value}</b>${note ? `<small>${note}</small>` : ''}</div>`;
  return `<div class="stack"><div class="between wrap noprint"><div class="switch" role="group" aria-label="Year">${years.map(y => `<button data-year="${y}" aria-pressed="${y === year}">${y}</button>`).join('')}</div>
      <div class="row"><a class="button" href="/api/log/${year}.csv">${icon('download')}Export CSV</a>${act('print', 'Print', '', 'print')}</div></div>
    ${waiting ? `<div class="message warn">${icon('info')}${plural(waiting, 'injury or illness', 'injuries and illnesses')} from ${year} not reviewed yet, so these totals may still change.</div>` : ''}
    <section class="card panel"><div class="section-title"><h3>Cases in ${year}<span>${rows.length}</span></h3><p class="muted">Work-related cases beyond first aid, in the columns of the OSHA 300 log.</p></div>
    ${rows.length ? `<div class="scroll"><table class="log"><thead><tr><th>Case</th><th>Employee</th><th>Date</th><th>Where</th><th>Description</th><th>Result</th><th>Days away</th><th>Days restricted</th><th>Kind</th></tr></thead><tbody>${rows.map(r => `<tr><td><button class="link" data-open="${r.id}">${r.id}</button></td><td>${esc(r.name)}<small>${esc(r.job)}</small></td><td>${date(r.date)}</td><td>${esc(r.place)}</td><td>${esc(r.description)}</td>
      <td>${{ G:'G · Death', H:'H · Days away', I:'I · Restricted', J:'J · Other' }[r.column]}</td><td>${r.away}</td><td>${r.restricted}</td><td>${data.options.categories[r.category]}</td></tr>`).join('')}</tbody></table></div>` : empty('No cases on the log', 'If nothing recordable happens, the summary still has to be posted, with zeros.')}</section>
    <section class="card panel"><div class="section-title"><h3>Summary for ${year}</h3><p class="muted">The totals for Form 300A. Copy them to the official form, which a company executive has to sign.</p></div>
      <div class="totals">${box('G · Deaths', s.G)}${box('H · Cases with days away', s.H)}${box('I · Cases with restriction', s.I)}${box('J · Other cases', s.J)}${box('K · Days away', s.K)}${box('L · Days restricted', s.L)}</div>
      <div class="totals kinds">${c.map((name, n) => box(`M${n + 1} · ${name}`, s.M[k[n]])).join('')}</div>
      <div class="totals rates">${box('Average employees', s.employees?.toLocaleString('en-US') ?? '—')}${box('Hours worked', s.hours?.toLocaleString('en-US') ?? '—')}${box('Total case rate', s.trir ?? '—', 'per 100 full-time workers')}${box('Rate with days away or restricted', s.dart ?? '—', 'per 100 full-time workers')}</div>
      <div class="foot noprint">${fold(s.hours ? 'Change employees and hours' : 'Enter employees and hours', form('year.save', `<input type="hidden" name="year" value="${year}">${pair(field('employees', 'Average number of employees', { type:'number', min:1, value:s.employees ?? '' }), field('hours', 'Total hours worked by all employees', { type:'number', min:1, value:s.hours ?? '' }))}`, 'Save'), !s.hours)}</div></section></div>`;
};

// ---- Team
views.team = () => `<section class="card panel"><table class="directory"><thead><tr><th>Account</th><th>Access</th><th></th></tr></thead><tbody>${data.team.map(t => `<tr><td><div class="row">${avatar(t.login)}<strong>${esc(t.login)}</strong></div></td><td>${access[t.role]}${t.active ? '' : ' · disabled'}</td>
  <td>${t.login === data.user.login ? 'You' : button(`data-toggle="${esc(t.login)}" data-on="${t.active ? 0 : 1}"`, t.active ? 'Disable' : 'Enable', 'slim')}</td></tr>`).join('')}</tbody></table></section>
  <p class="muted foot">Safety leads see injury details and make decisions. Members report events, walk inspections and finish their own actions. Read only is for people who just need to look.</p>`;

const drawers = { INC:incidentDrawer, CAP:actionDrawer, CHK:checklistDrawer, INS:inspectionDrawer, EMP:personDrawer, TRN:courseDrawer, CHEM:chemicalDrawer, DUE:deadlineDrawer };
function open(id) {
  const record = find(id);
  if (!record) return toast('That record is no longer listed.');
  active = id;
  drawers[id.split('-')[0]](record);
  if ($('#history', drawer)) history(id);
}
const news = {
  report:reportForm, action:el => openDrawer('New', 'Add an action', form('action.add', actionForm(null, el?.dataset.source), 'Add action')),
  checklist:() => openDrawer('New', 'Add a checklist', form('checklist.save', checklistForm(), 'Add checklist')), certificate:() => live('course').length && live('person').length
    ? openDrawer('New', 'Record training', certificateForm()) : toast('Add people and courses first.'),
  person:() => openDrawer('New', 'Add a person', form('person.save', personForm(), 'Add person')), course:() => openDrawer('New', 'Add a course', form('course.save', courseForm(), 'Add course')),
  chemical:() => openDrawer('New', 'Add a chemical', form('chemical.save', chemicalForm(), 'Add chemical')), deadline:() => openDrawer('New', 'Add a deadline', form('deadline.save', deadlineForm(), 'Add deadline')),
  member:() => openDrawer('Team', 'Add an account', `<form class="stack" data-team>${field('login', 'Username', { minlength:2, maxlength:48, autocomplete:'off' })}${field('password', 'First password, at least 12 characters', { type:'password', minlength:12, maxlength:256, autocomplete:'new-password' })}${select('role', 'Access', access, 'member')}<div class="error" role="alert"></div><div><button class="button primary">Add account</button></div></form>`)
};
const acts = {
  close:() => closeDrawer(), refresh:async () => { await refresh(); toast('Up to date'); }, all:() => { showAll = !showAll; render(); }, print:() => window.print(),
  logout:async () => { await api('logout', {}); data = null; auth(false); },
  password:() => openDrawer('Your account', 'Change password', `<form class="stack" data-password>${field('current', 'Current password', { type:'password', autocomplete:'current-password' })}${field('password', 'New password, at least 12 characters', { type:'password', minlength:12, maxlength:256, autocomplete:'new-password' })}<div class="error" role="alert"></div><div><button class="button primary">Change password</button></div></form>`)
};
function go(to) {
  page = to;
  query = '';
  render();
  scrollTo(0, 0);
}

document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act],[data-inspect],[data-suggest],[data-toggle],[data-go],[data-page],[data-filter],[data-year],[data-scroll],[data-open]');
  if (!el || e.target.closest('a')) return;
  const d = el.dataset;
  try {
    if (d.act?.startsWith('new-')) { active = null; news[d.act.slice(4)](el); }
    else if (d.act) await acts[d.act]();
    else if (d.inspect) { active = d.inspect; inspectDrawer(find(d.inspect)); }
    else if (d.suggest) {
      const s = suggestions[d.suggest];
      let day = s.on ? data.today.slice(0, 5) + s.on : '';
      if (day && day < data.today) day = Number(day.slice(0, 4)) + 1 + day.slice(4);
      openDrawer('New', 'Add a deadline', form('deadline.save', deadlineForm({ ...s, due:day }), 'Add deadline'));
    }
    else if (d.toggle) { el.disabled = true; await api('team', { action:'toggle', login:d.toggle, active:d.on === '1' }); await refresh(); }
    else if (d.go) { const [to, id] = d.go.split(':'); go(to); open(id); }
    else if (d.page) go(d.page);
    else if (d.filter) { const [key, id] = d.filter.split(':'); filter[key] = id; render(); }
    else if (d.year) { year = d.year; render(); }
    else if (d.scroll) $(d.scroll).scrollIntoView({ behavior:'smooth' });
    else if (d.open && (!drawer.contains(el) || !dirty || confirm('Leave without saving what you typed?'))) open(d.open);
  } catch (error) { fail(error); }
});
drawer.addEventListener('click', e => { if (e.target === drawer) closeDrawer(); });
document.addEventListener('input', e => {
  if (e.target.id === 'search') {
    query = e.target.value;
    const at = e.target.selectionStart;
    render();
    const box = $('#search');
    box.focus();
    box.setSelectionRange(at, at);
  } else if (drawer.contains(e.target)) dirty = true;
});
document.addEventListener('change', async e => {
  if (e.target.id === 'as') {
    try { await api('person', { login:e.target.value }); filter = {}; await refresh(); } catch (error) { fail(error); }
  } else if (e.target.name === 'type') fitReview();
  else if (e.target.name === 'everyone') $('[data-departments]', e.target.form).hidden = e.target.checked;
  else if (e.target.type === 'radio') {
    const box = e.target.closest('.answer').lastElementChild, bad = e.target.value === 'fail';
    box.hidden = !bad;
    $('textarea', box).required = bad;
  }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const el = e.target, d = el.dataset, go = $('button:not([type=button])', el), said = $('.error', el);
  if (go.disabled) return;
  go.disabled = true;
  said.textContent = '';
  try {
    const input = read(el);
    if (d.auth) { await api(d.auth, input); return await refresh(); }
    if ('password' in d) { await api('password', input); closeDrawer(true); data = null; auth(false); return toast('Password changed. Sign in again.'); }
    if ('team' in d) { await api('team', input); closeDrawer(true); await refresh(); return toast('Account added'); }
    let body = { ...input, do:d.do, ...(d.id && { id:d.id, version:Number(d.version) }) };
    if (d.do === 'inspection.add') body = { do:d.do, checklist:d.list, checklist_version:Number(d.listVersion), date:input.date,
      results:[...el.querySelectorAll('.answer')].map((_, n) => ({ answer:input['r' + n], note:input['r' + n] === 'fail' ? input['n' + n] : '' })) };
    if (d.do === 'course.save' && input.everyone) body.departments = 'all';
    const { id } = await api('change', body);
    dirty = false;
    await refresh();
    const stay = drawer.open && !/archive|void|certificate|year/.test(d.do) && find(id);
    if (stay) open(id); else closeDrawer(true);
    toast('Saved');
  } catch (error) { if (said.isConnected) { said.textContent = error.message; said.scrollIntoView({ block:'nearest' }); } else fail(error); }
  finally { go.disabled = false; }
});
// The numbers behind each month, on hover and on keyboard focus.
function showTip(e) {
  const g = e.target.closest?.('[data-tip]');
  if (!g) { tip.hidden = true; return; }
  const m = data.stats.months[g.dataset.tip], box = g.getBoundingClientRect();
  tip.innerHTML = `<b>${new Date(m.month + '-15T12:00:00').toLocaleDateString('en-US', { month:'long', year:'numeric' })}</b>${series.map(([k, t]) => `<span><i class="${k}"></i>${t}<b>${m[k]}</b></span>`).join('')}`;
  tip.hidden = false;
  const left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, box.left + box.width / 2 - tip.offsetWidth / 2));
  // Positions set through the style object are allowed by the page's content policy.
  tip.style.left = left + 'px';
  tip.style.top = Math.max(8, box.top - tip.offsetHeight - 6) + 'px';
}
document.addEventListener('mouseover', showTip);
document.addEventListener('focusin', showTip);
addEventListener('scroll', () => tip.hidden = true, { passive:true });
// Bring the page up to date when someone comes back to it, unless they are typing.
document.addEventListener('visibilitychange', () => { if (!document.hidden && data && !drawer.open && document.activeElement?.id !== 'search') refresh().catch(fail); });
addEventListener('beforeunload', e => { if (dirty) e.preventDefault(); });

try {
  const session = await api('session');
  if (session.user) await refresh(); else auth(session.setup);
} catch (error) { app.innerHTML = `<p class="loading">${esc(error.message)}</p>`; }
