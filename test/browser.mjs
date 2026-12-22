// The released file offline in Edge, desktop and phone. Usage: node test/browser.mjs <folder for pictures>
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright-core');
import path from 'node:path'; import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const dir = process.argv[2] ?? 'test', url = pathToFileURL(path.resolve('release/DienstBeleg.html')).href, b = await chromium.launch({ channel: 'msedge' });
let ok = 0, bad = 0; const t = (n, a, e) => { JSON.stringify(a) === JSON.stringify(e) ? ok++ : (bad++, console.log('FAIL', n, JSON.stringify(a), 'expected', JSON.stringify(e))); };
for (const [name, w, h] of [['desk', 1240, 900], ['phone', 390, 844]]) {
  const c = await b.newContext({ offline: true, viewport: { width: w, height: h }, colorScheme: name === 'phone' ? 'dark' : 'light', acceptDownloads: true }), p = await c.newPage(), err = [], req = [];
  p.setDefaultTimeout(5000); p.on('pageerror', e => err.push(String(e))); p.on('console', m => m.type() === 'error' && err.push(m.text())); p.on('request', r => /^(http|ws)/.test(r.url()) && req.push(r.url()));
  const over = () => p.evaluate(() => document.documentElement.scrollWidth > innerWidth), put = async (k, s) => { await p.fill('#' + k, s); await p.waitForTimeout(450); }, big = () => p.innerText('.big'), file = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-out=csv]')]); return fs.readFileSync(await d.path(), 'utf8'); };
  const code = async (s, kind) => { const l = await p.locator('.code b').allInnerTexts(), i = l.indexOf(s); await p.selectOption(`[data-code="${i}"][data-f=kind]`, kind); return i; };
  await p.goto(url); t(name + ' start', [await p.isVisible('#codes'), await over()], [false, false]);
  await p.click('#demo'); await p.screenshot({ path: `${dir}/${name}_1.png`, fullPage: true });
  const all = await p.locator('#list select').count(); t(name + ' demo', [await big(), /undefined|NaN|\[object/.test(await p.innerText('body')), await over()], [`${all} geänderte Diensttage bei 8 von 10 Personen`, false, false]);
  await p.selectOption('[data-state="0"]', '2'); await p.fill('[data-note="0"]', '=1+1; "Test"'); t(name + ' one is clear', await p.innerText('#unclear'), `${all - 1} Einträge sind noch nicht eingeordnet.`);
  { const s = await file(); t(name + ' csv', [s.includes('Notfall'), s.includes('"\'=1+1; ""Test"""'), s.includes('Lang')], [true, true, true]); }
  await p.check('#hide'); t(name + ' numbers instead of names', [/Aydin|Lang|Haddad/.test(await p.innerText('#result')), /Aydin|Lang|Haddad/.test(await file()), await p.inputValue('[data-note="0"]')], [false, false, '=1+1; "Test"']); await p.uncheck('#hide');
  await p.fill('[data-o=tol]', '60'); t(name + ' tolerance', await p.locator('#list select').count() < all, true); await p.fill('[data-o=tol]', 'x'); t(name + ' wrong number', [await p.locator('#result .big').count(), (await p.innerText('#oops')).startsWith('Bitte eine ganze Zahl')], [0, true]); await p.fill('[data-o=tol]', '5');
  if (name === 'desk') { await p.emulateMedia({ media: 'print' }); fs.writeFileSync(`${dir}/print.pdf`, await p.pdf({ preferCSSPageSize: true, printBackground: true })); await p.emulateMedia({ media: null }); }
  // own plans: month, codes, names
  await p.click('#clear'); const H = 'Name;1;2;3;4;5\n', evil = '<img src=x onerror=alert(1)>';
  await put('a', H + `Eva Roth;D1;D1;-;-;${evil}\nCan Kaya;D1;;;;`); t(name + ' asks for the month', (await p.innerText('#na')).startsWith('Bitte unten den Monat'), true);
  await p.fill('#when', '2026-11'); await put('b', H + 'Kaya, Can;D1;D1;;;\nEva Lenz;D1;-;-;-;'); t(name + ' codes open', [(await big()).startsWith('Noch zu klären:'), await p.locator('#codes img, #result img').count()], [true, 0]);
  await code(evil, 'away'); const k = await code('D1', 'work'); await p.fill(`[data-code="${k}"][data-f=from]`, '7'); await p.fill(`[data-code="${k}"][data-f=to]`, '15:30'); await p.waitForTimeout(400); t(name + ' suggestion for - still open', await big(), 'Noch zu klären: -'); await p.click('#agree');
  t(name + ' own code', [await big(), (await p.innerText('#result')).includes('Eva Roth: nur im genehmigten Plan')], ['1 geänderter Diensttag bei 1 von 1 Person', true]);
  await p.selectOption('[data-pair="Eva Roth"]', 'Eva Lenz'); t(name + ' names joined', await big(), '2 geänderte Diensttage bei 2 von 2 Personen'); t(name + ' other reason of absence is not shown', (await p.innerText('#result')).includes('onerror'), false);
  await put('b', 'Name;Datum;Beginn;Ende\nEva Roth;01.11.2026;06:58;15:31\nEva Roth;02.11.2026;07:00;17:00\nCan Kaya;02.11.2026;07:00;15:30'); await p.click('#agree'); t(name + ' time clock', [await big(), (await p.innerText('#result')).includes('Nach Dienstende gearbeitet'), (await p.innerText('#open')).includes('kein Eintrag in der Zeiterfassung'), (await file()).includes('NICHT VERGLICHEN')], ['2 geänderte Diensttage bei 2 von 2 Personen', true, true, true]);
  await p.selectOption('[data-o=empty]', 'gone'); t(name + ' missing line counted on request', await big(), '3 geänderte Diensttage bei 2 von 2 Personen');
  await put('a', H + 'Eva;06:00-14:00;;;;'); await put('b', H + 'Eva;X;;;;'); t(name + ' a guess is not a confirmation', [await big(), await p.locator('[data-out]').count(), await p.inputValue('[data-f=kind]')], ['Noch zu klären: X', 0, 'free']);
  await p.click('#agree'); t(name + ' confirmed', [await big(), await p.locator('#agree').count()], ['1 geänderter Diensttag bei 1 von 1 Person', 0]);
  await p.fill('#b', H + 'Eva;X;K;;;'); t(name + ' old report is gone at once', [await p.locator('#result *').count(), await p.locator('[data-out]').count()], [0, 0]); await p.waitForTimeout(450); t(name + ' new text needs a new confirmation', [await big(), await p.innerText('#agree')], ['Noch zu klären: K, X', 'Alle 2 Vorschläge stimmen']);
  await p.selectOption('[data-code="1"][data-f=kind]', 'away'); await p.selectOption('[data-code="0"][data-f=kind]', 'free'); t(name + ' chosen one by one', await big(), 'Keine Abweichung gefunden');
  await p.setInputFiles('[data-file=b]', { name: 'b.csv', mimeType: 'text/csv', buffer: Buffer.from(H + 'Eva;X;;;;') }); await p.waitForTimeout(300); t(name + ' a file needs a new confirmation too', [await big(), await p.locator('[data-out]').count()], ['Noch zu klären: X', 0]);
  { const h = 'Name;1;2;3;Std.;5;6;7;8;9;10\nEva;06:00-14:00;6-14;6-14;24;6-14;6-14;6-14;6-14;6-14;6-14'; await put('a', h); await put('b', h.replace('06:00-14:00', '06:00-17:00')); t(name + ' missing day in the header stops', [(await p.innerText('#nb')).startsWith('Die Tage in der Kopfzeile'), await p.locator('#result *').count()], [true, 0]); }
  await put('a', H + 'Eva;6-14;;;;\nMax;6-14;;;;'); await put('b', H + 'Eva;6-14;;;;'); t(name + ' no clean result with somebody missing', await big(), 'Keine Abweichung gefunden, aber nicht alles war vergleichbar');
  await put('a', H + 'Eva;6-14;;;;'); await put('b', H + 'E. Roth;6-15;;;;\nEva R.;6-17;;;;'); await p.selectOption('[data-pair=Eva]', 'E. Roth'); await p.selectOption('[data-state="0"]', '1'); await p.selectOption('[data-pair=Eva]', 'Eva R.'); t(name + ' a mark does not move to another duty', await p.innerText('#unclear'), '1 Eintrag ist noch nicht eingeordnet.');
  await put('b', 'nur Text'); t(name + ' no table', [(await p.innerText('#nb')).startsWith('Ich finde keine Zeile'), await p.locator('#result .big').count()], [true, 0]);
  await p.setInputFiles('[data-file=b]', { name: 'x.xlsx', mimeType: 'x', buffer: Buffer.from([0x50, 0x4b, 3, 4]) }); await p.waitForTimeout(200); t(name + ' excel file', (await p.innerText('#nb')).startsWith('Das ist eine Excel-Datei'), true);
  t(name + ' no error, no request', [err, req], [[], []]); await c.close();
}
await b.close(); console.log(ok, 'ok', bad, 'failed'); process.exit(bad ? 1 : 0);
