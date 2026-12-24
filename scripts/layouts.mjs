// Browser check of the sample at phone, tablet and desktop widths. It fails on
// script errors, blocked content and anything wider than the screen.
// Needs Playwright: npm install --no-save playwright
// Add --screens to renew the pictures in docs/screens as well.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildServer } from '../server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const folder = name => { const path = fileURLToPath(new URL(name, import.meta.url)); mkdirSync(path, { recursive:true }); return path; };
const out = folder('../dist/layouts/');
const browser = await chromium.launch(process.env.CI ? { channel:'chrome' } : {});

async function open(width, height, options = {}) {
  const server = buildServer({ demo:true });
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const page = await browser.newPage({ viewport:{ width, height }, ...options }), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  page.setDefaultTimeout(7000);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForSelector('.kpis');
  return { page, errors, close:async () => { await page.close(); server.close(); server.closeAllConnections(); } };
}
const view = (page, name) => page.locator(`.nav[data-page=${name}]`).click();
const shut = page => page.locator('dialog [data-act=close]').click();

async function exercise(width, height) {
  const { page, errors, close } = await open(width, height);
  const saved = () => page.locator('#notice', { hasText:'Saved' }).waitFor();
  const send = async label => { await page.evaluate(() => { document.querySelector('#notice').hidden = true; }); await page.locator('dialog').getByRole('button', { name:label, exact:true }).click(); await saved(); };
  async function capture(name) {
    await page.screenshot({ path:`${out}${name}-${width}.png` });
    const wide = await page.evaluate(() => ['html','main','dialog[open]','.panel'].flatMap(s => [...document.querySelectorAll(s)]
      .filter(el => el.scrollWidth > el.clientWidth + 1).map(el => [s, el.scrollWidth, el.clientWidth])));
    assert.deepEqual(wide, [], `${name} is wider than the ${width} pixel screen`);
  }
  try {
    for (const name of ['overview','incidents','actions','inspections','training','chemicals','deadlines','log']) { await view(page, name); await capture(name); }
    // The month chart explains itself.
    await view(page, 'overview');
    await page.locator('[data-tip="5"]').hover();
    assert.match(await page.locator('#tip').innerText(), /June 2026[^]*On the injury log\s*1/);
    // Tell OSHA about the hospital admission, review the case and find it on the log.
    await page.locator('.urgent').getByRole('button', { name:'Open' }).click();
    await page.locator('#history li').first().waitFor();
    await capture('incident');
    await page.getByText('I told OSHA').click();
    await page.getByLabel('Who, or a reference').fill('Wichita area office');
    await send('Save');
    await page.locator('.severe.settled').waitFor();
    await page.getByLabel('Work-related?').selectOption('true');
    await page.getByLabel(/New case/).selectOption('true');
    await page.getByLabel(/Most serious outcome/).selectOption('away');
    await page.getByLabel(/Description for the log/).fill('Crushed fingers, left hand, in tube bender');
    await page.getByRole('button', { name:'Finish review' }).click();
    await page.getByText('Enter the days away so far.').waitFor();
    await page.locator('[name=days_away]').fill('1');
    await send('Finish review');
    await shut(page);
    assert.equal(await page.locator('.urgent').count(), 0);
    await view(page, 'log');
    assert.equal(await page.locator('.log tbody tr').count(), 4);
    // Walk an inspection with one problem.
    await view(page, 'inspections');
    await page.locator('[data-inspect]').first().click();
    const lines = page.locator('.answer');
    for (let n = 0; n < await lines.count(); n++) await lines.nth(n).locator(`input[value=${n ? 'pass' : 'fail'}]`).check();
    await page.getByLabel('What is wrong?').first().fill('Horn is silent on truck 1.');
    await send('File inspection');
    await page.locator('dialog', { hasText:'Failed check: Horn and lights work' }).waitFor();
    await capture('inspection');
    await shut(page);
    // Add one of everything a lead adds.
    await view(page, 'training');
    await page.getByRole('button', { name:'Add person' }).click();
    await page.getByLabel('Name', { exact:true }).fill('Zoe Park');
    await page.getByLabel('Job title').fill('Assembler');
    await page.getByLabel('Department').fill('Assembly');
    await send('Add person');
    await shut(page);
    await page.getByRole('button', { name:'Add course' }).click();
    await page.locator('dialog [name=name]').fill('First aid');
    await page.getByLabel('Everyone needs it').uncheck();
    await page.locator('.checks').getByLabel('Office').check();
    await send('Add course');
    await shut(page);
    assert.equal(await page.locator('.matrix tr', { hasText:'Nora Quinn' }).getByText('Missing').count(), 1);
    await page.getByRole('button', { name:'Record training' }).click();
    await page.locator('dialog [name=course]').selectOption({ label:'First aid' });
    await page.getByLabel('Who taught it?').fill('Red Cross');
    await page.getByLabel('Nora Quinn').check();
    await send('Save training');
    assert.equal(await page.locator('.matrix tr', { hasText:'Nora Quinn' }).getByText('Missing').count(), 0);
    await view(page, 'deadlines');
    await page.getByRole('button', { name:'Yearly check of lockout procedures' }).click();
    await page.getByLabel(/Where is the proof/).fill('Binder 3');
    await send('Mark as done');
    await page.locator('dialog', { hasText:'Dec 18, 2027' }).waitFor();
    await shut(page);
    // A member sees that an injury happened, but not to whom.
    await page.locator('#as').selectOption('casey');
    await page.locator('.profile', { hasText:'Member' }).waitFor();
    assert.equal(await page.locator('.nav[data-page=log]').count(), 0);
    await view(page, 'incidents');
    await page.locator('.task', { hasText:'Details are private' }).first().click();
    await page.getByText('Only the safety leads and the person who reported this can read it.').waitFor();
    await shut(page);
    await page.getByRole('button', { name:'Report an event' }).click();
    await page.getByLabel('What kind of event?').selectOption('near_miss');
    await page.getByLabel(/What happened/).fill('Ladder slipped');
    await page.getByLabel('Where?').fill('Dock');
    await capture('report');
    await send('Send report');
    const help = await page.goto(page.url() + 'help');
    assert.equal(help.status(), 200);
    await capture('help');
    // One refused request is part of the walk: the review without its days away.
    assert.equal(errors.length, 1);
    assert.match(errors[0], /status of 400/);
    console.log(width + ' px passed');
  } finally { await close(); }
}
async function screens() {
  const path = folder('../docs/screens/');
  const { page, close } = await open(1380, 900, { deviceScaleFactor:2 });
  const shot = name => page.screenshot({ path:path + name + '.png' });
  await shot('overview');
  for (const name of ['training','log']) { await view(page, name); await shot(name); }
  await view(page, 'overview');
  await page.locator('.urgent').getByRole('button', { name:'Open' }).click();
  await page.locator('#history li').first().waitFor();
  await shot('incident');
  await close();
}
try { await Promise.all([[390, 844], [820, 1100], [1440, 1000]].map(size => exercise(...size)).concat(process.argv.includes('--screens') ? screens() : [])); }
finally { await browser.close(); }
