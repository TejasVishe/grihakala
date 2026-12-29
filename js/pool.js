// Subscription pool logic shared by plan.js and admin.js (rules: readme.html).
// A subscription holds a schedule of monthly top-ups: [{at: Date, n: models}, ...].
// A pool holds the customer's unused models (credits), how many top-ups were
// added (grants) and how many models were used in total.

export function addMonths(d, n) {
  const x = new Date(d), day = x.getDate();
  x.setMonth(x.getMonth() + n);
  if (x.getDate() < day) x.setDate(0);          // 31 Jan + 1 month = 28/29 Feb
  return x;
}
export const addYears = (d, n) => addMonths(d, 12 * n);

// Most unused models this subscription's pool can hold (saved on the subscription; older ones: poolCap).
export const capOf = (sub, cfg) => (sub && sub.cap) || (sub && cfg.plans[sub.plan] && cfg.plans[sub.plan].cap) || cfg.poolCap;
// A monthly top-up: fills the pool up to the cap. Models already above the cap (for example after moving from
// yearly to monthly) are kept, but nothing is added until the pool is below the cap again.
export const topUp = (credits, n, cap) => credits >= cap ? credits : Math.min(cap, credits + n);

// Where a customer stands right now.
export function poolStatus(sub, pool, cfg, now = new Date()) {
  const credits = pool ? pool.credits : 0;
  if (!sub) return { state: "none", credits: 0, usable: 0 };
  const until = new Date(sub.until), graceEnd = addMonths(until, cfg.graceMonths), keepUntil = addYears(until, cfg.keepYears);
  const grants = pool ? pool.grants : 0, sched = sub.schedule || [];
  const next = sched.slice(grants).find(g => new Date(g.at) > now && new Date(g.at) < until) || null;
  const base = { until, graceEnd, keepUntil, plan: sub.plan, next, cap: capOf(sub, cfg) };
  if (now < until) return { ...base, state: "active", credits, usable: credits };
  if (now < graceEnd) return { ...base, state: "grace", credits, usable: 0 };   // frozen, kept if renewed in time
  return { ...base, state: "lapsed", credits: 0, usable: 0, lost: credits };     // pool expired
}

// Top-ups that are due now and can be added to the pool (each one is a separate step).
export function dueGrants(sub, pool, cfg, now = new Date()) {
  if (!sub || now >= new Date(sub.until)) return [];
  const out = [], sched = sub.schedule || [];
  let credits = pool ? pool.credits : 0;
  const cap = capOf(sub, cfg);
  for (let i = pool ? pool.grants : 0; i < sched.length && new Date(sched[i].at) <= now; i++) {
    credits = topUp(credits, sched[i].n, cap);
    out.push({ grants: i + 1, credits });
  }
  return out;
}

// What the admin writes when a customer pays for a plan.
export function renewal(sub, pool, plan, cfg, now = new Date()) {
  const P = cfg.plans[plan];
  const keepPool = !!sub && now < addMonths(new Date(sub.until), cfg.graceMonths);   // active or within the renewal window
  const start = keepPool && new Date(sub.until) > now ? new Date(sub.until) : now;   // early renewal starts when the current plan ends
  const schedule = keepPool ? (sub.schedule || []).map(g => ({ at: new Date(g.at), n: g.n })) : [];
  for (let i = 0; i < P.months; i++) schedule.push({ at: addMonths(start, i), n: P.perMonth });
  const until = addMonths(start, P.months);
  return {
    sub: { plan, until, perMonth: P.perMonth, cap: P.cap, schedule },
    pool: keepPool ? null : { credits: 0, grants: 0, used: pool ? pool.used : 0 },   // reset the pool after the window has passed
    lost: !keepPool && pool ? pool.credits : 0,
    start
  };
}

// Auto-renewal (readme rules 29-34). renewalDoc: { autoRenew, at, until, inTime } or null (= on).
export function autoRenewal(sub, renewalDoc, cfg, now = new Date()) {
  if (!sub) return null;
  const until = new Date(sub.until), deadline = new Date(until - cfg.cancelNoticeHours * 36e5);
  const off = !!renewalDoc && renewalDoc.autoRenew === false;
  return { on: !off, until, deadline, late: now > deadline, cancelledAt: off ? new Date(renewalDoc.at) : null,
           inTime: off ? !!renewalDoc.inTime : null, active: now < until };
}

// Delivered models are saved for keepYears after the plan ends (or after the free demo if never subscribed).
export function keepUntil(sub, requests, cfg) {
  if (sub) return addYears(new Date(sub.until), cfg.keepYears);
  const last = Math.max(0, ...requests.map(r => +new Date(r.created || 0)));
  return last ? addYears(new Date(last), cfg.keepYears) : null;
}
