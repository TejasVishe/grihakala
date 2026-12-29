import { createStore } from "./store.js";

const C = window.GR_CONFIG, root = document.getElementById("admin"), $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = d => d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
let store, D, tab = "requests", note = "";

function addMonths(from, n) { const d = new Date(from); d.setMonth(d.getMonth() + n); return d; }
function nextUntil(uid, plan) {      // extend from the current end date if the plan is still running
  const cur = D.subs.find(s => s.id === uid), base = cur && cur.until > new Date() ? cur.until : new Date();
  return addMonths(base, plan === "yearly" ? 12 : 1);
}

async function refresh() {
  try { D = await store.adminLoad(); draw(); }
  catch (e) { console.warn(e); root.innerHTML = `<div class="msg err">This account can't open the admin page. Sign in with ${esc(C.adminEmails.join(" or "))}.</div>`; }
}

function draw() {
  const users = Object.fromEntries(D.users.map(u => [u.id, u]));
  const subOf = uid => D.subs.find(s => s.id === uid);
  const active = s => s && s.until > new Date();
  const who = uid => { const u = users[uid] || {}; return `<b>${esc(u.name || "Unknown")}</b><br><span class="sub">${esc(u.phone || "")} · ${esc(u.email || "")}</span>`; };
  const waLink = uid => { const u = users[uid]; return u && u.phone ? `<a href="https://wa.me/91${u.phone}" target="_blank" rel="noopener">WhatsApp</a>` : ""; };
  const reqs = [...D.requests].sort((a, b) => (a.status === "delivered") - (b.status === "delivered") || (b.created || 0) - (a.created || 0));
  const pays = [...D.payments].sort((a, b) => (a.status === "done") - (b.status === "done") || (b.created || 0) - (a.created || 0));
  const counts = { requests: reqs.filter(r => r.status !== "delivered").length, payments: pays.filter(p => p.status !== "done").length, customers: D.users.length };

  let body = "";
  if (tab === "requests") body = reqs.length ? `<div class="tablewrap"><table><thead><tr><th>Customer</th><th>Request</th><th>Status</th><th>Deliver</th></tr></thead><tbody>${reqs.map(r => `
    <tr><td>${who(r.uid)}<br>${waLink(r.uid)}</td>
    <td><b>${esc(r.title)}</b> <span class="badge">${r.kind === "demo" ? "Free demo" : "Plan"}</span><br><span class="sub">${fmt(r.created)}${r.home ? " · " + esc(r.home) : ""}</span>
     ${r.notes ? `<p style="margin:6px 0 0;font-size:14px">${esc(r.notes)}</p>` : ""}${r.fileId ? `<button class="btn small ghost" data-file="${esc(r.fileId)}" type="button" style="margin-top:8px">View floor plan</button>` : `<br><span class="sub">No floor plan uploaded</span>`}</td>
    <td><select data-status="${esc(r.id)}" aria-label="Status">${["new", "working", "delivered"].map(s => `<option value="${s}" ${r.status === s ? "selected" : ""}>${{ new: "Received", working: "In progress", delivered: "Delivered" }[s]}</option>`).join("")}</select></td>
    <td><form class="deliver" data-id="${esc(r.id)}"><input name="link" type="url" placeholder="Link to the 3D model" value="${esc(r.link)}"><button class="btn small" type="submit" style="margin-top:6px">Save link</button></form></td></tr>`).join("")}</tbody></table></div>` : "<p>No requests yet.</p>";

  if (tab === "payments") body = pays.length ? `<p class="sub">Check each payment ID in your Razorpay dashboard (Transactions › Payments) before activating.</p><div class="tablewrap"><table><thead><tr><th>Customer</th><th>Plan</th><th>Payment ID</th><th></th></tr></thead><tbody>${pays.map(p => `
    <tr><td>${who(p.uid)}</td><td>${p.plan === "yearly" ? "Yearly" : "Monthly"} · ₹${C.prices[p.plan].toLocaleString("en-IN")}<br><span class="sub">${fmt(p.created)}</span></td>
    <td><code>${esc(p.ref)}</code></td>
    <td>${p.status === "done" ? `<span class="badge done">Activated</span>` : `<button class="btn small" data-activate="${esc(p.uid)}" data-plan="${p.plan}" data-pay="${esc(p.id)}" type="button">Activate ${p.plan}</button>`}</td></tr>`).join("")}</tbody></table></div>` : "<p>No payments reported yet.</p>";

  if (tab === "customers") body = D.users.length ? `<div class="tablewrap"><table><thead><tr><th>Customer</th><th>Home</th><th>Preferences</th><th>Plan</th></tr></thead><tbody>${D.users.map(u => { const s = subOf(u.id); return `
    <tr><td>${who(u.id)}<br><span class="sub">${esc(u.city)} ${esc(u.pin)}</span><br>${waLink(u.id)}</td>
    <td>${esc(u.bhk)} · ${esc(u.area)} sq ft<br><span class="sub">${esc(u.possession)}${u.possessionBy ? " · " + esc(u.possessionBy) : ""}<br>${esc(u.purpose)}${u.society ? " · " + esc(u.society) : ""}</span></td>
    <td><span class="sub">${esc((u.rooms || []).join(", "))}<br>${esc(u.style)} · ${esc(u.budget)} · Vastu: ${esc(u.vastu || "-")}${u.source ? "<br>Heard via " + esc(u.source) : ""}${u.updates ? "<br>Wants WhatsApp updates" : ""}</span></td>
    <td>${active(s) ? `<span class="badge done">${s.plan} until ${fmt(s.until)}</span>` : `<span class="badge">Free</span>`}
     <div class="row" style="margin-top:8px"><button class="btn small ghost" data-activate="${esc(u.id)}" data-plan="monthly" type="button">+1 month</button><button class="btn small ghost" data-activate="${esc(u.id)}" data-plan="yearly" type="button">+1 year</button></div></td></tr>`; }).join("")}</tbody></table></div>` : "<p>No customers yet.</p>";

  root.innerHTML = `${store.mode === "preview" ? `<div class="msg warn"><b>Preview mode:</b> showing test data saved in this browser only.</div>` : ""}
   <h1 style="font-size:36px">Studio admin</h1>${note ? `<div class="msg ok">${esc(note)}</div>` : ""}
   <div class="tabs2" role="group" aria-label="Sections">${[["requests", "Requests"], ["payments", "Payments"], ["customers", "Customers"]].map(([k, l]) => `<button type="button" data-tab="${k}" aria-pressed="${tab === k}">${l} (${counts[k]})</button>`).join("")}
   <button class="btn small ghost" type="button" id="reload">Refresh</button></div>${body}`;
  note = "";

  root.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { tab = b.dataset.tab; draw(); });
  $("#reload").onclick = refresh;
  root.querySelectorAll("[data-status]").forEach(s => s.onchange = async () => { await store.updateRequest(s.dataset.status, { status: s.value }); note = "Status saved."; refresh(); });
  root.querySelectorAll("form.deliver").forEach(f => f.onsubmit = async e => {
    e.preventDefault(); const link = String(new FormData(f).get("link")).trim();
    if (link && !/^https:\/\//.test(link)) { alert("Please paste a full https:// link."); return; }
    await store.updateRequest(f.dataset.id, link ? { link, status: "delivered" } : { link }); note = link ? "Link saved and marked delivered." : "Link removed."; refresh();
  });
  root.querySelectorAll("[data-activate]").forEach(b => b.onclick = async () => {
    const uid = b.dataset.activate, plan = b.dataset.plan, until = nextUntil(uid, plan), u = users[uid] || {};
    if (!confirm(`Activate ${plan} plan for ${u.name || uid} until ${fmt(until)}?`)) return;
    await store.activate(uid, plan, until, b.dataset.pay || ""); note = `${plan} plan active for ${u.name || "customer"} until ${fmt(until)}.`; refresh();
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
