// node test/unit.cjs : reading and comparing, plus made-up months with known changes.
const C = require("../core.js"), { DAY, dateNo, cells, readDay, ranges, readVersion, compare, showShift } = C;
let ok = 0, bad = 0; const t = (n, a, e) => { JSON.stringify(a) === JSON.stringify(e) ? ok++ : (bad++, console.log("FAIL", n, JSON.stringify(a), "expected", JSON.stringify(e))); };
const L = { F: { kind: "work", ranges: [[360, 840]] }, S: { kind: "work", ranges: [[810, 1290]] }, N: { kind: "work", ranges: [[1260, 1830]] }, X: { kind: "free" }, U: { kind: "away" }, K: { kind: "away" } }, M = { y: 2026, m: 11 };
const V = (s, l = L, m = M) => readVersion(cells(s), l, m), cmp = (a, b, o = {}) => { const A = V(a), B = V(b); return compare(A, B, { from: A.dates[0], to: A.dates.at(-1), tol: 5, rest: 11, ...o }); };
const H = "Name;1;2;3;4;5;6;7", brief = r => r.items.map(i => [i.who, i.date - dateNo(2026, 11, 0 + 1) + 1, i.type, i.parts.map(x => x.part + " " + (x.to - x.from)).join(", ")]);
t("days", ["1", "Mo 2", "03.11.", "3.11.26", "2026-11-04", "Mo", "12 Std", "5."].map(readDay), [{ d: 1, m: 0, y: 0 }, { d: 2, m: 0, y: 0 }, { d: 3, m: 11, y: 0 }, { d: 3, m: 11, y: 2026 }, { y: 2026, m: 11, d: 4 }, null, null, { d: 5, m: 0, y: 0 }]);
t("ranges", ["6-14", "06:00–14:30", "21.00 bis 6.15", "6-10 / 16-20", "F1", "F"].map(ranges), [[[360, 840]], [[360, 870]], [[1260, 1815]], [[360, 600], [960, 1200]], [], []]);
{ const v = V("Dienstplan Station 3;;;;;;;;\n;;So;Mo;Di;Mi;Do;Fr;Sa\nNr;Name;1;2;3;4;5;6;7;Std\n1;Eva Roth;F;F;;S;N;N;;40\n;Früh;5;5;5;5;5;5;5;\n2;Kaya, Can;X;F;Q;;;;;8"); t("grid with title, weekdays and sums", [v.people.map(p => p.name), v.dates.length, v.skipped, v.codes, C.showDate(v.dates[0]), v.people[1].days.get(v.dates[2]).kind], [["Eva Roth", "Kaya, Can"], 7, ["Früh"], ["F", "S", "N", "X", "Q"], "So 01.11.2026", "?"]); }
{ const v = V("Name;30.10.;31.10.;1.11.;2.11.;3.11.\nA B;F;F;F;F;F"); t("across months", C.showDate(v.dates[0]) + C.showDate(v.dates[4]), "Fr 30.10.2026Di 03.11.2026"); }
{ const v = V("Name;29;30;31;1;2;3\nA B;F;F;F;F;F;F"); t("numbers across months: first of the month belongs to the given month", C.showDate(v.dates[0]), "Do 29.10.2026"); }
t("no dates, no month", V("Name;1;2;3;4;5\nA B;F;F;F;F;F", L, null).faults[0].f, "month"); t("31 days in November", V("Name;" + [...Array(31).keys()].map(i => i + 1).join(";") + "\nA B" + ";F".repeat(31)).faults[0].f, "month"); t("no table", V("hallo").faults[0].f, "head");
t("same name twice is reported", [V(H + "\nA B;F;;;;;;\nA B;S;;;;;;").people.map(p => p.name), V(H + "\nA B;F;;;;;;\nA B;S;;;;;;").faults[0].f], [["A B", "A B (2)"], "twice"]);
t("the four kinds of the court case, and absence", brief(cmp(H + "\nA B;F;X;F;S;F;F;F", H + "\nA B;F;F;S;X;5:30-14:45;K;F")), [["A B", 2, "free", ""], ["A B", 3, "moved", ""], ["A B", 4, "gone", ""], ["A B", 5, "times", "before 30, after 45"]]);
t("order of rows and names does not matter", brief(cmp(H + "\nEva Roth;F;F;F;;;;\nCan Kaya;S;;;;;;", H + "\nKaya, Can;S;;;;;;\nRoth, Eva;F;F;F;;;;")), []);
t("tolerance", brief(cmp(H + "\nA B;F;F;;;;;", H + "\nA B;05:55-14:05;05:54-14:00;;;;;")), [["A B", 2, "times", "before 6"]]);
t("shorter", brief(cmp(H + "\nA B;F;;;;;;", H + "\nA B;7:00-12:00;;;;;;")), [["A B", 1, "times", "late 60, early 120"]]);
t("second duty on the same day", brief(cmp(H + "\nA B;6-10;;;;;;", H + "\nA B;6-10/16-20;;;;;;")), [["A B", 1, "times", "extra 240"]]);
{ const r = cmp(H + "\nA B;S;X;X;X;X;X;X\nC D;X;F;X;X;X;X;X\nE F;X;S;X;X;X;X;X", H + "\nA B;S;F;X;X;X;X;X\nC D;X;K;X;X;X;X;X\nE F;X;S;X;X;X;X;X"); t("replacement for a sick colleague, short rest is new", [r.items.filter(i => i.type === "free").map(i => i.hints), r.rests.map(x => [x.who, x.minutes, x.planned])], [[["C D"]], [["A B", 510, null]]]); }
t("short rest that was planned is not new", cmp(H + "\nA B;S;F;;;;;", H + "\nA B;S;F;;;;;").rests, []); t("a planned short rest that got shorter", cmp(H + "\nA B;S;F;;;;;", H + "\nA B;13:30-22:30;F;;;;;").rests.map(x => [x.minutes, x.planned]), [[450, 510]]);
t("split duty is no rest", cmp(H + "\nA B;X;;;;;;", H + "\nA B;6-10/12-16;;;;;;").rests, []); t("night then early", cmp(H + "\nA B;N;X;;;;;", H + "\nA B;N;13-20;;;;;").rests.map(x => x.minutes), [390]);
{ const A = V(H + "\nEva Roth;F;F;X;N;;;\nCan Kaya;S;;;;;;"), B = V("Name;Vorname;Datum;Beginn;Ende\nRoth;Eva;01.11.2026;06:01;14:03\nRoth;Eva;03.11.2026;06:00;14:00\nRoth;Eva;04.11.2026;20:58;06:32\nKaya;Can;01.11.2026;13:30;\nKaya;Can;05.11.2026;13:30;21:30"); const r = compare(A, B, { from: A.dates[0], to: A.dates[3], tol: 5, rest: 11 });
  t("list from the time clock", [B.list, r.items.map(i => [i.who, i.type]), B.faults.map(f => [f.line, f.f])], [true, [["Eva Roth", "free"]], [[5, "time"]]]); t("a broken line and a missing line are open, not dropped", r.unsure.map(u => [u.who, C.dateParts(u.date).d, u.why]), [["Can Kaya", 1, "im gearbeiteten Plan unklar"], ["Eva Roth", 2, "kein Eintrag in der Zeiterfassung"]]); }
t("unknown code is never compared", (r => [r.items.length, r.unsure.length])(cmp(H + "\nA B;Q;;;;;;", H + "\nA B;F;;;;;;")), [0, 1]);
t("pairs by hand", (() => { const a = H + "\nEva Roth;F;;;;;;", b = H + "\nEva Lenz;S;;;;;;"; return [cmp(a, b).onlyA, cmp(a, b, { pairs: { "Eva Roth": "Eva Lenz" } }).items.map(i => i.type)]; })(), [["Eva Roth"], ["moved"]]);
// made-up months: every change is written down while it is made, rows are shuffled
let seed = 3; const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 65536) % n); let wrong = 0, total = 0, rest = 0;
for (let run = 0; run < 200; run++) {
  const n = 12 + rnd(20), a = [...Array(n)].map(() => [...Array(30)].map(() => "FFSSNXXX"[rnd(8)])), b = a.map(r => [...r]), want = [];
  for (let k = 0; k < 25; k++) { const i = rnd(n), d = rnd(30), c = "FSNXK"[rnd(5)]; b[i][d] = c; }
  a.forEach((r, i) => r.forEach((x, d) => { const y = b[i][d]; if (x === y || (x === "X" && y === "K")) return; if (y === "K") return; want.push(`P${i}Z ${d + 1} ${x === "X" ? "free" : y === "X" ? "gone" : "moved"}`); }));
  const head = "Name;" + [...Array(30).keys()].map(i => i + 1).join(";"), rows = g => g.map((r, i) => `P${i}Z;${r.join(";")}`), mix = rows(b).map(r => [rnd(1e6), r]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
  const r = cmp([head, ...rows(a)].join("\n"), [head, ...mix].join("\n")), got = r.items.map(i => `${i.who} ${i.date - dateNo(2026, 11, 1) + 1} ${i.type}`);
  if (got.sort().join() !== want.sort().join()) { wrong++; if (wrong < 3) console.log(got.filter(x => !want.includes(x)), want.filter(x => !got.includes(x))); } total += want.length;
  // rests by a second way: only the letters
  const gap = { SF: 510, NF: -390 + 0, NS: 420, NN: 870, FN: 1860, FF: 1, SS: 1, FS: 1, SN: 1 }, short = g => g.map(r => r.map((x, d) => d && (r[d - 1] + x === "SF" ? 1 : r[d - 1] + x === "NS" ? 2 : r[d - 1] + x === "NF" ? 3 : 0)));
  const sa = short(a), sb = short(b); let e = 0; sb.forEach((r, i) => r.forEach((v, d) => { const len = [1e9, 510, 420, -30]; if (v && len[v] < len[sa[i][d] || 0]) e++; })); rest += e; if (r.rests.length !== e) { wrong++; if (wrong < 4) console.log("rests", r.rests.length, e); }
}
t("200 made-up months: all changes and new short rests, nothing else", wrong, 0); console.log(total, "changes,", rest, "new short rests");
// findings of review 323
t("weekly sums between the days", brief(cmp("Name;1;2;3;4;5;6;7;Std.;8;9;10\nEva;;;;;;;;0;;;", "Name;1;2;3;4;5;6;7;Std.;8;9;10\nEva;;;;;;;;0;;;6-14")), [["Eva", 10, "free", ""]]);
t("days missing in the header, second block below", [V("Name;1;2;3;4;5;8;9;10\nEva;F;;;;;;;").faults[0].f, V("Name;1;2;3;4;5\nEva;F;;;;\nName;6;7;8;9;10\nEva;F;;;;").faults[0]?.f, V("Name;1;2;3;4;5\nEva;F;;;;\n;1;2;3;4;5\nCan;F;;;;").people.length], ["cols", "blocks", 2]);
{ const h = "Personalnummer;Name;Datum;Beginn;Ende\n", a = h + "101;Thomas Martin;01.11.2026;06:00;14:00\n102;Martin Thomas;01.11.2026;14:00;22:00", b = h + "101;Thomas Martin;01.11.2026;14:00;22:00\n102;Martin Thomas;01.11.2026;06:00;14:00"; t("turned names are two people", [cmp(a, b).items.length, cmp(a.replace(/^\d+;|Personalnummer;/gm, ""), b.replace(/^\d+;|Personalnummer;/gm, "")).items.length], [2, 2]);
  t("no name is taken from the line above", V(h + "101;Eva Roth;01.11.2026;06:00;14:00\n102;;02.11.2026;14:00;22:00\n101;;03.11.2026;06:00;14:00").faults.map(f => [f.line, f.f]), [[3, "noname"]]); }
t("turned name with one candidate is matched and told", (r => [r.both, r.turned])(cmp(H + "\nRoth Eva;F;;;;;;", H + "\nEva Roth;F;;;;;;")), [1, [["Roth Eva", "Eva Roth"]]]);
t("touching parts are one duty", [brief(cmp(H + "\nA;6-14;;;;;;", H + "\nA;6-10/10-14;;;;;;")), brief(cmp(H + "\nA;6-10/16-20;;;;;;", H + "\nA;6-20;;;;;;"))], [[], [["A", 1, "times", "after 360"]]]);
{ const a = H + "\nA;14-22;0:05-8:05;;;;;", b = H + "\nA;14-22/23:55-7:55;;;;;;"; t("duty moved over midnight", [cmp(a, b).rests.map(r => [r.minutes, r.planned]), cmp(b, a).rests], [[[115, 125]], []]); }
{ const M3 = { y: 2026, m: 3 }, a = V("Name;27;28;29;30;31\nA;;14-20;8-16;;", L, M3), b = V("Name;27;28;29;30;31\nA;;14-21;8-16;;", L, M3); t("the night of the clock change is an hour shorter", compare(a, b, { from: a.dates[0], to: a.dates[4], tol: 5, rest: 11 }).rests.map(r => [r.minutes, r.shifted, r.planned]), [[600, true, null]]); t("autumn", C.elapsed(dateNo(2026, 10, 24) * DAY + 1320, dateNo(2026, 10, 25) * DAY + 480), 660); }
{ // review 326: a day outside the longest run must stop the comparison
  const row = (h, at) => h.split(";").map((c, i) => !i ? "Eva" : c === "Std." ? "40" : c === at ? "06:00-17:00" : "06:00-14:00").join(";"), f = (h, at) => V(h + "\n" + row(h, at)).faults[0]?.f;
  t("days before, after or beside the run", ["Name;1;2;3;Std.;5;6;7;8;9;10", "Name;1;2;3;4;5;7", "Name;1;2;3;4;5;Std.;7", "Name;3;5;6;7;8;9", "Name;1;2;3;4;5;;", "Name;1;2;3;4;5;6x"].map((h, i) => i === 4 ? V(h + "\nEva;;;;;;6-14").faults[0]?.f : f(h, "7")), Array(6).fill("cols"));
  t("an unnamed column with a known code", V("Name;1;2;3;4;5;;\nEva;F;F;;;;F").faults[0]?.f, "cols");
  const h = "Name;1;2;3;Std.;4;5;6;7;;KW 45", A = V(h + "\n" + row(h).replace(/;[^;]*;[^;]*$/, ";38,5;40")), B = V(h + "\n" + row(h, "2").replace(/;[^;]*;[^;]*$/, ";38,5;40")), r = compare(A, B, { from: A.dates[0], to: A.dates.at(-1), tol: 5, rest: 11 });
  t("sums between and behind the days are fine", [A.faults, A.dates.length, r.items.map(i => [C.dateParts(i.date).d, i.type])], [[], 7, [[2, "times"]]]);
  const g = l => { const X = V("Name;1;2;3;4;5\nEva;X;K;;;", l); return [...X.people[0].days.values()].slice(0, 2).map(e => e.kind); };
  t("a suggestion counts as unknown", [g({ X: { kind: "free", hint: true }, K: { kind: "away", hint: true } }), g({ X: { kind: "free" }, K: { kind: "away", hint: false } })], [["?", "?"], ["free", "away"]]);
}
t("dates that contradict each other", V("Name;01.11.2026;02.11.2026;03.12.2026;04.12.2026;05.12.2026\nEva;;;6-14;;").faults[0].f, "month");
t("the reason of an absence is not named", (r => [r.items.map(i => [i.was, i.instead]), r.away])(cmp(H + "\nA;K;F;;;;;", H + "\nA;F;U;;;;;")), [[["abwesend", true]], 1]);
{ const t0 = Date.now(); const v = V("Name;Datum;Beginn;Ende\n" + "Eva;01.11.26;06:00;14:00\n".repeat(115000)), v2 = V("a\t".repeat(20000) + "\n" + "b\n".repeat(20000)); t("far too big", [v.faults[0].f, v2.faults[0].f, Date.now() - t0 < 2000], ["size", "size", true]); }
console.log(ok, "ok", bad, "failed"); process.exit(bad ? 1 : 0);
