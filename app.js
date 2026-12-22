// Page. build_single.mjs joins core.js and this file.
const $ = q => document.querySelector(q), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';'), many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const KIND = { '': 'Bitte wählen', work: 'Dienst', free: 'frei', away: 'abwesend' };
const STATE = ['offen', 'Zustimmung lag vor', 'Notfall', 'auf eigenen Wunsch', 'Fehler im Plan'];
let text = { a: '', b: '' }, month = null, legend = {}, V = {}, O = {}, pairs = {}, marks = new Map(), hide = false, now = null;

const KINDNAME = { free: 'Dienst statt frei', away: 'Dienst statt eingetragener Abwesenheit', moved: 'Dienst verlegt', gone: 'Dienst entfallen', before: 'Vor Dienstbeginn gearbeitet', after: 'Nach Dienstende gearbeitet', extra: 'Weiterer Dienst am selben Tag', late: 'Dienst später begonnen', early: 'Dienst früher beendet', hole: 'Dienst unterbrochen' };
const kindsOf = i => i.type === 'times' ? [...new Set(i.parts.map(x => x.part))] : [i.type === 'free' && i.instead ? 'away' : i.type], span = m => `${Math.floor(m / 60)}:${two(m % 60)} Std.`, hoursText = () => String(O.rest).replace('.', ',');
const partsText = i => i.parts.map(x => `${span(x.to - x.from)} ${showShift(x)}`), keyOf = i => JSON.stringify([i.who, i.other, i.date, i.plan, i.work]);

// ---------- demo: made-up ward, ten-day pattern ----------
function demo() {
  const names = ['Aydin, Selin', 'Bauer, Jonas', 'Dimitrova, Mila', 'Engel, Ruth', 'Haddad, Omar', 'Kowalski, Piotr', 'Lang, Vera', 'Nguyen, Linh', 'Schuster, Tim', 'Weiß, Carla'], head = 'Name;' + [...Array(30).keys()].map(i => i + 1).join(';');
  const plan = names.map((n, i) => [...Array(30)].map((_, d) => 'FFSSNNXXXX'[(d + 10 - i) % 10])), work = plan.map(r => [...r]);
  const set = (n, d, c) => { work[names.findIndex(x => x.startsWith(n))][d - 1] = c; };
  set('Aydin', 11, 'K'); set('Aydin', 12, 'K'); set('Dimitrova', 11, 'F'); set('Dimitrova', 12, 'F'); set('Bauer', 8, 'N'); set('Haddad', 5, '05:15-14:00'); set('Haddad', 6, '06:00-15:10'); set('Lang', 4, 'S'); set('Lang', 5, 'F'); set('Lang', 14, 'F'); set('Lang', 24, 'S'); set('Lang', 25, 'F'); set('Nguyen', 17, 'F'); set('Engel', 16, 'X'); set('Kowalski', 27, 'S'); set('Schuster', 10, 'S'); set('Schuster', 11, 'S');
  const table = g => [head, ...g.map((r, i) => `${names[i]};${r.join(';')}`)].join('\n');
  text = { a: table(plan), b: table(work) }; month = { y: 2026, m: 11 }; $('#when').value = '2026-11';
  legend = { F: { kind: 'work', ranges: [[360, 840]] }, S: { kind: 'work', ranges: [[810, 1290]] }, N: { kind: 'work', ranges: [[1260, 1830]] }, X: { kind: 'free' }, K: { kind: 'away' } };
}

// ---------- reading ----------
const WHY = { size: 'Das ist zu groß für einen Dienstplan. Bitte nur einen Monat einfügen.', long: 'Die Liste reicht über mehr als ein Jahr. Bitte nur einen Monat einfügen.', cols: 'Die Tage in der Kopfzeile sind nicht lückenlos, oder dort steht noch ein weiteres Datum. Bitte alle Tage von Anfang bis Ende einfügen, jeder mit seiner Überschrift.', blocks: 'Unter dem Plan beginnt ein zweiter Block mit anderen Tagen. Bitte die Blöcke einzeln vergleichen.', head: 'Ich finde keine Zeile mit den Tagen des Monats. Bitte die Tabelle mit der Kopfzeile einfügen, eine Spalte je Tag.', month: 'Bitte unten den Monat angeben. Stimmt er schon, dann passen die Tage in der Kopfzeile nicht zu ihm.', name: 'Ich finde keine Spalte mit Namen links von den Tagen.' };
const FAULT = { noname: 'ohne Namen', twice: 'Name kommt mehrfach vor', date: 'Datum nicht lesbar', time: 'Beginn oder Ende fehlt' };
// After new text every meaning is a suggestion again until the user confirms it.
function load(changed = true) { O = {}; pairs = {}; marks = new Map(); if (changed) for (const c in legend) legend[c].hint = true; fresh(true); }
function stale() { now = null; $('#result').innerHTML = ''; } // no old report or export while something is being changed
function fresh(first) {
  if (first) for (const c of new Set(['a', 'b'].flatMap(k => readVersion(cells(text[k]), legend, month).codes))) if (!Object.hasOwn(legend, c)) legend[c] = { kind: guessKind(c), ranges: [], hint: true };
  for (const k of ['a', 'b']) {
    if (first && $('#' + k).value !== text[k]) $('#' + k).value = text[k];
    V[k] = text[k].trim() ? readVersion(cells(text[k]), legend, month) : null;
    const v = V[k], f = v?.faults ?? [], stop = f.find(x => WHY[x.f]);
    $('#n' + k).innerHTML = !v ? '' : stop ? `<p class="note bad">${WHY[stop.f]}</p>` : `<p class="note">${many(v.people.length, 'Person', 'Personen')}, ${v.dates.length ? `${showDate(v.dates[0])} bis ${showDate(v.dates.at(-1))}` : 'keine Tage'}${v.list ? ', Liste aus der Zeiterfassung' : ''}.</p>`
      + (v.skipped.length ? `<p class="note">Übersprungen: ${v.skipped.slice(0, 6).map(esc).join(', ')}${v.skipped.length > 6 ? ' und weitere' : ''}.</p>` : '')
      + (f.length ? `<p class="note bad">Bitte prüfen: ${f.slice(0, 6).map(x => `Zeile ${x.line}: ${FAULT[x.f]} (${esc(x.text)})`).join('; ')}${f.length > 6 ? ` und ${f.length - 6} weitere` : ''}.</p>` : '');
  }
  $('#clear').hidden = !text.a && !text.b;
  $('#month').hidden = !month && !['a', 'b'].some(k => V[k]?.faults.some(f => f.f === 'month'));
  if (first) drawCodes();
  drawSettings(first); result();
}
const allCodes = () => [...new Set(['a', 'b'].flatMap(k => V[k]?.codes ?? []))].sort((x, y) => x.localeCompare(y, 'de'));
const lacks = c => !legend[c]?.kind || legend[c].hint || (legend[c].kind === 'work' && !legend[c].ranges?.length);
function drawCodes() {
  const l = allCodes(), hints = l.filter(c => legend[c].kind && legend[c].hint);
  $('#codes').hidden = !l.length;
  $('#codes').innerHTML = '<h2>2. Was bedeuten die Kürzel?</h2><p class="hint">Urlaub, Krankheit und Ähnliches heißt hier nur „abwesend“. Dienste brauchen Beginn und Ende. Geteilte Dienste ganz in das erste Feld: 6:00-10:00/16:00-20:00.</p>' + l.map((c, i) => {
    const g = legend[c], r = g.ranges ?? [], from = g.raw?.[0] ?? (r.length > 1 ? r.map(x => showTime(x[0]) + '-' + showTime(x[1])).join('/') : r.length ? showTime(r[0][0]) : ''), to = g.raw?.[1] ?? (r.length === 1 ? showTime(r[0][1]) : '');
    return `<div class="code${lacks(c) ? ' todo' : ''}"><b>${esc(c)}</b><select data-code="${i}" data-f="kind" aria-label="Bedeutung von ${esc(c)}">${Object.entries(KIND).map(([v, s]) => `<option value="${v}"${g.kind === v ? ' selected' : ''}>${s}</option>`).join('')}</select>${g.kind === 'work' ? `<input data-code="${i}" data-f="from" placeholder="Beginn" aria-label="Beginn von ${esc(c)}" value="${esc(from)}"><input data-code="${i}" data-f="to" placeholder="Ende" aria-label="Ende von ${esc(c)}" value="${esc(to)}">` : ''}${g.kind && g.hint ? '<span class="hint">Vorschlag</span>' : ''}</div>`;
  }).join('') + (hints.length ? `<div class="row"><button type="button" class="btn" id="agree">${hints.length === 1 ? 'Vorschlag stimmt' : `Alle ${hints.length} Vorschläge stimmen`}</button></div>` : '');
}
function drawSettings(first) {
  const A = V.a, B = V.b, ready = A?.people.length && B?.people.length; $('#set').hidden = !ready; if (!ready) { now = null; return; }
  const from = Math.max(A.dates[0], B.dates[0]), to = Math.min(A.dates.at(-1), B.dates.at(-1));
  if (!first && O.from !== undefined) return;
  O = { from, to, tol: 5, rest: 11, empty: 'open' };
  const iso = n => new Date(n * 864e5).toISOString().slice(0, 10), r = from <= to ? compare(A, B, { ...O, pairs }) : { onlyA: [], onlyB: [] };
  $('#set').innerHTML = `<h2>3. Was soll verglichen werden?</h2><div class="fields"><label>Erster Tag<input type="date" data-o="from" value="${iso(O.from)}"></label><label>Letzter Tag<input type="date" data-o="to" value="${iso(O.to)}"></label><label>Bis zu so vielen Minuten übergehen<input data-o="tol" inputmode="numeric" value="${O.tol}"></label><label>Ruhezeiten melden unter (Stunden)<input data-o="rest" inputmode="decimal" value="${hoursText()}"></label>${B.list ? '<label>Geplanter Dienst ohne Eintrag in der Liste<select data-o="empty"><option value="open">offen lassen</option><option value="gone">als entfallen zählen</option></select></label>' : ''}</div><p id="oops" class="bad" role="alert"></p>`
    + (r.onlyA.length ? `<h3>Nur im genehmigten Plan</h3><p class="hint">Steht die Person im anderen Plan unter einem anderen Namen? Ohne Zuordnung wird sie nicht verglichen.</p><div class="fields">${r.onlyA.map(n => `<label>${esc(n)}<select data-pair="${esc(n)}"><option value="">fehlt im gearbeiteten Plan</option>${r.onlyB.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}</select></label>`).join('')}</div>` : '');
}

// ---------- result ----------
const unclearText = (n, all) => !all ? '' : n ? `${many(n, 'Eintrag ist', 'Einträge sind')} noch nicht eingeordnet.` : 'Alle Einträge sind eingeordnet.', stateOf = i => marks.get(keyOf(i)) ?? { s: 0, note: '' };
const table = (cls, head, rows) => `<table class="${cls}"><thead><tr>${head.map(h => `<th${h[0] === '#' ? ' class="n"' : ''}>${h.replace('#', '')}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const days = (a, b) => a === b ? showDate(a) : `${showDate(a)} bis ${showDate(b)}`;
function result() {
  const box = $('#result'), A = V.a, B = V.b, say = (big, small = '') => { box.innerHTML = `<section class="card"><p class="big">${big}</p>${small && `<p>${small}</p>`}</section>`; }; now = null;
  if (!A?.people.length || !B?.people.length) { box.innerHTML = ''; return; }
  const first = Math.max(A.dates[0], B.dates[0]), last = Math.min(A.dates.at(-1), B.dates.at(-1));
  if (first > last) return say('Die beiden Pläne haben keinen gemeinsamen Tag.');
  if (O.from > O.to) return say('Der letzte Tag liegt vor dem ersten.');
  if (O.from < first || O.to > last) return say('Der Zeitraum reicht über einen der beiden Pläne hinaus.', `Gemeinsam sind die Tage von ${showDate(first)} bis ${showDate(last)}.`);
  const open = allCodes().filter(lacks); if (open.length) return say(`Noch zu klären: ${open.slice(0, 8).map(esc).join(', ')}${open.length > 8 ? ' und weitere' : ''}`, 'Sobald alle Kürzel eine bestätigte Bedeutung haben, erscheint hier die Liste.');
  const r = compare(A, B, { ...O, pairs }), dev = r.items, order = [...new Set([...A.people, ...B.people].map(p => p.name))].sort((a, b) => a.localeCompare(b, 'de')), who = n => hide ? `Person ${order.indexOf(n) + 1}` : n;
  // everything that was not compared: shown first, and part of every export
  const gaps = []; if (O.from > A.dates[0]) gaps.push(['', `${days(A.dates[0], O.from - 1)}: nicht im Vergleich`]); if (O.to < A.dates.at(-1)) gaps.push(['', `${days(O.to + 1, A.dates.at(-1))}: nicht im Vergleich`]);
  for (const n of r.onlyA) gaps.push([n, 'nur im genehmigten Plan']); for (const n of r.onlyB) gaps.push([n, 'nur im gearbeiteten Plan']);
  for (const [k, v] of [['genehmigten', A], ['gearbeiteten', B]]) for (const f of v.faults) if (f.f !== 'time') gaps.push(['', `Zeile ${f.line} im ${k} Plan: ${FAULT[f.f] ?? 'nicht lesbar'}`]);
  now = { r, dev, who, gaps };
  const kinds = Object.keys(KINDNAME).map(k => [k, dev.filter(i => kindsOf(i).includes(k))]).filter(x => x[1].length).sort((a, b) => b[1].length - a[1].length), incomplete = gaps.length || r.unsure.length;
  const what = i => i.type === 'times' ? i.parts.map(x => `${KINDNAME[x.part]}<small>${span(x.to - x.from)}, ${showShift(x)}</small>`).join('') : KINDNAME[kindsOf(i)[0]], hint = i => i.hints.length ? `<small>Gleicher Dienst entfällt bei: ${i.hints.slice(0, 2).map(h => esc(who(h))).join(', ')}</small>` : '';
  const per = order.map(n => [n, dev.filter(i => i.who === n), r.rests.filter(x => x.who === n).length]).filter(x => x[1].length || x[2]).sort((a, b) => b[1].length - a[1].length || b[2] - a[2]);
  box.innerHTML = `<section class="card"><p class="sheet">Vergleich des genehmigten mit dem gearbeiteten Dienstplan, ${days(O.from, O.to)}</p>
    <p class="big">${dev.length ? `${many(dev.length, 'geänderter Diensttag', 'geänderte Diensttage')} bei ${new Set(dev.map(i => i.who)).size} von ${many(r.both, 'Person', 'Personen')}` : incomplete ? 'Keine Abweichung gefunden, aber nicht alles war vergleichbar' : 'Keine Abweichung gefunden'}</p>
    ${incomplete ? `<p class="bad">Der Vergleich ist unvollständig: ${[r.unsure.length ? many(r.unsure.length, 'Diensttag ist offen', 'Diensttage sind offen') : '', gaps.length ? many(gaps.length, 'weitere Lücke', 'weitere Lücken') : ''].filter(Boolean).join(', ')}. Alles steht unten unter „Nicht verglichen“.</p>` : ''}
    <p id="unclear">${unclearText(dev.filter(i => !stateOf(i).s).length, dev.length)}</p>
    <p class="hint">${days(O.from, O.to)}, ${many(r.planned, 'geplanter Diensttag', 'geplante Diensttage')}. ${O.tol ? `Unterschiede bis ${many(O.tol, 'Minute', 'Minuten')} sind nicht aufgeführt. ` : ''}${r.away ? `${many(r.away, 'geplanter Diensttag', 'geplante Diensttage')} mit eingetragener Abwesenheit ${r.away === 1 ? 'zählt' : 'zählen'} nicht als Abweichung.` : ''}</p>
    ${r.turned.length ? `<p class="hint">Als dieselbe Person behandelt: ${r.turned.slice(0, 8).map(([a, b]) => hide ? esc(who(a)) : `${esc(a)} = ${esc(b)}`).join(', ')}${r.turned.length > 8 ? ` und ${r.turned.length - 8} weitere` : ''}.</p>` : ''}
    ${kinds.length ? table('counts', ['Art', '#Tage', '#Personen', '#Sa/So'], kinds.map(([k, l]) => `<tr><td>${KINDNAME[k]}</td><td class="n">${l.length}</td><td class="n">${new Set(l.map(i => i.who)).size}</td><td class="n">${l.filter(i => [0, 6].includes(dateParts(i.date).w)).length}</td></tr>`)) : ''}
    ${dev.some(i => kindsOf(i).length > 1) ? '<p class="hint">Ein Tag kann in mehreren Zeilen dieser Tabelle stehen.</p>' : ''}
    <div class="row noprint"><button type="button" class="btn" data-out="print">Für die Sitzung drucken</button><button type="button" class="btn ghost" data-out="csv">Liste als CSV</button><label><input type="checkbox" id="hide"${hide ? ' checked' : ''}>Namen durch Nummern ersetzen</label><span id="said" role="status"></span></div></section>`
    + (dev.length ? `<section class="card" id="list"><h2>Alle geänderten Diensttage</h2><div class="scroll" tabindex="0">${table('', ['#Nr.', 'Tag', 'Person', 'Unterschied', 'Genehmigt', 'Gearbeitet', 'Einordnung', 'Notiz'], dev.map((i, k) => `<tr><td class="n">${k + 1}</td><td class="w">${showDate(i.date)}</td><td>${esc(who(i.who))}</td><td>${what(i)}${hint(i)}</td><td class="w">${esc(i.was)}</td><td class="w">${esc(i.is)}</td><td><select data-state="${k}" aria-label="Einordnung zu Nummer ${k + 1}">${STATE.map((s, j) => `<option value="${j}"${stateOf(i).s === j ? ' selected' : ''}>${s}</option>`).join('')}</select></td><td><input data-note="${k}" aria-label="Notiz zu Nummer ${k + 1}" value="${esc(stateOf(i).note)}"></td></tr>`))}</div></section>` : '')
    + (r.rests.length ? `<section class="card"><h2>Neue Abstände unter ${hoursText()} Stunden zwischen zwei Diensten</h2><p class="hint">Aus den Dienstzeiten berechnet. Im genehmigten Plan gab es sie nicht, oder sie waren länger. Welche Ruhezeit gilt, hängt auch vom Tarifvertrag ab.</p><div class="scroll" tabindex="0">${table('', ['Person', 'Dienst endet', 'Nächster Dienst', 'Abstand', 'Genehmigt'], r.rests.map(x => `<tr><td>${esc(who(x.who))}</td><td class="w">${showDate(Math.floor(x.end / DAY))}, ${showTime(x.end)}</td><td class="w">${showDate(x.date)}, ${showTime(x.start)}</td><td class="w"><mark>${x.minutes < 0 ? 'Überschneidung' : span(x.minutes)}</mark>${x.shifted ? '<small>mit Zeitumstellung</small>' : ''}</td><td class="w">${x.planned === null ? `keiner unter ${hoursText()} Std.` : x.planned < 0 ? 'Überschneidung' : span(x.planned)}</td></tr>`))}</div></section>` : '')
    + (per.length > 1 ? `<section class="card"><h2>Verteilung auf die Personen</h2><div class="scroll" tabindex="0">${table('who', ['Person', '#Geänderte Tage', '#Dienst statt frei', '#Neue kurze Abstände'], per.map(([n, l, s]) => `<tr><td>${esc(who(n))}</td><td class="n">${l.length}</td><td class="n">${l.filter(i => i.type === 'free').length}</td><td class="n">${s}</td></tr>`))}</div></section>` : '')
    + (incomplete ? `<section class="card" id="open"><h2>Nicht verglichen</h2>${gaps.length ? `<ul>${gaps.map(([n, s]) => `<li>${n ? esc(who(n)) + ': ' : ''}${esc(s)}</li>`).join('')}</ul>` : ''}${r.unsure.length ? `<div class="scroll" tabindex="0">${table('', ['Tag', 'Person', 'Genehmigt', 'Gearbeitet', 'Grund'], r.unsure.map(u => `<tr><td class="w">${showDate(u.date)}</td><td>${esc(who(u.who))}</td><td class="w">${esc(u.was)}</td><td class="w">${esc(u.is)}</td><td>${u.why}</td></tr>`))}</div>` : ''}</section>` : '');
}
function sheet() { // for CSV
  const safe = s => /^[=+@\t]|^-\D/.test(s) ? "'" + s : s, { dev, r, who, gaps } = now, rows = [[`Vergleich ${days(O.from, O.to)}`, '', '', '', '', '', '', '', ''], ['Nr.', 'Tag', 'Person', 'Unterschied', 'Genehmigt', 'Gearbeitet', 'Einordnung', 'Notiz', 'Hinweis']];
  dev.forEach((i, k) => { const m = stateOf(i); rows.push([k + 1, showDate(i.date), who(i.who), i.type === 'times' ? i.parts.map((x, l) => `${KINDNAME[x.part]} ${partsText(i)[l]}`).join(', ') : KINDNAME[kindsOf(i)[0]], i.was, i.is, STATE[m.s], m.note, i.hints.length ? `Gleicher Dienst entfällt bei: ${i.hints.slice(0, 2).map(who).join(', ')}` : '']); });
  for (const x of r.rests) rows.push(['', showDate(x.date), who(x.who), `Neuer Abstand unter ${hoursText()} Stunden`, x.planned === null ? '' : span(x.planned), x.minutes < 0 ? 'Überschneidung' : span(x.minutes), '', '', x.shifted ? 'mit Zeitumstellung' : '']);
  for (const u of r.unsure) rows.push(['', showDate(u.date), who(u.who), 'NICHT VERGLICHEN', u.was, u.is, '', '', u.why]);
  for (const [n, t] of gaps) rows.push(['', '', n ? who(n) : '', 'NICHT VERGLICHEN', '', '', '', '', t]);
  return '\uFEFF' + rows.map(l => l.map(v => { const s = safe(String(v)); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';')).join('\r\n');
}

// ---------- actions ----------
let typing = 0;
for (const k of ['a', 'b']) $('#' + k).oninput = () => { stale(); clearTimeout(typing); typing = setTimeout(() => { text[k] = $('#' + k).value; load(); }, 350); };
$('#when').oninput = e => { const m = e.target.value.match(/^(\d{4})-(\d\d)$/); month = m ? { y: +m[1], m: +m[2] } : null; load(false); $('#month').hidden = false; };
$('#demo').onclick = () => { demo(); load(false); };
$('#clear').onclick = () => { text = { a: '', b: '' }; month = null; legend = {}; hide = false; $('#when').value = ''; load(); };
async function open(k, f) {
  stale();
  const b = new Uint8Array(await f.arrayBuffer()), note = s => { text[k] = ''; load(); $('#n' + k).innerHTML = `<p class="note bad">${s}</p>`; };
  if (b.length > 3e6) return note('Diese Datei ist zu groß.');
  if (b[0] === 0x50 && b[1] === 0x4b) return note('Das ist eine Excel-Datei. Bitte in Excel öffnen, den Plan kopieren und hier einfügen.');
  if (b[0] === 0x25 && b[1] === 0x50) return note('Eine PDF-Datei kann DienstBeleg nicht lesen. Bitte den Plan aus Excel oder als CSV holen.');
  try { text[k] = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { text[k] = new TextDecoder('windows-1252').decode(b); }
  load();
}
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.file) { const f = t.files[0]; if (f) open(d.file, f); t.value = ''; }
  else if (d.f === 'kind') { Object.assign(legend[allCodes()[d.code]], { kind: t.value, hint: false }); drawCodes(); $(`[data-code="${d.code}"]`).focus(); fresh(false); }
  else if (d.pair !== undefined) { pairs[d.pair] = t.value; result(); }
  else if (d.o === 'empty') { O.empty = t.value; result(); }
  else if (d.state !== undefined) { const i = now.dev[d.state]; marks.set(keyOf(i), { ...stateOf(i), s: +t.value }); $('#unclear').textContent = unclearText(now.dev.filter(x => !stateOf(x).s).length, now.dev.length); }
  else if (t.id === 'hide') { hide = t.checked; result(); $('#hide').focus(); }
});
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.note !== undefined) { const i = now.dev[d.note]; marks.set(keyOf(i), { ...stateOf(i), note: t.value }); }
  else if (d.f === 'from' || d.f === 'to') {
    const c = allCodes()[d.code], q = f => $(`[data-code="${d.code}"][data-f=${f}]`).value.trim(), split = ranges(q('from')), hour = s => /^\d{1,2}$/.test(s) && +s <= 24 ? +s * 60 : oneTime(s), a = hour(q('from')), z = hour(q('to'));
    stale(); legend[c].hint = false; legend[c].raw = [q('from'), q('to')]; legend[c].ranges = split.length ? split : Number.isNaN(a) || Number.isNaN(z) ? [] : [[a, z > a ? z : z + DAY]];
    t.closest('.code').classList.toggle('todo', lacks(c)); clearTimeout(typing); typing = setTimeout(() => fresh(false), 250);
  }
  else if (d.o && d.o !== 'empty') {
    const s = t.value.trim().replace(',', '.'), day = d.o === 'from' || d.o === 'to', v = s === '' ? NaN : day ? Date.parse(s + 'T00:00Z') / 864e5 : +s, fine = d.o === 'tol' ? v >= 0 && v <= 120 && Number.isInteger(v) : d.o === 'rest' ? v >= 0 && v <= 24 : !Number.isNaN(v);
    $('#oops').textContent = fine ? '' : d.o === 'tol' ? 'Bitte eine ganze Zahl von 0 bis 120 Minuten.' : d.o === 'rest' ? 'Bitte 0 bis 24 Stunden.' : 'Bitte ein gültiges Datum.';
    if (fine) { O[d.o] = v; result(); } else { now = null; $('#result').innerHTML = ''; }
  }
});
document.addEventListener('click', e => {
  if (e.target.id === 'agree') { for (const c of allCodes()) if (legend[c].kind) legend[c].hint = false; drawCodes(); return fresh(false); }
  const k = e.target.closest('[data-out]')?.dataset.out; if (!k || !now) return;
  if (k === 'print') return print();
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([sheet()], { type: 'text/csv' })); a.download = 'abweichungen.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); $('#said').textContent = 'Gespeichert als abweichungen.csv.';
});
