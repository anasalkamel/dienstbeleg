// DienstBeleg engine: two versions of a duty roster (approved, worked) -> numbered list of deviations.
// Dates are day numbers (days since 1970, UTC). A shift is {from, to, label} in minutes since 1970, it belongs to the day it starts.
// version: {people:[{id, name, days: Map(date -> {text, kind, shifts})}], dates:[date], faults:[{line, f, text}], skipped:[name], codes:[code], list}

const DAY = 1440;
const dateNo = (y, m, d) => { const t = Date.UTC(y, m - 1, d), x = new Date(t); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? t / 864e5 : NaN; };
const dateParts = n => { const x = new Date(n * 864e5); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate(), w: x.getUTCDay() }; };
const two = n => String(n).padStart(2, "0");
const showDate = n => { const p = dateParts(n); return `${["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][p.w]} ${two(p.d)}.${two(p.m)}.${p.y}`; };
const showTime = t => { const m = ((t % DAY) + DAY) % DAY; return `${two(Math.floor(m / 60))}:${two(m % 60)}`; };
const showShift = s => `${showTime(s.from)}–${showTime(s.to)}`;

// null when the text is far too big for a roster
function cells(text) {
  if (text.length > 2e6) return null;
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n", 15), count = c => lines.reduce((m, l) => Math.max(m, l.split(c).length - 1), 0);
  const sep = count("\t") ? "\t" : count(";") >= count(",") ? ";" : ",", rows = [];
  let row = [], cell = "", quoted = false, w = 0;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (quoted && c !== undefined) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (c === sep || c === "\n" || c === undefined) { row.push(cell.replace(/\s+/g, " ").trim()); cell = ""; if (c !== sep) { while (row.length > 1 && !row.at(-1)) row.pop(); w = Math.max(w, row.length); rows.push(row); row = []; if (rows.length > 20000 || w > 200) return null; } }
    else cell += c;
  }
  while (rows.length && !rows.at(-1).some(Boolean)) rows.pop();
  if (rows.length * w > 6e5) return null;
  return rows.map(r => [...r, ...Array(w - r.length).fill("")]);
}

// "01.11.2026", "2026-11-01", "1.11.", "Mo 1", "1." -> {d, m, y} or null
function readDay(s) {
  let m = s.match(/\b(\d{4})-(\d\d?)-(\d\d?)\b/); if (m) return { y: +m[1], m: +m[2], d: +m[3] };
  m = s.match(/(?<!\d)(\d\d?)\.\s*(\d\d?)\.\s*(\d{4}|\d\d)?(?!\d)/); if (m) return { d: +m[1], m: +m[2], y: m[3] ? +m[3] + (+m[3] < 100 ? 2000 : 0) : 0 };
  m = s.match(/^(?:(?:mo|di|mi|do|fr|sa|so)[a-z]*\.?,?\s*)?(\d\d?)\.?(?:\s*(?:mo|di|mi|do|fr|sa|so)[a-z]*\.?)?$/i); return m ? { d: +m[1], m: 0, y: 0 } : null;
}

const RANGE = /(?<![\d:.])([01]?\d|2[0-4])(?:[:.]([0-5]\d))?(?::00)?\s*(?:Uhr\s*)?(?:-|–|—|bis)\s*([01]?\d|2[0-4])(?:[:.]([0-5]\d))?(?::00)?(?![\d:.])/gi;
// "6-14:30", "06:00–10:00 / 16:00–20:00" -> [[from, to]] in minutes, over midnight when the end is not later
const ranges = s => [...s.matchAll(RANGE)].map(m => { const a = 60 * m[1] + +(m[2] ?? 0), b = 60 * m[3] + +(m[4] ?? 0); return [a, b > a ? b : b + DAY]; });
const oneTime = s => { const m = String(s).match(/(?<![\d:.])([01]?\d|2[0-4])[:.]([0-5]\d)(?::[0-5]\d)?(?![\d.])/); return m ? 60 * m[1] + +m[2] : NaN; };

const KINDS = ["work", "free", "away"]; // away: holiday, sickness, anything else. The reason is nobody's business here.
function guessKind(code) {
  if (/^(x|-+|–|\/|\.|\*|o|0|frei|fr|wf|df|af)$/i.test(code)) return "free";
  if (/^(u|ur|url|urlaub|eu|tu|k|kr|krank|au|ku|kk)$/i.test(code)) return "away";
  return "";
}

const exact = s => { const m = s.match(/^([^,]+),\s*([^,]+)$/); return (m ? `${m[2]} ${m[1]}` : s).toLowerCase().normalize("NFKC").replace(/\s+/g, " ").trim(); }; // "Roth, Eva" is "Eva Roth"
const loose = s => exact(s).split(" ").sort().join(" "); // "Roth Eva" may be "Eva Roth"
const ID = /^(personal|mitarbeiter|ma|pers|p)\.?[- ]?(nr|nummer|no|id)\b\.?|^(id|pnr)$/;

// legend: {code: {kind, ranges, hint}}, hint: only a suggestion, not confirmed by the user, counts as unknown; month: {y, m} for tables that only show day numbers
function readVersion(rows, legend, month) {
  const faults = [], none = f => ({ people: [], dates: [], faults: [{ line: 0, f, text: "" }], skipped: [], codes: [], list: false });
  if (!rows) return none("size");
  // a list: one line per duty with name, date, start, end
  for (let k = 0; k < Math.min(12, rows.length); k++) {
    const h = rows[k].map(s => s.toLowerCase()), at = re => h.findIndex(s => re.test(s)), c = { id: at(ID), name: h.findIndex(s => /^(name|nachname|mitarbeiter|beschäftigte|person)/.test(s) && !ID.test(s)), first: at(/^vorname/), date: at(/^(datum|tag|date)\b/), from: at(/^(beginn|von|kommen|start|dienstbeginn)/), to: at(/^(ende|bis|gehen|dienstende)/) };
    if (c.name >= 0 && c.date >= 0 && c.from >= 0 && c.to >= 0) return readList(rows, k, c, month);
  }
  // the days: following numbers in one line, other columns (weekly sums) may stand between them
  const chain = r => { let best = []; const l = r.map((v, i) => ({ i, d: readDay(v) })).filter(c => c.d && c.d.d >= 1 && c.d.d <= 31); for (let a = 0; a < l.length && best.length < l.length - a; a++) { const run = [l[a]]; for (const c of l.slice(a + 1)) { const p = run.at(-1).d.d; if (c.d.d === p + 1 || (c.d.d === 1 && p >= 28)) run.push(c); } if (run.length > best.length) best = run; } return best; };
  let head = -1, cols = [];
  for (let k = 0; k < Math.min(15, rows.length); k++) { const run = chain(rows[k]); if (run.length > cols.length) { cols = run; head = k; } }
  if (cols.length < 5) return none("head");
  if (rows[head].filter(readDay).length !== cols.length) return none("cols"); // a day before, between or after the run would be lost
  { // duties below a heading that is empty or not a readable day would be lost too
    const own = new Set(cols.map(c => c.i)), below = rows.slice(head + 1), seen = new Set(below.flatMap(r => cols.map(c => r[c.i])).filter(s => /[a-zäöüß]/i.test(s) && !/^(mo|di|mi|do|fr|sa|so)[a-z]*\.?$/i.test(s)));
    if (rows[head].some((h, i) => i > cols[0].i && !own.has(i) && (!h || /\d/.test(h)) && below.some(r => ranges(r[i]).length || seen.has(r[i])))) return none("cols");
  }
  // dates of the columns: a full date anywhere fixes all of them, otherwise the month given by the user
  const full = cols.findIndex(c => c.d.m && c.d.y), some = cols.findIndex(c => c.d.m), wrap = cols.findIndex((c, k) => k && c.d.d === 1), at = full >= 0 ? full : some >= 0 ? some : wrap > 0 && wrap < cols.length ? wrap : 0;
  const base = cols[at].d, y = base.y || month?.y, m = base.m || month?.m; if (!y || !m) return none("month");
  const zero = dateNo(y, m, base.d); if (Number.isNaN(zero)) return none("month");
  const dates = cols.map((c, k) => zero + k - at); if (cols.some((c, k) => { const p = dateParts(dates[k]); return p.d !== c.d.d || (c.d.m && c.d.m !== p.m) || (c.d.y && c.d.y !== p.y); })) return none("month");
  for (const r of rows.slice(head + 1)) { const again = chain(r); if (again.length >= 5 && again.length >= r.filter(Boolean).length * 0.6 && (r.slice(0, cols[0].i).some(v => /^(name|nachname|mitarbeiter|beschäftigte)/i.test(v)) || !/[a-zäöüß]{3}/i.test(r.slice(0, cols[0].i).join("")))) { if (again.map(c => c.d.d).join() !== cols.map(c => c.d.d).join()) return none("blocks"); r.fill(""); } }
  const before = cols[0].i, title = rows[head].slice(0, before).map(s => s.toLowerCase()), body = rows.slice(head + 1), filled = i => new Set(body.map(r => r[i]).filter(s => /[a-zäöüß]{2}/i.test(s))).size;
  const id = title.findIndex(s => ID.test(s)); let name = title.findIndex(s => /^(name|nachname|mitarbeiter|beschäftigte)/.test(s) && !ID.test(s)); const first = title.findIndex(s => /^vorname/.test(s));
  if (name < 0) for (let i = 0; i < before; i++) if (name < 0 || filled(i) > filled(name)) name = i;
  if (name < 0) return none("name");
  const people = [], skipped = [], codes = new Set(), used = new Map();
  body.forEach((r, k) => {
    const line = head + k + 2, entries = cols.map(c => r[c.i]);
    if (!r.some(Boolean) || entries.filter(Boolean).length && entries.every(s => !s || /^(mo|di|mi|do|fr|sa|so)[a-z]*\.?$/i.test(s)) && !r[name]) return; // empty line or weekdays
    let who = [first >= 0 ? r[first] : "", r[name]].filter(Boolean).join(" ");
    if (!who) { if (entries.some(Boolean)) faults.push({ line, f: "noname", text: entries.filter(Boolean).slice(0, 4).join(" ") }); return; }
    if (/^(summe|gesamt|anzahl|besetzung|soll|ist|früh|frueh|spät|spaet|nacht|tag|legende|stand|station|team|bereich|examiniert)\b/i.test(who) || !/[a-zäöüß]/i.test(who)) { skipped.push(who); return; }
    const no = id >= 0 ? r[id] : "", n = (used.get(exact(who)) ?? 0) + 1; used.set(exact(who), n); if (n > 1) { if (!no) faults.push({ line, f: "twice", text: who }); who += ` (${n})`; }
    const days = new Map();
    entries.forEach((text, j) => { days.set(dates[j], entry(text, dates[j], legend, codes)); });
    people.push({ id: no, name: who, days });
  });
  return { people, dates, faults, skipped, codes: [...codes], list: false };
}
function entry(text, date, legend, codes) {
  if (!text) return { text, kind: "free", shifts: [] };
  const own = ranges(text), make = l => l.map(([a, b]) => ({ from: date * DAY + a, to: date * DAY + b }));
  if (own.length) return { text, kind: "work", shifts: make(own) };
  codes.add(text); const l = legend[text];
  if (!l || l.hint || !l.kind || (l.kind === "work" && !l.ranges?.length)) return { text, kind: "?", shifts: [] };
  return { text, kind: l.kind, shifts: l.kind === "work" ? make(l.ranges) : [] };
}
function readList(rows, head, c, month) {
  const people = new Map(), faults = [], dates = new Set();
  rows.slice(head + 1).forEach((r, k) => {
    const line = head + k + 2; if (!r.some(Boolean)) return;
    const no = c.id >= 0 ? r[c.id] : "", who = [c.first >= 0 ? r[c.first] : "", r[c.name]].filter(Boolean).join(" ") || people.get("#" + no)?.name || "", d = readDay(r[c.date]), y = d?.y || month?.y, m = d?.m || month?.m, date = d && y && m ? dateNo(y, m, d.d) : NaN;
    if (!who) return faults.push({ line, f: "noname", text: r.filter(Boolean).slice(0, 4).join(" ") });
    if (Number.isNaN(date)) return faults.push({ line, f: d && !(y && m) ? "month" : "date", text: `${who} ${r[c.date]}` });
    const a = oneTime(r[c.from]), b = oneTime(r[c.to]), key = no ? "#" + no : exact(who); if (!people.has(key)) people.set(key, { id: no, name: who, days: new Map() });
    if (Number.isNaN(a) || Number.isNaN(b)) { faults.push({ line, f: "time", text: `${who} ${r[c.date]}` }); dates.add(date); people.get(key).days.set(date, { text: "", kind: "?", shifts: [] }); return; }
    const days = people.get(key).days, s = { from: date * DAY + a, to: date * DAY + (b > a ? b : b + DAY) }; dates.add(date);
    if (days.get(date)?.kind === "?") return; // one broken line spoils the day
    const e = days.get(date) ?? { text: "", kind: "work", shifts: [] }; if (!e.shifts.some(x => x.from === s.from && x.to === s.to)) e.shifts.push(s); e.shifts.sort((x, y) => x.from - y.from); days.set(date, e);
  });
  const l = [...dates].sort((a, b) => a - b), all = [], twice = new Map(); if (l.at(-1) - l[0] > 400) return { people: [], dates: [], faults: [{ line: 0, f: "long", text: "" }], skipped: [], codes: [], list: true };
  for (const p of people.values()) { const n = (twice.get(exact(p.name)) ?? 0) + 1; twice.set(exact(p.name), n); if (n > 1) p.name += ` (${n})`; }
  for (let d = l[0]; d <= l.at(-1); d++) all.push(d);
  return { people: [...people.values()], dates: all, faults, skipped: [], codes: [], list: true };
}

// Clock changes in Germany, Austria, Switzerland: 60 while summer time is on, for a time on the wall clock
const lastSunday = (y, m) => { const n = dateNo(y, m, 31); return n - dateParts(n).w; };
const summer = t => { const y = dateParts(Math.floor(t / DAY)).y; return t >= lastSunday(y, 3) * DAY + 120 && t < lastSunday(y, 10) * DAY + 180 ? 60 : 0; };
const elapsed = (a, b) => b - a - (summer(b) - summer(a));

const joined = l => { const out = []; for (const s of [...l].sort((a, b) => a.from - b.from)) { const p = out.at(-1); if (p && s.from <= p.to) p.to = Math.max(p.to, s.to); else out.push({ ...s }); } return out; };
const minus = (a, b) => { let l = a; for (const y of b) l = l.flatMap(x => y.to <= x.from || y.from >= x.to ? [x] : [{ from: x.from, to: y.from }, { from: y.to, to: x.to }].filter(p => p.to > p.from)); return l; };
const total = l => l.reduce((s, x) => s + x.to - x.from, 0);
const TYPES = ["free", "moved", "gone", "times"], PARTS = ["before", "after", "extra", "late", "early", "hole"];
const says = e => !e ? "kein Eintrag" : e.shifts.length ? (e.text && !ranges(e.text).length ? e.text + " " : "") + e.shifts.map(showShift).join(" / ") : e.kind === "away" ? "abwesend" : e.kind === "?" ? "unklar" : "frei";

// Who is who: personnel number, then the same name, then the same words in another order if there is only one such person.
function match(A, B, pairs = {}) {
  const found = new Map(), taken = new Set(), turned = [], take = (p, q) => { found.set(p, q); taken.add(q); }, left = v => v.people.filter(p => !found.has(p) && !taken.has(p));
  for (const p of A.people) { const q = pairs[p.name] && B.people.find(x => x.name === pairs[p.name] && !taken.has(x)); if (q) take(p, q); }
  const ids = A.people.some(p => p.id) && B.people.some(p => p.id);
  for (const key of [p => p.id && "#" + p.id, p => exact(p.name), p => loose(p.name)]) {
    const l = left(B), a = left(A), by = (list, k) => list.filter(x => key(x) === k);
    for (const p of a) { const k = key(p); if (!k || by(a, k).length > 1) continue; const q = by(l, k); if (q.length !== 1 || taken.has(q[0]) || (ids && p.id && q[0].id && p.id !== q[0].id)) continue; take(p, q[0]); if (exact(p.name) !== exact(q[0].name)) turned.push([p.name, q[0].name]); }
  }
  return { both: [...found], onlyA: left(A).map(p => p.name), onlyB: left(B).map(p => p.name), turned };
}

// opt: {from, to, tol (minutes), rest (hours), pairs, empty: "open" | "gone" (days without a line in a list)}
// One item per person and day. unsure: days that cannot be compared.
function compare(A, B, opt) {
  const { both, onlyA, onlyB, turned } = match(A, B, opt.pairs), items = [], rests = [], unsure = [], tol = opt.tol ?? 0;
  let planned = 0, away = 0;
  for (const [p, q] of both) {
    const vague = new Set();
    for (let date = opt.from; date <= opt.to; date++) {
      const a = p.days.get(date), b = q.days.get(date), plan = joined(a?.shifts ?? []), work = joined(b?.shifts ?? []); if (plan.length) planned++;
      const why = a?.kind === "?" ? "im genehmigten Plan unklar" : b?.kind === "?" ? "im gearbeiteten Plan unklar" : !b && B.list && plan.length && opt.empty !== "gone" ? "kein Eintrag in der Zeiterfassung" : !a && A.list && work.length ? "kein Eintrag im genehmigten Plan" : "";
      if (why) { vague.add(date); unsure.push({ who: p.name, date, was: says(a), is: says(b), why }); continue; }
      const put = (type, parts = []) => items.push({ who: p.name, other: q.name, date, type, parts, plan, work, was: says(a), is: says(b), instead: a?.kind === "away", hints: [] });
      if (!plan.length && !work.length) continue;
      if (!plan.length) { put("free"); continue; }
      if (!work.length) { if (b?.kind === "away") away++; else put("gone"); continue; }
      const more = minus(work, plan), less = minus(plan, work);
      if ((total(plan) - total(less)) * 2 < Math.min(total(plan), total(work))) { put("moved"); continue; }
      const parts = [...more.map(x => ({ ...x, part: plan.some(y => y.from === x.to) && !plan.some(y => y.to === x.from) ? "before" : plan.some(y => y.to === x.from) ? "after" : "extra" })), ...less.map(x => ({ ...x, part: work.some(y => y.from === x.to) && plan.some(y => y.from === x.from) ? "late" : work.some(y => y.to === x.from) && plan.some(y => y.to === x.to) ? "early" : "hole" }))].filter(x => x.to - x.from > tol).sort((x, y) => x.from - y.from);
      if (parts.length) put("times", parts);
    }
    // time between two duties. Two parts of one day are a split duty, unless the second runs past midnight.
    const gaps = v => { const l = [...v.days.values()].flatMap(e => joined(e.shifts)).sort((x, y) => x.from - y.from), out = []; let prev = null; for (const s of l) { if (prev) { const a = Math.floor(prev.from / DAY), b = Math.floor(s.from / DAY), m = elapsed(prev.to, s.from); if ((a !== b || s.to > (b + 1) * DAY) && m < opt.rest * 60) out.push({ first: a, date: b, end: prev.to, start: s.from, minutes: m, shifted: m !== s.from - prev.to }); } if (!prev || s.to >= prev.to) prev = s; } return out; };
    const old = gaps(p);
    for (const g of gaps(q)) {
      if (g.date < opt.from || g.date > opt.to) continue; let clear = true; for (let d = g.first; d <= g.date; d++) if (vague.has(d)) clear = false; if (!clear) continue;
      const near = old.filter(o => Math.abs(o.start - g.start) <= 720).sort((x, y) => Math.abs(x.start - g.start) - Math.abs(y.start - g.start))[0];
      if (!near || near.minutes > g.minutes) rests.push({ who: p.name, date: g.date, end: g.end, start: g.start, minutes: g.minutes, shifted: g.shifted, planned: near ? near.minutes : null });
    }
  }
  // the same duty was dropped by somebody else on that day. Only a hint.
  const lost = new Map(), slack = Math.max(tol, 15), same = (x, y) => Math.abs(x.from - y.from) <= slack && Math.abs(x.to - y.to) <= slack;
  for (const [p, q] of both) for (const [date, e] of p.days) { const b = q.days.get(date), l = b || !B.list ? minus(joined(e.shifts), joined(b?.shifts ?? [])).length ? joined(e.shifts).filter(s => !joined(b?.shifts ?? []).some(w => same(w, s))) : [] : []; if (l.length) lost.set(date, [...lost.get(date) ?? [], ...l.map(s => ({ who: p.name, s }))]); }
  for (const g of items) if (g.type === "free" || g.type === "moved") g.hints = [...new Set((lost.get(g.date) ?? []).filter(x => x.who !== g.who && g.work.some(w => same(w, x.s))).map(x => x.who))];
  const by = (x, y) => x.date - y.date || x.who.localeCompare(y.who, "de"); items.sort(by); rests.sort(by); unsure.sort(by);
  return { items, rests, unsure, onlyA, onlyB, turned, both: both.length, planned, away };
}

if (typeof module !== "undefined") module.exports = { DAY, dateNo, dateParts, showDate, showTime, showShift, cells, readDay, ranges, guessKind, exact, loose, readVersion, compare, elapsed, says, TYPES, KINDS };
