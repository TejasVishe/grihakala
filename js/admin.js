import { createStore, cleanPhone } from "./store.js?v=202701021804";
import { renewal, poolStatus, keepUntil, dueGrants, autoRenewal } from "./pool.js?v=202701021804";

const C = window.GR_CONFIG, root = document.getElementById("admin"), $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = d => d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
let adding = false;
const CITIES = ["Kalyan", "Dombivli", "Thane", "Ulhasnagar", "Ambernath", "Badlapur", "Bhiwandi", "Mumbai", "Navi Mumbai", "Pune", "Other"];
const opts = (a, ph) => `<option value="">${ph}</option>` + a.map(x => `<option>${esc(x)}</option>`).join("");
function addForm() {
  return `<div class="card" style="margin-bottom:14px"><h3>Add a new customer</h3>
   <p class="sub">We create their account and email them two links: one to verify their email address, one to set their own password. You never see or choose their password.</p>
   <form id="addUser" class="fgrid" novalidate>
    <label>Full name<input name="name" required maxlength="80"></label>
    <label>Email<input name="email" type="email" required maxlength="120"></label>
    <label>Mobile number<input name="phone" inputmode="numeric" required placeholder="10 digits"></label>
    <label>City<select name="city" required>${opts(CITIES, "Choose city")}</select></label>
    <label>PIN code<input name="pin" inputmode="numeric" required maxlength="6"></label>
    <label>Home type<select name="bhk" required>${opts(["1 BHK", "2 BHK", "3 BHK", "4+ BHK / Duplex", "Villa / Bungalow", "Office / Shop"], "Choose")}</select></label>
    <label>Carpet area (sq ft)<input name="area" type="number" min="100" max="20000" required></label>
    <label>Purpose<select name="purpose">${opts(["Moving in", "Renovating", "Renting out", "Just exploring"], "Not asked")}</select></label>
    <label>Interior budget<select name="budget">${opts(["Under ₹3 lakh", "₹3–6 lakh", "₹6–10 lakh", "₹10–15 lakh", "₹15 lakh+", "Not decided"], "Not asked")}</select></label>
    <label>Full interior service?<select name="wantsStudio">${opts(["Yes, I'm interested", "Maybe later", "No, only the 3D plan"], "Not asked")}</select></label>
    <label class="check full"><input type="checkbox" name="whatsapp" checked> <span>They use WhatsApp on this number</span></label>
    <label class="check full"><input type="checkbox" name="consent" required> <span>The customer agreed to our <a href="terms.html" target="_blank">terms</a> and <a href="privacy.html" target="_blank">privacy policy</a> and asked us to create the account</span></label>
    <div class="full row"><button class="btn" type="submit">Create account</button><button class="btn ghost" type="button" id="addCancel">Cancel</button></div>
   </form></div>`;
}

let store, D, tab = ["requests", "payments", "customers", "saved"].includes(location.hash.slice(1)) ? location.hash.slice(1) : "dashboard", note = "";

const subOf = uid => D.subs.find(s => s.id === uid) || null;
const poolOf = uid => D.pools.find(p => p.id === uid) || null;
const renOf = uid => (D.renewals || []).find(r => r.id === uid) || null;
const reqsOf = uid => D.requests.filter(r => r.uid === uid && r.status !== "deleted");
const isStudio = a => C.adminEmails.includes(String(a.email || "").toLowerCase());
const fmtT = d => d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";
const HOW = { google: "Google", password: "Email and password", other: "Other" };
// Read me rule 38: everyone who has signed in, with or without KYC (the studio account itself is left out)
function people() {
  const acc = Object.fromEntries((D.accounts || []).map(a => [a.id, a])), ids = new Set([...Object.keys(acc), ...D.users.map(u => u.id)]);
  const kyc = Object.fromEntries(D.users.map(u => [u.id, u]));
  return [...ids].map(id => ({ id, a: acc[id] || null, u: kyc[id] || null }))
    .filter(p => !isStudio(p.u || p.a))
    .sort((x, y) => !!x.u - !!y.u || (new Date((y.a || {}).lastSeen || (y.u || {}).created || 0) - new Date((x.a || {}).lastSeen || (x.u || {}).created || 0)));
}

async function refresh() {
  try { D = await store.adminLoad(); draw(); }
  catch (e) { console.warn(e); root.innerHTML = `<div class="msg err">This account can't open the admin page. Sign in with ${esc(C.adminEmails.join(" or "))}.</div>`; }
}

function planCell(uid) {
  const p = poolOf(uid), due = dueGrants(subOf(uid), p, C);          // include top-ups due but not yet added
  const st = poolStatus(subOf(uid), due.length ? { ...(p || { used: 0 }), ...due.at(-1) } : p, C);
  if (st.state === "none") return `<span class="badge">Free</span>`;
  const label = { active: `<span class="badge done">${st.plan} until ${fmt(st.until)}</span>`, grace: `<span class="badge new">ended ${fmt(st.until)}, renew by ${fmt(st.graceEnd)}</span>`, lapsed: `<span class="badge">lapsed ${fmt(st.until)}</span>` }[st.state];
  const ar = autoRenewal(subOf(uid), renOf(uid), C), arTxt = !ar || !ar.active ? "" : ar.on ? `<br><span class="sub">Auto-renews ${fmt(ar.until)}</span>`
    : `<br><span class="badge ${ar.inTime ? "" : "new"}">Auto-renewal cancelled ${fmt(ar.cancelledAt)}${ar.inTime ? "" : " (late: next period may be charged)"}</span>`;
  return `${label}<br><span class="sub">Pool: ${st.state === "lapsed" ? 0 : st.credits} · used ${p ? p.used : 0}${st.next ? ` · +${st.next.n} on ${fmt(st.next.at)}` : ""}</span>${arTxt}`;
}

/* ---------- Dashboard: reports on all customers ---------- */
const INTEREST = { yes: "Yes, I'm interested", maybe: "Maybe later", no: "No, only the 3D plan" };
// Interest in our full interior service: the KYC answer; for older sign-ups without it, a guess from purpose + budget
function interest(u) {
  if (u.wantsStudio === INTEREST.yes) return "hot";
  if (u.wantsStudio === INTEREST.maybe) return "warm";
  if (u.wantsStudio) return "";
  return ["Moving in", "Renovating"].includes(u.purpose) && u.budget && !["Not decided", "Under ₹3 lakh"].includes(u.budget) ? "likely" : "";
}
const LEAD = { hot: ["Interested", "done"], warm: ["Maybe later", "new"], likely: ["Likely (older sign-up)", ""] };
const n = v => Number(v || 0).toLocaleString("en-IN");
const tile = (label, value, sub = "") => `<div class="tile"><span class="tl">${label}</span><b>${value}</b>${sub ? `<span class="ts">${sub}</span>` : ""}</div>`;

function stats() {
  const now = new Date(), mStart = new Date(now.getFullYear(), now.getMonth(), 1), wk = new Date(now - 7 * 864e5);
  const users = D.users, reqs = D.requests.filter(r => r.status !== "deleted"), ppl = people();
  const signedWeek = ppl.filter(p => p.a && p.a.created && new Date(p.a.created) >= wk).length;
  const done = reqs.filter(r => r.status === "delivered" && !r.refunded);
  const demos = reqs.filter(r => r.kind === "demo");
  const subs = D.subs.map(s => ({ s, st: poolStatus(s, poolOf(s.id), C) }));
  const paysDone = D.payments.filter(p => p.status === "done");
  const costs = D.costs || [];
  const months = [...Array(6)].map((_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1); return { d, label: d.toLocaleDateString("en-IN", { month: "short" }), v: 0 }; });
  users.forEach(u => { const c = u.created && new Date(u.created); if (!c) return; const m = months.find(x => x.d.getFullYear() === c.getFullYear() && x.d.getMonth() === c.getMonth()); if (m) m.v++; });
  const ars = D.subs.map(s => ({ s, ar: autoRenewal(s, renOf(s.id), C) })).filter(x => x.ar && x.ar.active);
  const soon = new Date(+now + 7 * 864e5);
  const leads = users.map(u => ({ u, k: interest(u) })).filter(x => x.k).sort((a, b) => "hot warm likely".indexOf(a.k) - "hot warm likely".indexOf(b.k) || (new Date(b.u.created || 0) - new Date(a.u.created || 0)));
  return {
    signed: ppl.length, noKyc: ppl.filter(p => !p.u).length, signedWeek,
    users: users.length, newMonth: users.filter(u => u.created && new Date(u.created) >= mStart).length, newWeek: users.filter(u => u.created && new Date(u.created) >= wk).length,
    demos: demos.length, demosDone: demos.filter(r => r.status === "delivered" && !r.refunded).length,
    plansDone: done.length, usersWithPlan: new Set(done.map(r => r.uid)).size,
    waiting: reqs.filter(r => r.status === "new").length, working: reqs.filter(r => r.status === "working").length,
    review: reqs.filter(r => r.engine && r.engine.state === "draft" && r.status !== "delivered").length,
    monthly: subs.filter(x => x.st.state === "active" && x.s.plan === "monthly").length, yearly: subs.filter(x => x.st.state === "active" && x.s.plan === "yearly").length,
    grace: subs.filter(x => x.st.state === "grace").length, lapsed: subs.filter(x => x.st.state === "lapsed").length, everPaid: subs.length,
    payMonthly: paysDone.filter(p => p.plan === "monthly").length, payYearly: paysDone.filter(p => p.plan === "yearly").length,
    revenue: paysDone.reduce((t, p) => t + (C.prices[p.plan] || 0), 0),
    usd: costs.reduce((t, c) => t + (c.usd || 0), 0), usdMonth: costs.filter(c => c.at && new Date(c.at) >= mStart).reduce((t, c) => t + (c.usd || 0), 0),
    hot: leads.filter(x => x.k === "hot").length, warm: leads.filter(x => x.k === "warm").length, likely: leads.filter(x => x.k === "likely").length,
    renewSoon: ars.filter(x => x.ar.on && x.ar.until <= soon), cancelled: ars.filter(x => !x.ar.on),
    toTurnOff: ars.filter(x => !x.ar.on && !(renOf(x.s.id) || {}).done),
    leads, months
  };
}

function dashboard() {
  const S = stats(), inr = usd => "₹" + n(Math.round(usd * (C.usdToInr || 86)));
  const pct = (a, b) => b ? Math.round(a / b * 100) + "%" : "–";
  const funnel = [["Signed in (Google or email)", S.signed], ["Registered (KYC done)", S.users], ["Asked for the free demo", S.demos], ["Got their free 3D plan", S.demosDone], ["Bought a plan", S.everPaid]];
  const fmax = Math.max(1, ...funnel.map(f => f[1])), cmax = Math.max(1, ...S.months.map(m => m.v));
  const users = Object.fromEntries(D.users.map(u => [u.id, u]));
  return `
  <h2 class="dh">Customers</h2><div class="tiles">
   ${tile("Signed-in accounts", n(S.signed), `${n(S.noKyc)} haven't done KYC yet · +${n(S.signedWeek)} in 7 days`)}
   ${tile("Registered customers", n(S.users), `+${n(S.newMonth)} this month · +${n(S.newWeek)} in 7 days`)}
   ${tile("Customers with a 3D plan", n(S.usersWithPlan), `${n(S.plansDone)} plans delivered in all`)}
   ${tile("Free demos asked for", n(S.demos), `${n(S.demosDone)} delivered`)}
   ${tile("Want our full interior service", n(S.hot), `${n(S.warm)} maybe later · ${n(S.likely)} likely (older sign-ups)`)}</div>
  <h2 class="dh">Paid plans</h2><div class="tiles">
   ${tile("Active monthly plans", n(S.monthly), `${n(S.payMonthly)} monthly payment${S.payMonthly === 1 ? "" : "s"} so far`)}
   ${tile("Active yearly plans", n(S.yearly), `${n(S.payYearly)} yearly payment${S.payYearly === 1 ? "" : "s"} so far`)}
   ${tile("In the renewal window", n(S.grace), `${n(S.lapsed)} lapsed · ${n(S.everPaid)} ever paid`)}
   ${tile("Payments confirmed", "₹" + n(S.revenue), "from payment IDs you activated")}
   ${tile("Renewing in the next 7 days", n(S.renewSoon.length), "auto-renewal on")}
   ${tile("Auto-renewal cancelled", n(S.cancelled.length), `${n(S.toTurnOff.length)} still to stop in Razorpay`)}</div>
  ${S.renewSoon.length || S.toTurnOff.length ? `<div class="card" style="margin-top:12px"><h3>Auto-renewals</h3>
   <p class="sub">When Razorpay collects a renewal, check it in Razorpay and press +1 month or +1 year for that customer (Customers tab). When a customer cancels, cancel their subscription in Razorpay (Subscriptions), then press "Done in Razorpay".</p>
   <div class="tablewrap"><table><thead><tr><th>Customer</th><th>Plan ends</th><th>Auto-renewal</th><th></th></tr></thead><tbody>
   ${[...S.toTurnOff, ...S.renewSoon].map(({ s, ar }) => `<tr><td><b>${esc((users[s.id] || {}).name || s.id)}</b><br><span class="sub">${esc((users[s.id] || {}).email || "")}</span></td>
     <td>${s.plan === "yearly" ? "Yearly" : "Monthly"} · ${fmt(ar.until)}</td>
     <td>${ar.on ? `<span class="badge done">On</span>` : `<span class="badge new">Cancelled ${fmt(ar.cancelledAt)}</span>${ar.inTime ? "" : `<br><span class="sub">Less than 48 hours before the end: the next period may be charged (no refund)</span>`}`}</td>
     <td>${!ar.on && !(renOf(s.id) || {}).done ? `<button class="btn small ghost" data-rdone="${esc(s.id)}" type="button">Done in Razorpay</button>` : ""}</td></tr>`).join("")}</tbody></table></div></div>` : ""}
  <h2 class="dh">3D plan work</h2><div class="tiles">
   ${tile("Waiting for the engine", n(S.waiting))}
   ${tile("Drafts to review", n(S.review), `${n(S.working)} in progress`)}
   ${tile("Server cost this month", inr(S.usdMonth), `$${S.usdMonth.toFixed(2)} · ${inr(S.usd)} in all`)}
   ${tile("Average cost per plan", S.plansDone ? inr(S.usd / S.plansDone) : "–", "Server cost ÷ plans delivered")}</div>
  <div class="dgrid">
   <section class="card"><h3>From sign-up to paid plan</h3>
    ${funnel.map(([l, v]) => `<div class="fun" title="${esc(l)}: ${n(v)} (${pct(v, S.signed)} of signed-in accounts)"><span>${esc(l)}</span><div class="fbar"><i style="width:${v / fmax * 100}%"></i></div><b>${n(v)}</b><small>${pct(v, S.signed)}</small></div>`).join("")}</section>
   <section class="card"><h3>New customers by month</h3>
    <div class="cols" role="img" aria-label="New customers by month: ${S.months.map(m => `${m.label} ${m.v}`).join(", ")}">${S.months.map(m => `<div class="col" title="${m.label}: ${m.v} new customers"><b>${m.v}</b><i style="height:${m.v / cmax * 100}%"></i><span>${m.label}</span></div>`).join("")}</div>
    <details><summary class="sub">Show as a table</summary><table><tbody>${S.months.map(m => `<tr><td>${m.d.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</td><td>${m.v}</td></tr>`).join("")}</tbody></table></details></section>
  </div>
  <h2 class="dh">Leads for full home interiors (${n(S.leads.length)})</h2>
  <p class="sub">From the KYC question "Would you like Griharambha to design and do your full home interior?". Customers who signed up before that question are marked "likely" when they are moving in or renovating with a budget of ₹3 lakh or more.</p>
  ${S.leads.length ? `<div class="row" style="margin-bottom:10px"><button class="btn small ghost" type="button" id="csv">Download leads (CSV)</button></div>
  <div class="tablewrap"><table><thead><tr><th>Customer</th><th>Home</th><th>Budget &amp; style</th><th>Interest</th></tr></thead><tbody>${S.leads.map(({ u, k }) => `
   <tr><td><b>${esc(u.name)}</b><br><span class="sub">${esc(u.phone)} · ${esc(u.city)}</span><br>${u.phone ? `<a href="https://wa.me/91${esc(u.phone)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}</td>
   <td>${esc(u.bhk)} · ${esc(u.area)} sq ft<br><span class="sub">${esc(u.purpose)} · ${esc(u.possession)}${u.possessionBy ? " · " + esc(u.possessionBy) : ""}</span></td>
   <td>${esc(u.budget)}<br><span class="sub">${esc(u.style)} · ${esc((u.rooms || []).join(", "))}</span></td>
   <td><span class="badge ${LEAD[k][1]}">${LEAD[k][0]}</span><br><span class="sub">Signed up ${fmt(u.created)}${u.updates ? " · wants WhatsApp updates" : ""}</span></td></tr>`).join("")}</tbody></table></div>` : "<p>No leads yet.</p>"}`;
}

function leadsCsv() {
  const q = v => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows = [["Name", "Phone", "Email", "City", "PIN", "Home", "Area (sq ft)", "Purpose", "Possession", "Budget", "Style", "Rooms", "Interest", "Signed up"]]
    .concat(stats().leads.map(({ u, k }) => [u.name, u.phone, u.email, u.city, u.pin, u.bhk, u.area, u.purpose, u.possession, u.budget, u.style, (u.rooms || []).join("; "), LEAD[k][0], fmt(u.created)]));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" }));
  a.download = `griharambha-leads-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(a.href);
}

// 3D engine status on a request (the engine runs on the studio laptop: griharambha-engine/worker.py)
function engineCell(r) {
  const e = r.engine, cost = (D.costs || []).find(c => c.id === r.id);
  const usd = cost && cost.usd ? ` · server cost $${Number(cost.usd).toFixed(2)} (≈₹${Math.round(cost.usd * (C.usdToInr || 86))})` : "";
  if (!e) return r.fileId && r.status === "new" ? `<div class="engine"><span class="badge new">Waiting for the engine</span> <span class="sub">The cloud engine starts within seconds.</span></div>` : "";
  const list = (t, a) => a && a.length ? `<p class="sub" style="margin:6px 0 2px"><b>${t}</b></p><ul class="sub" style="margin:0;padding-left:18px">${a.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
  if (e.state === "running") return `<div class="engine"><span class="badge new">⚙️ Engine: ${esc({ starting: "starting", reading: "our servers are reading the sketch", checking: "checking the plan", building: "building the 3D model" }[e.stage] || "working")}…</span></div>`;
  if (e.state === "waiting") return `<div class="engine"><span class="badge new">Waiting: ${esc(e.reason || "")}</span> <span class="sub">Press Run engine again to make it now.</span>
    <div class="row" style="margin-top:8px"><button class="btn small ghost" data-retry="${esc(r.id)}" type="button">Run engine again</button></div></div>`;
  if (e.state === "draft") return `<div class="engine"><span class="badge ${r.status === "delivered" ? "done" : "new"}">${e.auto ? "AI draft shown to the customer" : r.status === "delivered" ? "3D plan delivered" : "Draft ready for your review"}</span>
    <span class="sub">${esc(e.rooms)} rooms · confidence ${esc(e.confidence || "?")}${usd}</span>
    <div class="row" style="margin-top:8px"><a class="btn small ghost" href="view.html?m=${encodeURIComponent(e.modelId)}" target="_blank" rel="noopener">Preview 3D</a>
     ${e.topFileId ? `<button class="btn small ghost" data-file="${esc(e.topFileId)}" type="button">Top view</button>` : ""}
     ${r.status !== "delivered" || (e.auto && !r.checked) ? `<button class="btn small" data-approve="${esc(r.id)}" data-model="${esc(e.modelId)}" type="button">${e.auto ? "Mark as checked" : "Approve &amp; deliver"}</button>` : ""}
     <button class="btn small ghost" data-retry="${esc(r.id)}" type="button">Run engine again</button></div>
    <details style="margin-top:6px"><summary class="sub">What the engine assumed</summary>${list("Questions to confirm with the customer", e.questions)}${list("Assumptions", e.assumptions)}${list("Geometry warnings", e.warnings)}</details></div>`;
  return `<div class="engine"><span class="badge">${e.state === "unreadable" ? "Engine couldn't read this sketch" : "Engine failed"}</span> <span class="sub">${esc(e.reason || "")}${usd}</span>
    <div class="row" style="margin-top:8px"><button class="btn small ghost" data-retry="${esc(r.id)}" type="button">Run engine again</button>
     ${r.kind === "plan" && !r.refunded ? `<button class="btn small ghost" data-refund="${esc(r.id)}" data-uid="${esc(r.uid)}" type="button">Give back 1 model</button>` : ""}</div></div>`;
}

function draw() {
  const users = Object.fromEntries(D.users.map(u => [u.id, u])), accs = Object.fromEntries((D.accounts || []).map(a => [a.id, a]));
  const who = uid => { const u = users[uid] || accs[uid] || {}; return `<b>${esc(u.name || u.email || "Unknown")}</b><br><span class="sub">${[u.phone, u.email].filter(Boolean).map(esc).join(" · ")}</span>`; };
  const waLink = uid => { const u = users[uid]; return u && u.phone ? `<a href="https://wa.me/91${u.phone}" target="_blank" rel="noopener">WhatsApp</a>` : ""; };
  const reqs = D.requests.filter(r => r.status !== "deleted").sort((a, b) => (a.status === "delivered") - (b.status === "delivered") || (b.created || 0) - (a.created || 0));
  const pays = [...D.payments].sort((a, b) => (a.status === "done") - (b.status === "done") || (b.created || 0) - (a.created || 0));
  const due = D.users.map(u => ({ u, keep: keepUntil(subOf(u.id), reqsOf(u.id), C), reqs: reqsOf(u.id) }))
    .filter(x => x.keep && x.keep < new Date() && x.reqs.length && !(subOf(x.u.id) && poolStatus(subOf(x.u.id), null, C).state === "active"));
  const counts = { requests: reqs.filter(r => r.status !== "delivered").length, payments: pays.filter(p => p.status !== "done").length, customers: people().length, saved: due.length };

  let body = "";
  if (tab === "dashboard") body = dashboard();
  if (tab === "requests") body = reqs.length ? `<div class="tablewrap"><table><thead><tr><th>Customer</th><th>Request</th><th>Status</th><th>Deliver</th></tr></thead><tbody>${reqs.map(r => `
    <tr><td>${who(r.uid)}<br>${waLink(r.uid)}</td>
    <td><b>${esc(r.title)}</b> <span class="badge">${r.kind === "demo" ? "Free demo" : r.kind === "test" ? "Admin test" : "Plan"}</span><br><span class="sub">${fmt(r.created)}${r.home ? " · " + esc(r.home) : ""}</span>
     ${r.notes ? `<p style="margin:6px 0 0;font-size:14px">${esc(r.notes)}</p>` : ""}${r.fileId ? `<button class="btn small ghost" data-file="${esc(r.fileId)}" type="button" style="margin-top:8px">View floor plan</button>` : `<br><span class="sub">No floor plan uploaded</span>`}${engineCell(r)}</td>
    <td><select data-status="${esc(r.id)}" aria-label="Status">${["new", "working", "delivered"].map(s => `<option value="${s}" ${r.status === s ? "selected" : ""}>${{ new: "Received", working: "In progress", delivered: "Delivered" }[s]}</option>`).join("")}</select></td>
    <td><form class="deliver" data-id="${esc(r.id)}"><input name="link" type="url" placeholder="Link to the 3D model" value="${esc(r.link)}"><button class="btn small" type="submit" style="margin-top:6px">Save link</button></form></td></tr>`).join("")}</tbody></table></div>` : "<p>No requests yet.</p>";

  if (tab === "payments") body = pays.length ? `<p class="sub">Before activating, find the ID in your Razorpay dashboard (Subscriptions for <code>sub_</code>, Transactions › Payments for <code>pay_</code>). Activate only if it is paid, the amount is ₹399 or ₹2,999 for the plan shown, and the email matches the customer. Anything else is a false claim: leave it.</p><div class="tablewrap"><table><thead><tr><th>Customer</th><th>Plan</th><th>Payment ID</th><th></th></tr></thead><tbody>${pays.map(p => `
    <tr><td>${who(p.uid)}</td><td>${p.plan === "yearly" ? "Yearly" : "Monthly"} · ₹${C.prices[p.plan].toLocaleString("en-IN")}<br><span class="sub">${fmt(p.created)}</span></td>
    <td><code>${esc(p.ref)}</code></td>
    <td>${p.status === "done" ? `<span class="badge done">Activated</span>` : `<button class="btn small" data-activate="${esc(p.uid)}" data-plan="${p.plan}" data-pay="${esc(p.id)}" type="button">Activate ${p.plan}</button>`}</td></tr>`).join("")}</tbody></table></div>` : "<p>No payments reported yet.</p>";

  if (tab === "saved") body = `<p class="sub">Delivered models are saved for ${C.keepYears} years after a plan ends (or after the free demo if the customer never subscribed). These customers are past that date and did not renew.</p>`
    + (due.length ? `<div class="tablewrap"><table><thead><tr><th>Customer</th><th>Saved until</th><th>Items</th><th></th></tr></thead><tbody>${due.map(x => `
    <tr><td>${who(x.u.id)}</td><td>${fmt(x.keep)}</td><td>${x.reqs.length} model${x.reqs.length === 1 ? "" : "s"}</td>
    <td><button class="btn small ghost" data-purge="${esc(x.u.id)}" type="button">Delete saved models</button></td></tr>`).join("")}</tbody></table></div>` : "<p>Nothing is due for deletion.</p>");

  const signedLine = a => a ? `<br><span class="sub">Signed in with ${esc(HOW[a.provider] || "Google or email")}${a.created ? " · first " + fmtT(a.created) : ""}${a.lastSeen ? " · last " + fmtT(a.lastSeen) : ""}${a.verified === false ? " · email not verified yet" : ""}</span>` : "";
  const ppl = people(), noKyc = ppl.filter(p => !p.u);
  if (tab === "customers") body = (adding ? addForm() : `<div class="row" style="margin-bottom:12px"><button class="btn small" type="button" id="addOpen">+ Add customer</button></div>`)
    + `<p class="sub">Everyone who has signed in to the website. People without KYC come first, then the most recent. ${noKyc.length ? `${noKyc.length} of them signed in but haven't done KYC yet (shaded rows).` : "Everyone here has done KYC."}</p>`
    + (ppl.length ? `<div class="tablewrap"><table><thead><tr><th>Customer</th><th>Home</th><th>Preferences</th><th>Plan</th></tr></thead><tbody>${ppl.map(({ id, a, u }) => { if (!u) return `
    <tr class="nokyc"><td>${who(id)}${signedLine(a)}</td><td colspan="2"><span class="badge new">Signed in, KYC not done</span><br><span class="sub">They haven't filled in their home details yet.${a && a.email ? ` <a href="mailto:${esc(a.email)}">Email them</a>` : ""}</span></td><td>${planCell(id)}</td></tr>`;
    return `
    <tr><td>${who(u.id)}${signedLine(a)}<br><span class="sub">${esc(u.city)} ${esc(u.pin)}</span><br>${waLink(u.id)}</td>
    <td>${esc(u.bhk)} · ${esc(u.area)} sq ft<br><span class="sub">${esc(u.possession)}${u.possessionBy ? " · " + esc(u.possessionBy) : ""}<br>${esc(u.purpose)}${u.society ? " · " + esc(u.society) : ""}</span></td>
    <td><span class="sub">${esc((u.rooms || []).join(", "))}<br>${esc(u.style)} · ${esc(u.budget)} · Vastu: ${esc(u.vastu || "-")}${u.wantsStudio ? "<br>Full interior: " + esc(u.wantsStudio) : ""}${u.source ? "<br>Heard via " + esc(u.source) : ""}${u.updates ? "<br>Wants WhatsApp updates" : ""}</span></td>
    <td>${planCell(u.id)}
     <div class="row" style="margin-top:8px"><button class="btn small ghost" data-activate="${esc(u.id)}" data-plan="monthly" type="button">+1 month</button><button class="btn small ghost" data-activate="${esc(u.id)}" data-plan="yearly" type="button">+1 year</button></div></td></tr>`; }).join("")}</tbody></table></div>` : "<p>No one has signed in yet.</p>");

  root.innerHTML = `${store.mode === "preview" ? `<div class="msg warn"><b>Preview mode:</b> showing test data saved in this browser only.</div>` : ""}
   <h1 style="font-size:36px">Studio admin</h1>${note ? `<div class="msg ok">${esc(note)}</div>` : ""}
   <div class="tabs2" role="group" aria-label="Sections">${[["dashboard", "Dashboard"], ["requests", "Requests"], ["payments", "Payments"], ["customers", "Customers"], ["saved", "Saved models"]].map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l}${k in counts ? ` (${counts[k]})` : ""}</button>`).join("")}
   <button class="btn small ghost" type="button" id="reload">Refresh</button></div>${body}`;
  note = "";

  root.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; history.replaceState(null, "", "#" + tab); draw(); });
  if ($("#csv")) $("#csv").onclick = leadsCsv;
  if ($("#addOpen")) $("#addOpen").onclick = () => { adding = true; draw(); $("#addUser [name=name]").focus(); };
  if ($("#addCancel")) $("#addCancel").onclick = () => { adding = false; draw(); };
  const af = $("#addUser");
  if (af) af.onsubmit = async e => {
    e.preventDefault(); const f = new FormData(af), v = k => String(f.get(k) || "").trim();
    const info = { name: v("name"), email: v("email").toLowerCase(), phone: cleanPhone(v("phone")), whatsapp: f.get("whatsapp") === "on",
      city: v("city"), pin: v("pin"), bhk: v("bhk"), area: Number(v("area")), purpose: v("purpose"), budget: v("budget"),
      wantsStudio: v("wantsStudio"), possession: "", possessionBy: "", society: "", rooms: [], style: "", vastu: "", source: "Added by studio",
      consent: f.get("consent") === "on", updates: false };
    const err = info.name.length < 2 ? "Please enter the customer's name." : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(info.email) ? "Please enter a valid email."
      : !/^[6-9]\d{9}$/.test(info.phone) ? "Please enter a 10-digit Indian mobile number." : !info.city ? "Please choose a city."
      : !/^[1-9]\d{5}$/.test(info.pin) ? "Please enter a 6-digit PIN code." : !info.bhk ? "Please choose the home type."
      : !(info.area >= 100 && info.area <= 20000) ? "Carpet area should be between 100 and 20,000 sq ft." : !info.consent ? "Please confirm the customer agreed to the terms and privacy policy." : "";
    if (err) return alert(err);
    const btn = af.querySelector("[type=submit]"); btn.disabled = true; btn.textContent = "Creating…";
    try {
      await store.adminCreateUser(info);
      adding = false; note = `Account created for ${info.name}. We emailed ${info.email} links to verify their email and set a password.`; refresh();
    } catch (x) {
      btn.disabled = false; btn.textContent = "Create account";
      alert({ "phone-taken": "This mobile number already has an account.", "auth/email-already-in-use": "This email already has an account.",
        "auth/invalid-email": "This email address is not valid." }[x.code] || "Couldn't create the account: " + (x.code || x.message));
    }
  };
  root.querySelectorAll("[data-rdone]").forEach(b => b.onclick = async () => { await store.renewalDone(b.dataset.rdone); note = "Marked as stopped in Razorpay."; refresh(); });
  $("#reload").onclick = refresh;
  root.querySelectorAll("[data-status]").forEach(s => s.onchange = async () => { await store.updateRequest(s.dataset.status, { status: s.value }); note = "Status saved."; refresh(); });
  root.querySelectorAll("form.deliver").forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const link = String(new FormData(f).get("link")).trim();
    if (link && !/^https:\/\//.test(link)) { alert("Please paste a full https:// link."); return; }
    await store.updateRequest(f.dataset.id, link ? { link, status: "delivered" } : { link }); note = link ? "Link saved and marked delivered." : "Link removed."; refresh();
  });
  root.querySelectorAll("[data-activate]").forEach(b => b.onclick = async () => {
    const uid = b.dataset.activate, plan = b.dataset.plan, u = users[uid] || {};
    const r = renewal(subOf(uid), poolOf(uid), plan, C);
    const lost = r.lost ? `\n\nThe renewal window has passed, so ${r.lost} unused models from the old pool will be lost.` : "";
    if (!confirm(`Activate ${plan} plan for ${u.name || uid}?\n\nFrom ${fmt(r.start)} until ${fmt(r.sub.until)}, adding ${C.plans[plan].perMonth} models ${plan === "yearly" ? "every month" : "once"}.${lost}`)) return;
    await store.activate(uid, r, b.dataset.pay || ""); note = `${plan} plan active for ${u.name || "customer"} until ${fmt(r.sub.until)}.`; refresh();
  });
  root.querySelectorAll("[data-purge]").forEach(b => b.onclick = async () => {
    const x = due.find(y => y.u.id === b.dataset.purge);
    if (!confirm(`Permanently delete ${x.reqs.length} saved model records and floor plans for ${x.u.name}? This cannot be undone. Their account and KYC stay.`)) return;
    await store.purge(x.reqs); note = "Saved models deleted."; refresh();
  });
  root.querySelectorAll("[data-approve]").forEach(b => b.onclick = async () => {
    const link = new URL("view.html?m=" + encodeURIComponent(b.dataset.model), location.href).href;
    if (!confirm("Approve this 3D plan and deliver it to the customer?\n\nThey will see \"Open your 3D plan\" in their account. Message them on WhatsApp too.")) return;
    await store.approve(b.dataset.approve, b.dataset.model, link); note = "Approved and delivered. Let the customer know on WhatsApp."; refresh();
  });
  root.querySelectorAll("[data-refund]").forEach(b => b.onclick = async () => {
    if (!confirm("Close this request as not delivered and give the customer's model back to their pool (Read me rule 28)?")) return;
    await store.refundModel(b.dataset.refund, b.dataset.uid); note = "Model returned to the customer's pool."; refresh();
  });
  root.querySelectorAll("[data-retry]").forEach(b => b.onclick = async () => {
    if (!confirm("Send this request back to the engine? It will read the sketch again (another server charge).")) return;
    await store.retryEngine(b.dataset.retry); note = "Sent back to the engine."; refresh();
  });
  root.querySelectorAll("[data-file]").forEach(b => b.onclick = async () => {
    const img = await store.file(b.dataset.file); if (!img) return alert("File not found.");
    $("#vimg").src = img; $("#vdl").href = img; $("#viewer").showModal();
  });
}

function signIn(msg = "") {
  root.innerHTML = `<div class="panel narrow"><h1 style="font-size:34px">Studio admin</h1>${msg ? `<div class="msg err">${esc(msg)}</div>` : ""}
   <p>Sign in with the studio account (${esc(C.adminEmails.join(", "))}).</p>
   <button class="btn gbtn" id="g" type="button">Continue with Google</button><div class="or">or</div>
   <form id="f" class="fgrid"><label class="full">Email<input name="e" type="email" required></label><label class="full">Password<input name="p" type="password" required></label>
   <div class="full"><button class="btn" type="submit">Sign in</button></div></form></div>`;
  $("#g").onclick = () => store.google().catch(e => signIn(e.code || "Sign-in failed"));
  $("#f").onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); store.signIn(f.get("e"), f.get("p")).catch(() => signIn("Email or password is not correct.")); };
}

$("#vclose").onclick = () => $("#viewer").close();
(async () => {
  store = await createStore(C);
  if (!store) { root.innerHTML = `<div class="msg warn">Firebase is not connected yet. Fill in js/config.js first (see SETUP-3D-PLANS.md).</div>`; return; }
  $("#out").onclick = () => store.signOut();
  store.onUser(u => {
    $("#out").classList.toggle("hidden", !u);
    if (!u) return signIn();
    if (!u.verified || !C.adminEmails.includes(u.email)) return signIn(`${u.email} is not an admin account.`);
    refresh();
  });
})();
