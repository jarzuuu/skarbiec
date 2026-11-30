// Silnik harmonogramu kredytu. Czysta logika bez DOM i sieci; działa lokalnie w przeglądarce i w Node.
// Dane wejściowe to fakty (parametry, składniki oprocentowania, zdarzenia), a harmonogram liczy się za każdym razem od nowa.
(() => {
'use strict';
const D = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const S = n => new Date(n * 864e5).toISOString().slice(0, 10);
const ymd = n => { const t = new Date(n * 864e5); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };
const leap = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const r2 = x => Math.round((x + Number.EPSILON) * 100) / 100;
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const payDate = (first, payDay, i) => { const [y, m] = ymd(first), t = m - 1 + i, yy = y + Math.floor(t / 12), mm = (t % 12) + 1; return Date.UTC(yy, mm - 1, Math.min(payDay, lastDay(yy, mm))) / 864e5; };
const ann = (b, r, n) => (n <= 0 ? b : r === 0 ? b / n : b * r / (1 - Math.pow(1 + r, -n)));
const nper = (b, r, p) => (r === 0 ? b / p : p <= b * r ? 1200 : -Math.log(1 - b * r / p) / Math.log(1 + r));

// ułamek roku między dniami [a, b) według podstawy z umowy
function frac(basis, a, b) {
  if (basis === 'act365') return (b - a) / 365;
  if (basis === 'act360') return (b - a) / 360;
  if (basis === 'thirty360') { const [y1, m1, d1] = ymd(a), [y2, m2, d2] = ymd(b); return ((y2 - y1) * 360 + (m2 - m1) * 30 + (Math.min(d2, 30) - Math.min(d1, 30))) / 360; }
  let t = 0, d = a;
  while (d < b) { const y = ymd(d)[0], e = Math.min(b, Date.UTC(y + 1, 0, 1) / 864e5); t += (e - d) / (leap(y) ? 366 : 365); d = e; }
  return t;
}
function prepare(points) {
  const pts = (points || []).map(p => ({ ...p, f: D(p.from) })).sort((a, b) => a.f - b.f), series = {};
  for (const p of pts) (series[p.series] ||= []).push(p);
  return { series, changes: [...new Set(pts.map(p => p.f))] };
}
function seriesAt(P, d) {
  const out = {}; let total = 0;
  for (const [name, list] of Object.entries(P.series)) { let v = 0; for (const p of list) { if (p.f <= d) v = Number(p.value); else break; } out[name] = v; total += v; }
  return { out, total: Math.max(0, total) };
}
function accrue(P, basis, bal, a, b, cost) {
  let interest = 0, d = a;
  for (const e of [...P.changes.filter(c => c > a && c < b).sort((x, y) => x - y), b]) {
    const { out, total } = seriesAt(P, d), f = frac(basis, d, e);
    interest += bal * total / 100 * f;
    for (const [k, v] of Object.entries(out)) cost[k] = (cost[k] || 0) + bal * v / 100 * f;
    d = e;
  }
  return interest;
}

// cfg: {principal,startOn,firstPaymentOn,payDay,termMonths,installmentType,dayBasis,points[],costs[],events[]}
function schedule(cfg, opts = {}) {
  const P = prepare(cfg.points), today = D(opts.today || S(Math.floor(Date.now() / 864e5)));
  const basis = cfg.dayBasis || 'act365_366', dec = cfg.installmentType === 'decreasing';
  const start = D(cfg.startOn), first = D(cfg.firstPaymentOn), payDay = cfg.payDay || ymd(first)[2];
  const ev = cfg.events || [];
  const overs = ev.filter(e => e.kind === 'overpayment').map(e => ({ d: D(e.date), amt: +e.amount, effect: e.effect || 'shorten' })).sort((a, b) => a.d - b.d);
  const susp = ev.filter(e => e.kind === 'suspension').map(e => ({ a: D(e.date), b: D(e.dateTo), type: e.effect, extend: e.extend === true }));
  const ovr = {}; for (const e of ev) if (e.kind === 'override') ovr[e.date.slice(0, 7)] = e;
  const costs = (cfg.costs || []).map(c => ({ ...c, a: D(c.from), b: c.to ? D(c.to) : Infinity }));
  let bal = +cfg.principal, m = +cfg.termMonths, prev = start, Pm = 0, C = 0, rP = null;
  const rows = [], bySeries = {};

  for (let k = 0; k < 1200 && bal > 0.005; k++) {
    const pay = payDate(first, payDay, k), key = S(pay).slice(0, 7);
    const sus = susp.find(s => pay >= s.a && pay <= s.b), stat = sus && sus.type === 'statutory';
    const inP = stat ? [] : overs.filter(o => o.d > prev && o.d <= pay);
    const cost = {}; let b = bal, a = prev, interest = 0, over = 0;
    if (!stat) {
      for (const o of inP.filter(o => o.d < pay)) { interest += accrue(P, basis, b, a, o.d, cost); a = o.d; const x = Math.min(o.amt, b); b -= x; over += x; }
      interest += accrue(P, basis, b, a, pay, cost);
      for (const o of inP.filter(o => o.d === pay)) { const x = Math.min(o.amt, b); b -= x; over += x; }
    }
    const afterOver = b, rr = seriesAt(P, pay - 1).total / 1200, reduce = inP.some(o => o.effect === 'reduce');
    let interestR = r2(interest), capital, payment, source = 'model', newBal;

    if (!dec) {
      if (k === 0 || rP === null) { Pm = ann(afterOver, rr, m); }
      else if (inP.length) {
        if (reduce) Pm = ann(afterOver, rr, m);
        else { m = Math.max(1, Math.ceil(nper(afterOver, rP, Pm) - 1e-9)); if (rr !== rP) Pm = ann(afterOver, rr, m); }
      } else if (rr !== rP) Pm = ann(afterOver, rr, m);
      Pm = r2(Pm);
    } else {
      if (k === 0) C = bal / m;
      if (inP.length) { if (reduce) C = afterOver / m; else m = Math.max(1, Math.ceil(afterOver / C - 1e-9)); }
    }
    if (!stat && !(sus && (sus.type === 'capital_grace' || sus.type === 'deferral'))) rP = rr;

    if (sus && sus.type === 'statutory') { interestR = 0; capital = 0; payment = 0; }
    else if (sus && sus.type === 'capital_grace') { capital = 0; payment = interestR; }
    else if (sus && sus.type === 'deferral') { capital = -interestR; payment = 0; }
    else {
      payment = dec ? C + interestR : Pm; capital = dec ? C : payment - interestR;
      if (capital >= afterOver - 0.005 || m <= 1) { capital = afterOver; payment = capital + interestR; }
      capital = r2(capital); payment = r2(payment);
    }
    const o = ovr[key];
    if (o && !stat) {
      if (o.interest != null) interestR = +o.interest;
      if (o.payment != null) { payment = +o.payment; if (!dec) Pm = payment; }
      capital = r2(payment - interestR); source = 'bank';
    }
    newBal = r2(afterOver - capital);
    if (o && o.balanceAfter != null && !stat) { newBal = +o.balanceAfter; capital = r2(afterOver - newBal); payment = r2(capital + interestR); source = 'bank'; }
    if (newBal < 0.005) newBal = 0;

    let fees = 0;
    for (const c of costs) {
      if (c.kind === 'one_time') { if ((k === 0 ? c.a >= prev : c.a > prev) && c.a <= pay) fees += +c.amount; }
      else if (pay >= c.a && pay <= c.b && !(sus && c.duringSuspension === false)) fees += +c.amount;
    }
    for (const [n, v] of Object.entries(cost)) bySeries[n] = (bySeries[n] || 0) + v;
    rows.push({ n: k + 1, date: S(pay), days: pay - prev, rate: r2(seriesAt(P, pay - 1).total * 100) / 100, interest: interestR, capital, payment, overpay: r2(over),
      balance: newBal, fees: r2(fees), status: sus ? 'suspended' : pay > today ? 'forecast' : 'actual', source });
    const keepM = sus && (sus.type === 'statutory' || sus.type === 'deferral' || sus.extend);
    if (!keepM) m = Math.max(0, m - 1);
    if (sus && !sus.extend) rP = null;
    bal = newBal; prev = pay;
  }
  const doneRows = rows.filter(r => r.date <= S(today)), lastDone = doneRows[doneRows.length - 1], future = rows.filter(r => r.date > S(today));
  const sum = (f, list = rows) => r2(list.reduce((s, r) => s + f(r), 0));
  const oneTimeBefore = (cfg.costs || []).filter(c => c.kind === 'one_time' && D(c.from) < D(cfg.firstPaymentOn) && D(c.from) < start).reduce((s, c) => s + +c.amount, 0);
  const summary = {
    currentBalance: lastDone ? lastDone.balance : +cfg.principal, currentRate: r2(seriesAt(P, today).total * 100) / 100,
    nextPayment: future.length ? future[0].payment : 0, paymentsLeft: future.length, endDate: rows.length ? rows[rows.length - 1].date : null,
    interestPaid: sum(r => r.interest, doneRows), interestLeft: sum(r => r.interest, future), interestTotal: sum(r => r.interest),
    feesTotal: r2(sum(r => r.fees) + oneTimeBefore), overpaidTotal: sum(r => r.overpay),
    totalCost: r2(sum(r => r.interest) + sum(r => r.fees) + oneTimeBefore),
    costBySeries: Object.fromEntries(Object.entries(bySeries).map(([k, v]) => [k, r2(v)])), ok: rows.length < 1200
  };
  return { rows, summary };
}
const api = { schedule, frac, seriesAt, prepare };
if (typeof module !== 'undefined') module.exports = api; else window.SK.loanEngine = api;
})();
