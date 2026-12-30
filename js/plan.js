import { createStore, shrinkImage, cleanPhone } from "./store.js?v=202612301602";
import { poolStatus, dueGrants, keepUntil, autoRenewal } from "./pool.js?v=202612301602";
import { uploadField, wireUpload } from "./upload.js?v=202612301602";

const C = window.GR_CONFIG, $ = s => document.querySelector(s), app = $("#app");
const inr = n => "₹" + Number(n).toLocaleString("en-IN");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = d => d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
const wa = text => `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(text)}`;
document.getElementById("yr").textContent = new Date().getFullYear();

/* ---------- prices & offer ---------- */
const offerOn = C.offer && new Date() <= new Date(C.offer.ends + "T23:59:59+05:30");
const pct = (was, now) => Math.round((1 - now / was) * 100);
$("#priceM").textContent = inr(C.prices.monthly);
$("#priceY").textContent = inr(C.prices.yearly);
if (offerOn) {
  const w = C.offer.was, pm = pct(w.monthly, C.prices.monthly), py = pct(w.yearly, C.prices.yearly);
  $("#wasM").textContent = inr(w.monthly); $("#wasY").textContent = inr(w.yearly);
  $("#tagM").textContent = `${pm}% OFF`; $("#tagY").textContent = `${py}% OFF · Best value`;
  $("#saveM").textContent = `You save ${inr(w.monthly - C.prices.monthly)} a month`;
  $("#saveY").textContent = `You save ${inr(w.yearly - C.prices.yearly)} a year`;
  $("#offerPill").textContent = `🎄 ${C.offer.label} · up to ${Math.max(pm, py)}% off`;
  $("#offerLine").textContent = `${C.offer.label}: festive prices until ${fmtDate(C.offer.ends)}.`;
} else {
  document.querySelectorAll(".was,.offer-tag,.save,#offerPill").forEach(e => e.classList.add("hidden"));
  $("#offerLine").textContent = "Pick the plan that suits you.";
}

let want = "";  // plan the visitor clicked on
document.querySelectorAll("[data-go]").forEach(a => a.addEventListener("click", () => { want = a.dataset.go; if (S.user) render(); }));

/* ---------- state ---------- */
const S = { store: null, user: null, data: null, kycStep: 0, kyc: {}, authTab: "signup", msg: null, editKyc: false };
const ERR = {
  "auth/email-already-in-use": "An account with this email already exists. Please sign in instead.",
  "auth/invalid-credential": "Email or password is not correct.", "auth/wrong-password": "Email or password is not correct.",
  "auth/user-not-found": "Email or password is not correct.", "auth/weak-password": "Please use a password of at least 6 characters.",
  "auth/invalid-email": "Please enter a valid email address.", "auth/popup-closed-by-user": "Google sign-in was closed before finishing.",
  "auth/too-many-requests": "Too many attempts. Please wait a few minutes and try again.",
  "auth/network-request-failed": "No internet connection. Please check and try again."
};
const errText = e => ERR[e && e.code] || (e && e.code === "permission-denied" ? null : "Something went wrong. Please try again.");
const say = (type, text) => { S.msg = { type, text }; };
const msgHtml = () => S.msg ? `<div class="msg ${S.msg.type}" role="status">${esc(S.msg.text)}</div>` : "";

async function busy(btn, fn) {
  const t = btn && btn.textContent; if (btn) { btn.disabled = true; btn.textContent = "Please wait…"; }
  try { S.msg = null; await fn(); } catch (e) { console.warn(e); if (!S.msg) say("err", errText(e) || "That was not allowed. Please refresh and try again."); render(); }
  finally { if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = t; } }
}

/* ---------- views ---------- */
// Free 3D plan journey: 1 register + KYC, 2 upload sketch, 3 get the 3D plan
// The studio admin (config adminEmails) has no KYC step: only upload and get the plan.
const isAdmin = () => !!(S.user && S.user.verified && C.adminEmails.includes(S.user.email));
function journey(n) {
  const L = ["Register & KYC", "Upload your sketch or 2D plan", "Get your 3D plan"], skip = isAdmin() ? 1 : 0;
  return `<ol class="journey${skip ? " two" : ""}" aria-label="${skip ? "Admin test plan steps" : "Free 3D plan steps"}">${L.map((l, i) => i < skip ? "" : `<li class="${i < n ? "done" : i === n ? "on" : ""}${i === 0 && n > 0 ? " locked" : ""}"${i === n ? ' aria-current="step"' : ""}${i === 0 && n > 0 ? ' aria-disabled="true" title="KYC is done. You don\'t need to fill it in again."' : ""}><b>${i < n ? "✓" : i + 1 - skip}</b>${l}</li>`).join("")}</ol>`;
}
function notReady() {
  app.innerHTML = `<h2>Online sign-up opens very soon</h2>
   <p>We are setting up accounts and payments. Meanwhile, you can still book your <b>free demo</b> on WhatsApp: send us your floor plan and a few details about your home.</p>
   <div class="row"><a class="btn" target="_blank" rel="noopener" href="${wa("Hello Griharambha, I would like my free 3D plan demo.")}">Get my free demo on WhatsApp</a></div>`;
}

const G_ICON = `<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

function authView() {
  const up = S.authTab === "signup";
  app.innerHTML = `${previewNote()}${journey(0)}<h2>${up ? "Create your free account" : "Sign in"}</h2>
   <p class="sub">${up ? "Register to get your free 3D plan demo." : "Welcome back."}</p>
   <div class="tabs2" role="group" aria-label="Account">
    <button type="button" data-tab="signup" aria-pressed="${up}">Create account</button>
    <button type="button" data-tab="signin" aria-pressed="${!up}">Sign in</button></div>
   ${msgHtml()}
   <button type="button" class="btn gbtn" id="gBtn">${G_ICON} Continue with Google</button>
   <div class="or">or with email</div>
   <form id="authForm" class="fgrid" novalidate>
    ${up ? `<label class="full">Full name<input name="name" autocomplete="name" required maxlength="80"></label>` : ""}
    <label class="full">Email<input name="email" type="email" autocomplete="email" required></label>
    <label class="full">Password<input name="pw" type="password" autocomplete="${up ? "new-password" : "current-password"}" minlength="6" required>
     ${up ? `<span class="hint">At least 6 characters</span>` : ""}</label>
    <div class="full row" style="margin-top:4px"><button class="btn" type="submit">${up ? "Create account" : "Sign in"}</button>
     ${up ? "" : `<button class="btn ghost small" type="button" id="forgot">Forgot password?</button>`}</div>
   </form>
   <p class="sub" style="font-size:13.5px;margin-top:14px">By continuing you agree to our <a href="terms.html">terms</a> and <a href="privacy.html">privacy policy</a>.</p>`;
  app.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { S.authTab = b.dataset.tab; S.msg = null; authView(); });
  $("#gBtn").onclick = e => busy(e.currentTarget, () => S.store.google());
  $("#authForm").onsubmit = e => {
    e.preventDefault(); const f = new FormData(e.target), email = String(f.get("email")).trim(), pw = String(f.get("pw"));
    if (up && String(f.get("name")).trim().length < 2) return say("err", "Please enter your full name."), authView();
    if (!/^\S+@\S+\.\S+$/.test(email)) return say("err", "Please enter a valid email address."), authView();
    busy(e.submitter, () => up ? S.store.signUp(String(f.get("name")).trim(), email, pw) : S.store.signIn(email, pw));
  };
  const fg = $("#forgot");
  if (fg) fg.onclick = e => {
    const email = String(new FormData($("#authForm")).get("email")).trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) return say("err", "Type your email above first, then press Forgot password."), authView();
    busy(e.currentTarget, async () => { await S.store.reset(email); say("ok", "If an account exists for that email, a reset link is on its way."); authView(); });
  };
}

function verifyView() {
  app.innerHTML = `${previewNote()}${journey(0)}<h2>Verify your email</h2>${msgHtml()}
   <p>We sent a link to <b>${esc(S.user.email)}</b>. Open it to confirm your email, then come back and press the button below. Check your spam folder if you don't see it.</p>
   <div class="row"><button class="btn" id="vDone">I've verified my email</button><button class="btn ghost small" id="vAgain">Send the link again</button><button class="btn ghost small" id="out">Sign out</button></div>`;
  $("#vDone").onclick = e => busy(e.currentTarget, async () => {
    const u = await S.store.refresh(); S.user = u;
    if (!u.verified) say("warn", "Not verified yet. Please open the link in the email first.");
    await load();
  });
  $("#vAgain").onclick = e => busy(e.currentTarget, async () => { await S.store.resendVerify(); say("ok", "Sent again. Please check your inbox."); verifyView(); });
  $("#out").onclick = () => S.store.signOut();
}

/* ---------- KYC wizard ---------- */
const CITIES = ["Kalyan", "Dombivli", "Thane", "Ulhasnagar", "Ambernath", "Badlapur", "Bhiwandi", "Mumbai", "Navi Mumbai", "Pune", "Other"];
const chips = (name, opts, type = "radio") => `<div class="chips">${opts.map(o => `<label><input type="${type}" name="${name}" value="${esc(o)}"> ${esc(o)}</label>`).join("")}</div>`;
const STEPS = [
  { title: "About you", html: () => `
    <label>Full name<input name="name" autocomplete="name" maxlength="80" required></label>
    <label>Mobile number<input name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="10-digit mobile" required>
     <span class="hint">One free demo per mobile number</span></label>
    <label class="check full"><input type="checkbox" name="whatsapp" checked> This number is on WhatsApp (we share your 3D plan there)</label>
    <label>Email<input name="email" type="email" readonly></label>
    <label>City<select name="city" required><option value="">Choose your city</option>${CITIES.map(c => `<option>${c}</option>`).join("")}</select></label>
    <label>PIN code<input name="pin" inputmode="numeric" maxlength="6" placeholder="421301" required></label>`,
    check: d => !d.name || d.name.trim().length < 2 ? "Please enter your full name." :
      !/^[6-9]\d{9}$/.test(d.phone) ? "Please enter a valid 10-digit Indian mobile number." :
      !d.city ? "Please choose your city." : !/^[1-9]\d{5}$/.test(d.pin) ? "Please enter a valid 6-digit PIN code." : "" },
  { title: "Your home", html: () => `
    <fieldset class="full"><legend>Home type</legend>${chips("bhk", ["1 BHK", "2 BHK", "3 BHK", "4+ BHK / Duplex", "Villa / Bungalow", "Office / Shop"])}</fieldset>
    <label>Carpet area (sq ft)<input name="area" type="number" inputmode="numeric" min="100" max="20000" placeholder="e.g. 750" required></label>
    <label>Society or project name<input name="society" maxlength="80" placeholder="Optional"></label>
    <fieldset class="full"><legend>Purpose</legend>${chips("purpose", ["Moving in", "Renovating", "Renting out", "Just exploring"])}</fieldset>
    <fieldset class="full"><legend>Possession status</legend>${chips("possession", ["Ready to move", "Under construction", "Already living there"])}</fieldset>
    <label class="full">Expected possession (if under construction)<input name="possessionBy" type="month"></label>`,
    check: d => !d.bhk ? "Please choose your home type." : !(d.area >= 100 && d.area <= 20000) ? "Please enter the carpet area in sq ft (100 to 20,000)." :
      !d.purpose ? "Please choose a purpose." : !d.possession ? "Please choose the possession status." : "" },
  { title: "Your design", html: () => `
    <fieldset class="full"><legend>Rooms to design <span class="hint">(choose all that apply)</span></legend>${chips("rooms", ["Full home", "Living room", "Kitchen", "Bedrooms", "Wardrobes", "Bathrooms", "Mandir", "Balcony", "Study / Office"], "checkbox")}</fieldset>
    <fieldset class="full"><legend>Style you like</legend>${chips("style", ["Modern", "Contemporary Indian", "Minimal", "Classic / Luxury", "Japandi", "Not sure yet"])}</fieldset>
    <fieldset class="full"><legend>Interior budget</legend>${chips("budget", ["Under ₹3 lakh", "₹3–6 lakh", "₹6–10 lakh", "₹10–15 lakh", "₹15 lakh+", "Not decided"])}</fieldset>
    <fieldset class="full"><legend>Follow Vastu?</legend>${chips("vastu", ["Yes", "No", "Not sure"])}</fieldset>`,
    check: d => !d.rooms.length ? "Please choose at least one room." : !d.style ? "Please choose a style." : !d.budget ? "Please choose a budget range." : "" },
  { title: "Confirm", html: () => `
    <fieldset class="full"><legend>Would you like Griharambha to design and do your full home interior?</legend>${chips("wantsStudio", ["Yes, I'm interested", "Maybe later", "No, only the 3D plan"])}</fieldset>
    <label class="full">How did you hear about us?<select name="source"><option value="">Choose (optional)</option><option>Google search</option><option>Instagram</option><option>Facebook</option><option>WhatsApp</option><option>Friend or family</option><option>Builder or society</option><option>Other</option></select></label>
    <label class="check full"><input type="checkbox" name="consent" required> I confirm these details are correct, and I agree to the <a href="terms.html" target="_blank">terms</a> and <a href="privacy.html" target="_blank">privacy policy</a>. Griharambha may use them to prepare my 3D plan and contact me about it.</label>
    <label class="check full"><input type="checkbox" name="updates"> Send me design tips and offers on WhatsApp (optional, stop anytime)</label>`,
    check: d => !d.wantsStudio ? "Please tell us if you'd like our full interior service." : !d.consent ? "Please tick the box to agree before continuing." : "" }
];

function readStep(form) {
  const f = new FormData(form), d = { ...S.kyc };
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === "checkbox" && el.closest(".chips")) d[el.name] = f.getAll(el.name);
    else if (el.type === "checkbox") d[el.name] = el.checked;
    else if (el.type === "radio") d[el.name] = f.get(el.name) || "";
    else d[el.name] = String(f.get(el.name) || "").trim();
  }
  if ("phone" in d) d.phone = cleanPhone(d.phone);
  if ("area" in d) d.area = Number(d.area) || 0;
  return d;
}
function fillStep(form) {
  for (const el of form.elements) {
    const v = S.kyc[el.name]; if (!el.name || v === undefined) continue;
    if (el.type === "radio") el.checked = el.value === v;
    else if (el.type === "checkbox" && el.closest(".chips")) el.checked = (v || []).includes(el.value);
    else if (el.type === "checkbox") el.checked = !!v;
    else el.value = v;
  }
}
function kycView() {
  const i = S.kycStep, st = STEPS[i];
  S.kyc.email = S.user.email; if (!S.kyc.name) S.kyc.name = S.user.name;
  app.innerHTML = `${previewNote()}${S.editKyc ? "" : journey(0)}<div class="wizard-head" aria-hidden="true">${STEPS.map((_, k) => `<span class="${k <= i ? "on" : ""}"></span>`).join("")}</div>
   <p class="sub" style="margin:0">Step ${i + 1} of ${STEPS.length} · KYC</p><h2>${st.title}</h2>${msgHtml()}
   <form id="kyc" class="fgrid" novalidate>${st.html()}
    <div class="full row">${i ? `<button class="btn ghost" type="button" id="back">Back</button>` : ""}
     <button class="btn" type="submit">${i === STEPS.length - 1 ? (S.editKyc ? "Save changes" : "Submit KYC") : "Continue"}</button>
     ${S.editKyc ? `<button class="btn ghost small" type="button" id="cancelKyc">Cancel</button>` : ""}</div></form>`;
  const form = $("#kyc"); fillStep(form);
  const back = $("#back"); if (back) back.onclick = () => { S.kyc = readStep(form); S.kycStep--; S.msg = null; kycView(); };
  const cancel = $("#cancelKyc"); if (cancel) cancel.onclick = () => { S.editKyc = false; S.msg = null; render(); };
  form.onsubmit = e => {
    e.preventDefault(); const d = readStep(form), problem = st.check(d); S.kyc = d;
    if (problem) { say("err", problem); kycView(); return; }
    S.msg = null;
    if (i < STEPS.length - 1) { S.kycStep++; kycView(); app.scrollIntoView({ block: "start" }); return; }
    busy(e.submitter, async () => {
      const keep = ["name", "phone", "whatsapp", "email", "city", "pin", "bhk", "area", "purpose", "possession", "possessionBy", "society", "rooms", "style", "budget", "vastu", "source", "consent", "updates", "wantsStudio"];
      const data = Object.fromEntries(keep.map(k => [k, d[k] ?? (k === "rooms" ? [] : typeof d[k] === "boolean" ? false : "")]));
      data.whatsapp = !!d.whatsapp; data.updates = !!d.updates; data.consent = !!d.consent;
      try { await S.store.saveKyc(S.user.uid, data, !S.data.profile); }
      catch (err) { if (err.code === "permission-denied") { say("err", "This mobile number is already registered with another account. Please sign in with that account, or WhatsApp us for help."); S.kycStep = 0; kycView(); return; } throw err; }
      const wasEdit = S.editKyc; S.editKyc = false; S.jump = !wasEdit;
      say("ok", wasEdit ? "Your details are saved." : "KYC complete. Now upload your sketch or 2D plan."); await load();
    });
  };
}

/* ---------- dashboard ---------- */
function planState() {
  const st = poolStatus(S.data.sub, S.data.pool, C);
  return { ...st, demoUsed: !!S.data.demo, keep: keepUntil(S.data.sub, S.data.requests, C) };
}
function requestForm(kind) {
  const p = S.data.profile || adminProfile();
  return `<form id="reqForm" class="fgrid" data-kind="${kind}" novalidate>
   <label class="full">Name this plan<input name="title" maxlength="120" value="${esc(`${p.bhk} · ${p.society || p.city}`)}" required></label>
   <div class="full"><span class="flabel">Your sketch or 2D floor plan</span> <span class="hint">Required. Any image works: a photo of a hand sketch, the builder's brochure plan, a scan or a screenshot (JPG, PNG, WEBP…). Write the room sizes on it if you can. Got a PDF? Take a screenshot of the plan page.</span>
    ${uploadField()}</div>
   <label class="full">Address or flat details <span class="hint">Optional</span><input name="home" maxlength="300" placeholder="e.g. Flat 2402, C wing"></label>
   <label class="full">Anything we should know?<textarea name="notes" maxlength="2000" placeholder="Rooms to focus on, furniture you already have, colours you like…"></textarea></label>
   <div class="full row"><button class="btn go" type="submit" id="goBtn" disabled aria-describedby="goHint">Create my 3D plan</button>
    <span class="sub" id="goHint">Upload your sketch or 2D plan first.</span></div></form>`;
}
function payBox(plan) {
  const price = inr(C.prices[plan]), link = C.payLinks[plan], label = plan === "monthly" ? "Monthly" : "Yearly";
  const what = plan === "monthly" ? `${C.plans.monthly.perMonth} models for 1 month` : `${C.plans.yearly.perMonth} models every month for 12 months`;
  const renewNote = `<p class="msg warn" style="font-size:14px"><b>Renews automatically</b> every ${plan === "monthly" ? "month" : "year"} at ${price} until you cancel. Cancel anytime in My account, at least ${C.cancelNoticeHours} hours before your plan's end date, to stop the next renewal. <a href="readme.html">Rules 29–34</a></p>`;
  if (!link) return `<div class="panel" style="background:var(--bg)"><h3>${label} plan · ${price}</h3>
    <p class="sub">${what}. Unused models carry forward, up to ${C.plans[plan].cap}.</p>${renewNote}
    <p>Online payment opens very soon. To subscribe today, message us on WhatsApp and we'll send a secure payment link.</p>
    <a class="btn" target="_blank" rel="noopener" href="${wa(`Hello Griharambha, I'd like the ${label} 3D plan subscription (${price}). My registered email: ${S.user.email}`)}">Subscribe on WhatsApp</a></div>`;
  return `<div class="panel" style="background:var(--bg)"><h3>${label} plan · ${price}</h3>
    <p class="sub">${what}. Unused models carry forward, up to ${C.plans[plan].cap}.</p>${renewNote}
    <ol><li>Pay securely on Razorpay (UPI, cards, netbanking). Use your registered email <b>${esc(S.user.email)}</b>.</li>
    <li>Come back and enter the payment ID from your receipt (it starts with <code>pay_</code> or <code>sub_</code>).</li>
    <li>We activate your plan within a few working hours and confirm on WhatsApp.</li></ol>
    <div class="row"><a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Pay ${price}</a></div>
    <form class="paid row" data-plan="${plan}" novalidate><input name="ref" placeholder="Payment ID, e.g. pay_ABC123" maxlength="80" style="flex:1 1 220px">
     <button class="btn ghost" type="submit">I've paid</button></form></div>`;
}
function choosePlan(title, text) {
  return `<h3>${title}</h3><p>${text}</p>
    <div class="tabs2" role="group" aria-label="Plan"><button type="button" data-plan="monthly" aria-pressed="${want !== "yearly"}">Monthly ${inr(C.prices.monthly)}</button>
    <button type="button" data-plan="yearly" aria-pressed="${want === "yearly"}">Yearly ${inr(C.prices.yearly)}</button></div>
    ${payBox(want === "yearly" ? "yearly" : "monthly")}`;
}
// Auto-renewal box for an active paid plan (readme rules 29-34)
function renewBox(ps) {
  const ar = autoRenewal(S.data.sub, S.data.renewal, C);
  if (!ar || !ar.active) return "";
  const period = ps.plan === "yearly" ? "year" : "month", price = inr(C.prices[ps.plan] || 0), when = d => fmtDate(d) + ", " + new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  if (ar.on) return `<div class="panel renew"><h3>Auto-renewal is on</h3>
    <p>Your ${ps.plan} plan renews on <b>${fmtDate(ar.until)}</b> for ${price}. To stop it, cancel before <b>${when(ar.deadline)}</b> (48 hours before the end date).</p>
    ${ar.late ? `<div class="msg warn">Your plan ends in less than 48 hours, so your bank may already charge the next ${period} in full (not refundable). If you cancel now, auto-renewal stops after that ${period}.</div>` : ""}
    <button class="btn ghost small" type="button" id="cancelRenew">Cancel auto-renewal</button>
    <p class="sub" style="margin:10px 0 0">Cancelling doesn't end your plan early: you keep every benefit until ${fmtDate(ar.until)}. <a href="readme.html">Plan rules 29–34</a></p></div>`;
  return `<div class="panel renew"><h3>Auto-renewal is off</h3>
    <p>You cancelled on ${when(ar.cancelledAt)}. ${ar.inTime
      ? `Your plan stays active with all its benefits until <b>${fmtDate(ar.until)}</b>, then ends without renewing.`
      : `That was less than 48 hours before your plan's end date, so your bank may still charge the next ${period} (${price}, not refundable). If it does, you get that full ${period}'s plan, and nothing renews after it.`}</p>
    <button class="btn ghost small" type="button" id="resumeRenew">Turn auto-renewal back on</button></div>`;
}

/* ---------- live 3D plan: loading bar, then the 3D preview (cloud engine, Read me rule 26) ---------- */
const LIVE = ["new", "working", "queued", "returned"];
const STUDIO = !C.engine || C.engine.mode !== "cloud";
const STAGE = {   // [from %, to %, typical seconds, words]
  saving: [0, 4, 2, "Saving your sketch…"], starting: [4, 10, 6, "Starting the 3D engine…"],
  reading: [10, 55, 55, "Claude is reading your sketch: rooms, sizes, doors and windows…"],
  checking: [55, 88, 45, "Checking every room against your sketch…"], building: [88, 97, 6, "Building your 3D home…"]
};
if (STUDIO) { STAGE.reading[2] = 300; STAGE.checking[2] = 240; STAGE.building[2] = 20; }   // Claude on the studio laptop is slower
function readyHtml(r, head) {
  const mid = r.engine && r.engine.modelId, src = r.link || (mid ? "view.html?m=" + mid : "");
  if (!src) return `<div class="msg ok">${esc(head)}</div>`;
  const u = src + (src.includes("?") ? "&" : "?") + "embed=1" + (new URLSearchParams(location.search).has("preview") ? "&preview=1" : "");
  return `<div class="ready"><div class="msg ok"><b>${esc(head)}</b> Drag to look around, or open it full screen to walk through your home.</div>
    <div class="preview"><iframe src="${esc(u)}" title="Your 3D plan" loading="lazy" allowfullscreen></iframe></div>
    <div class="row" style="margin-top:10px"><a class="btn" href="${esc(src)}" target="_blank" rel="noopener">Open full screen</a>
     <span class="sub"><b>AI draft:</b> made by Claude from your sketch. Sizes can be off by up to 6 inches; our team may send an improved version. <a href="readme.html">Rule 26</a></span></div></div>`;
}
function startLive(el) {
  const rid = el.dataset.rid; let stage = "saving", since = performance.now(), shown = 0, done = false, raf = 0, waitNote = false, queued = false;
  const paint = (head, pct, extra = "") => {
    el.innerHTML = `<div class="lv-head"><b>${esc(head)}</b><span>${Math.floor(pct)}%</span></div>
      <div class="lv-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.floor(pct)}" aria-label="Making your 3D plan"><i style="width:${pct}%"></i></div>${extra}`;
  };
  const frame = () => {
    if (done) return;
    const [a, b, sec, words] = STAGE[stage] || STAGE.starting, t = (performance.now() - since) / 1000;
    const target = a + (b - a) * (1 - Math.exp(-t / (sec / 2.2)));
    shown = Math.max(shown, shown + (target - shown) * 0.05);           // glide, never jump or go back
    if (STUDIO && queued) {          // waiting for the studio engine's next round (Read me rule 26)
      shown = Math.max(shown, 4);
      const late = (performance.now() - since) / 1000 > 180;
      paint("Your sketch is in our studio queue", shown, `<p class="sub lv-note">${late
        ? `Our 3D engine is busy or offline right now (for example at night). It will start on your sketch as soon as it's free, at the latest within ${C.engine.every} minutes between ${esc(C.engine.hours)}. Your 3D plan will be saved in your account, so you can close this page and come back later.`
        : "Our 3D engine usually starts on your sketch within a minute, then builds your plan in 3 to 10 minutes. Keep this page open to watch it being built, or come back later: your 3D plan will be saved in your account."}</p>`);
      raf = requestAnimationFrame(frame); return;
    }
    const slow = !STUDIO && !waitNote && stage === "starting" && t > 90;
    if (slow) waitNote = true;
    paint(words, shown, `<p class="sub lv-note">${waitNote ? "Our 3D engine is busy right now. Keep this page open, or come back later: your plan will be saved in your account and we'll message you on WhatsApp." : STUDIO ? "Usually about 10 minutes from here. You can keep this page open." : "Usually 1 to 3 minutes. You can keep this page open."}</p>`);
    raf = requestAnimationFrame(frame);
  };
  const finish = r => {
    done = true; cancelAnimationFrame(raf);
    const t0 = performance.now(), from = shown;
    const end = () => { const k = Math.min(1, (performance.now() - t0) / 700); paint("Your 3D plan is ready!", from + (100 - from) * k);
      if (k < 1) requestAnimationFrame(end); else { S.live = rid; load(); } };
    end();
  };
  const stop = S.store.watchRequest(rid, r => {
    if (r === undefined) return;                                     // connection hiccup: keep waiting
    if (!r) { stage = "saving"; return; }
    if (r.status === "delivered" && r.engine && r.engine.modelId) { stop && stop(); S.unwatch = null; return finish(r); }
    if (r.status === "returned") {
      stop && stop(); S.unwatch = null; done = true; cancelAnimationFrame(raf);
      const unread = r.engine && r.engine.state === "unreadable";
      el.innerHTML = `<div class="msg err"><b>${unread ? "We couldn't read this image as a floor plan." : "Something went wrong while making your 3D plan."}</b>
        ${r.engine && r.engine.reason && unread ? `<br>${esc(r.engine.reason)}` : ""}<br>${r.kind === "test" ? "Admin test: try again with another image as many times as you like." : r.kind === "demo" ? "This didn't use up your free demo. Please try again with a clearer photo or screenshot of your plan, with the room sizes written on it." : "The model has been given back to your pool. Please try again with a clearer image."}</div>
        ${r.kind === "demo" ? `<button class="btn" type="button" id="retryDemo">Try another image</button>` : `<button class="btn" type="button" id="retryPlan">Try another image</button>`}`;
      const rd = $("#retryDemo"); if (rd) rd.onclick = () => busy(rd, async () => { await S.store.retryDemo(S.user.uid); S.live = ""; S.jump = true; await load(); });
      const rp = $("#retryPlan"); if (rp) rp.onclick = () => { S.live = ""; S.jump = true; load(); };
      return;
    }
    if (r.status === "queued") {
      stop && stop(); S.unwatch = null; done = true; cancelAnimationFrame(raf);
      el.innerHTML = `<div class="msg ok"><b>Your sketch is in the queue.</b> Lots of plans are being made right now. We'll finish your 3D plan within a few hours, save it in your account, and message you on WhatsApp.</div>`;
      return;
    }
    queued = r.status === "new" && !r.engine;
    const st = r.engine ? (r.engine.stage || "starting") : "starting";
    if (st !== stage && STAGE[st]) { stage = st; since = performance.now(); }
  });
  S.unwatch = stop;
  raf = requestAnimationFrame(frame);
}

function adminProfile() { return { name: S.user.name || "Griharambha admin", bhk: "Test plan", city: new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short" }) }; }
function adminView() {
  const form = `<h3>Upload your sketch or 2D plan</h3><p><b>Admin test mode:</b> unlimited free 3D plans on this account. They don't use a pool or the free demo, and customers never see them.</p>${requestForm("test")}`;
  const live = S.data.requests.find(r => r.id === S.live);
  let action = `${journey(1)}${form}`;
  if (live) action = live.status === "delivered" ? `${journey(3)}${readyHtml(live, "Your 3D plan is ready!")}<div style="margin-top:28px">${form.replace("Upload your sketch or 2D plan", "Try another sketch")}</div>`
    : `${journey(2)}<div id="live" class="live" data-rid="${esc(live.id)}" aria-live="polite"></div>`;
  return action;
}

function dashView() {
  if (S.unwatch) { S.unwatch(); S.unwatch = null; }
  const admin = isAdmin() && !S.data.profile;
  const p = S.data.profile || adminProfile(), ps = planState(), first = (p.name || "").split(" ")[0];
  const planName = ps.plan === "yearly" ? "Yearly" : "Monthly";
  const planLabel = ps.state === "active" ? `${planName} · until ${fmtDate(ps.until)}` : ps.state === "none" ? "Free" : `${planName} · ended ${fmtDate(ps.until)}`;
  const poolLabel = ps.state === "none" ? "—" : ps.state === "lapsed" ? "0 (expired)" : ps.state === "grace" ? `${ps.credits} (frozen)` : String(ps.credits);
  const nextLabel = ps.state === "active" && ps.next ? `+${ps.next.n} on ${fmtDate(ps.next.at)}` : "—";
  let action = "";
  if (!ps.demoUsed && want !== "monthly" && want !== "yearly")
    action = `${journey(1)}<h3>Upload your sketch or 2D plan</h3><p>Upload your home's sketch or floor plan and we'll build your first interactive 3D plan free.</p>${requestForm("demo")}
      ${ps.state === "active" && ps.usable ? `<p class="sub" style="margin-top:14px">Your plan's ${ps.usable} models stay safe in your pool for later.</p>` : ""}`;
  else if (ps.state === "active" && ps.usable > 0)
    action = `<h3>Request a 3D model</h3><p>You have <b>${ps.usable}</b> model${ps.usable === 1 ? "" : "s"} in your pool. Each request uses one.</p>${requestForm("plan")}
      <details style="margin-top:22px"><summary>Renew or extend your plan</summary>${choosePlan("Renew early", `Renewing before ${fmtDate(ps.until)} keeps every unused model. The new period starts when the current one ends.`)}</details>`;
  else if (ps.state === "active")
    action = `<div class="msg warn">Your pool is empty.${ps.next ? ` ${ps.next.n} new models arrive on ${fmtDate(ps.next.at)}.` : ""}</div>
      ${choosePlan("Need more now?", "Renew or extend your plan to add more models.")}`;
  else if (ps.state === "grace")
    action = `<div class="msg warn">Your ${planName.toLowerCase()} plan ended on <b>${fmtDate(ps.until)}</b>. Your <b>${ps.credits}</b> unused models are frozen. <b>Renew by ${fmtDate(ps.graceEnd)}</b> to keep them, or they will be lost.</div>
      ${choosePlan("Renew your plan", "Pick a plan to unfreeze your pool and add new models.")}`;
  else if (ps.state === "lapsed")
    action = `<div class="msg warn">Your plan ended on ${fmtDate(ps.until)} and the renewal window closed on ${fmtDate(ps.graceEnd)}, so the unused models expired.</div>
      ${choosePlan("Start a new plan", "Subscribe again to get a fresh pool of models.")}`;
  else
    action = choosePlan(ps.demoUsed ? "Want more 3D plans?" : "Subscribe", `${ps.demoUsed ? "Your free demo is used. " : ""}Monthly: <b>${C.plans.monthly.perMonth} models</b>. Yearly: <b>${C.plans.yearly.perMonth} models every month</b>. Unused models carry forward: up to ${C.plans.monthly.cap} on monthly, ${C.plans.yearly.cap} on yearly.`)
      + (!ps.demoUsed ? `<p class="sub" style="margin-top:14px">Not ready yet? <a href="#app" id="useDemo">Use your free demo first</a>.</p>` : "");
  const demoReq = S.data.requests.find(r => r.kind === "demo" && r.status !== "deleted");
  const liveReq = S.data.requests.find(r => r.id === S.live) || (demoReq && LIVE.includes(demoReq.status) ? demoReq : null);
  const demoBanner = liveReq && liveReq.kind === "demo" ? "" : !demoReq ? "" : demoReq.status === "delivered"
    ? `${journey(3)}${readyHtml(demoReq, "Your free 3D plan is ready!")}`
    : `${journey(2)}<div class="msg ok">We've received your sketch. Your free 3D plan is being prepared, and we'll message you on WhatsApp when it's ready.</div>`;
  if (ps.state === "none" || !ps.usable) action = demoBanner + action;
  if (admin) action = adminView();
  else if (liveReq) action = (liveReq.status === "delivered" ? `${journey(3)}${readyHtml(liveReq, liveReq.kind === "demo" ? "Your free 3D plan is ready!" : "Your 3D plan is ready!")}`
    : `${journey(2)}<div id="live" class="live" data-rid="${esc(liveReq.id)}" aria-live="polite"></div>`) + (liveReq.kind === "demo" ? "" : action);
  const reqs = S.data.requests.filter(r => r.status !== "deleted").map(r => `<tr><td>${esc(r.title)}<br><span class="sub" style="font-size:13px">${r.kind === "demo" ? "Free demo" : r.kind === "test" ? "Admin test" : "Plan"} · ${fmtDate(r.created)}</span></td>
    <td><span class="badge ${r.status === "delivered" ? "done" : r.status === "new" ? "new" : ""}">${r.status === "new" ? "Received" : r.status === "working" ? "In progress" : r.status === "delivered" ? "Delivered" : esc(r.status)}</span></td>
    <td>${r.link ? `<a href="${esc(r.link)}" target="_blank" rel="noopener">Open 3D plan</a>` : "—"}</td></tr>`).join("");
  const jn = [1, 2, 3].find(n => action.includes(journey(n))), step2 = !!jn;
  app.innerHTML = step2 ? `${previewNote()}${action.replace(journey(jn), journey(jn) + msgHtml())}<p class="sub" style="margin-top:18px">Signed in as ${esc(p.name)} · <button class="linkish" type="button" id="showAcct">My plan details</button></p><div id="acctMore" hidden>` +
   `<div class="stats"><div><b>${planLabel}</b><span>Your plan</span></div>
    <div><b>${poolLabel}</b><span>Models in your pool${ps.cap ? ` (max ${ps.cap})` : ""}</span></div>
    <div><b>${nextLabel}</b><span>Next monthly top-up</span></div>
    <div><b>${ps.demoUsed ? "Used" : "Available"}</b><span>Free demo</span></div></div>${renewBox(ps)}</div>
   ${reqs ? `<h3 style="margin-top:30px">Your 3D models</h3><div class="tablewrap"><table><thead><tr><th>Plan</th><th>Status</th><th>3D model</th></tr></thead><tbody>${reqs}</tbody></table></div>` : ""}
   <div class="row" style="margin-top:26px">${admin ? "" : `<button class="btn ghost small" id="editKyc">Edit my details</button>`}<button class="btn ghost small" id="out">Sign out</button></div>`
  : `${previewNote()}<h2>Namaste, ${esc(first)}</h2>${msgHtml()}
   <div class="stats"><div><b>${planLabel}</b><span>Your plan</span></div>
    <div><b>${poolLabel}</b><span>Models in your pool${ps.cap ? ` (max ${ps.cap})` : ""}</span></div>
    <div><b>${nextLabel}</b><span>Next monthly top-up</span></div>
    <div><b>${ps.demoUsed ? "Used" : "Available"}</b><span>Free demo</span></div></div>
   ${renewBox(ps)}
   ${action}
   ${reqs ? `<h3 style="margin-top:30px">Your 3D models</h3><div class="tablewrap"><table><thead><tr><th>Plan</th><th>Status</th><th>3D model</th></tr></thead><tbody>${reqs}</tbody></table></div>
     ${ps.keep ? `<p class="sub" style="font-size:14px;margin-top:10px">Your models are saved until <b>${fmtDate(ps.keep)}</b>${ps.state === "none" ? "" : ` (${C.keepYears} years after your plan ends; renewing resets this)`}. <a href="readme.html">Plan rules</a></p>` : ""}` : ""}
   <div class="row" style="margin-top:26px">${admin ? "" : `<button class="btn ghost small" id="editKyc">Edit my details</button>`}<button class="btn ghost small" id="out">Sign out</button></div>`;

  app.querySelectorAll("button[data-plan]").forEach(b => b.onclick = () => { want = b.dataset.plan; S.msg = null; dashView(); });
  const cr = $("#cancelRenew");
  if (cr) cr.onclick = () => {
    const ar = autoRenewal(S.data.sub, S.data.renewal, C), late = ar.late;
    if (!confirm(`Cancel auto-renewal?\n\nYour plan stays active with all its benefits until ${fmtDate(ar.until)}, then ends.` +
      (late ? `\n\nIt's less than 48 hours before the end date, so your bank may still charge the next ${ps.plan === "yearly" ? "year" : "month"} in full, with no refund.` : "") +
      `\n\nAlso cancel the mandate in your UPI app or bank if you set one up there.`)) return;
    busy(cr, async () => { await S.store.setAutoRenew(S.user.uid, false, S.data.sub); say("ok", "Auto-renewal is cancelled. Your plan stays active until " + fmtDate(ar.until) + "."); await load(); });
  };
  const rr = $("#resumeRenew");
  if (rr) rr.onclick = () => busy(rr, async () => { await S.store.setAutoRenew(S.user.uid, true, S.data.sub); say("ok", "Auto-renewal is back on."); await load(); });
  const ud = $("#useDemo"); if (ud) ud.onclick = e => { e.preventDefault(); want = "demo"; dashView(); };
  $("#out").onclick = () => S.store.signOut();
  if ($("#editKyc")) $("#editKyc").onclick = () => { S.kyc = { ...p }; S.kycStep = 0; S.editKyc = true; S.msg = null; kycView(); };
  const pf = app.querySelector("form.paid");
  if (pf) pf.onsubmit = e => {
    e.preventDefault(); const ref = String(new FormData(pf).get("ref")).trim();
    if (!/^(pay|sub)_[A-Za-z0-9]{6,40}$/.test(ref)) { say("err", "Please paste the payment or subscription ID from your Razorpay receipt. It starts with pay_ or sub_."); dashView(); return; }
    busy(e.submitter, async () => { await S.store.payment(S.user.uid, S.user.email, pf.dataset.plan, ref);
      say("ok", "Thank you! We'll check the payment and activate your plan within a few working hours."); dashView(); });
  };
  const lv = $("#live");
  if (lv) { startLive(lv); requestAnimationFrame(() => lv.scrollIntoView({ block: "center", behavior: "smooth" })); }
  const sa = $("#showAcct"); if (sa) sa.onclick = () => { const m = $("#acctMore"); m.hidden = !m.hidden; };
  const rf = $("#reqForm");
  let up = null;
  if (rf) {
    const go = $("#goBtn"), hint = $("#goHint");
    up = wireUpload(rf, C, t => { if (t) { say("err", t); const old = rf.querySelector(".msg.err.up-msg"); if (old) old.remove(); rf.insertAdjacentHTML("afterbegin", `<div class="msg err up-msg full" role="alert">${esc(t)}</div>`); } },
      () => { go.disabled = false; go.classList.add("ready"); hint.textContent = "Ready! Press to send your plan."; const m = rf.querySelector(".up-msg"); if (m) m.remove(); S.msg = null; });
    if (S.jump) { S.jump = false; requestAnimationFrame(() => app.scrollIntoView({ block: "start", behavior: "smooth" })); }
  }
  if (rf) rf.onsubmit = e => {
    e.preventDefault(); const f = new FormData(rf), file = up && up.file(), kind = rf.dataset.kind;
    const title = String(f.get("title")).trim();
    if (!title) { say("err", "Please give this plan a name."); dashView(); return; }
    if (!file || !file.size) { say("err", "Please upload your sketch or 2D floor plan image first."); dashView(); return; }
    if (file.type && !file.type.startsWith("image/")) { say("err", "Please upload an image (JPG, PNG, WEBP…). For a PDF, take a screenshot of the plan page."); dashView(); return; }
    busy(e.submitter, async () => {
      let img;
      try { img = await shrinkImage(file); }
      catch { say("err", "We couldn't read this image. iPhone HEIC photos aren't supported yet: please upload a JPG or PNG, or a screenshot of the plan."); dashView(); return; }
      S.live = await S.store.request(S.user.uid, kind, { title, home: String(f.get("home")).trim(), notes: String(f.get("notes")).trim() }, img);
      want = ""; S.msg = null;
      await load();
    });
  };
}

function previewNote() {
  return S.store && S.store.mode === "preview" ? `<div class="msg warn"><b>Preview mode:</b> Firebase is not connected yet, so accounts and requests are saved only in this browser for testing. Email verification is simulated.</div>` : "";
}

/* ---------- flow ---------- */
async function load() {
  if (!S.user) return render();
  try {
    S.data = await S.store.state(S.user.uid);
    const due = dueGrants(S.data.sub, S.data.pool, C);       // add this month's top-ups to the pool
    if (due.length) { await S.store.claim(S.user.uid, due); S.data = await S.store.state(S.user.uid); }
  }
  catch (e) { console.warn(e); S.data = { failed: true, profile: null, sub: null, demo: null, pool: null, requests: [] }; }
  if (S.data.profile && !S.editKyc) S.kyc = { ...S.data.profile };
  render();
}
function render() {
  if (!S.store) return notReady();
  if (!S.user) return authView();
  if (!S.user.verified) return verifyView();
  if (!S.data) { app.innerHTML = "<p>Loading your account…</p>"; return; }
  // never show the KYC form again just because the account didn't load (KYC is asked only once)
  if (S.data.failed) { app.innerHTML = `<div class="msg err">We couldn't load your account. Please check your internet connection and try again.</div><div class="row"><button class="btn" type="button" id="reload">Try again</button></div>`;
    $("#reload").onclick = () => { S.data = null; render(); load(); }; return; }
  if ((!S.data.profile && !isAdmin()) || S.editKyc) return kycView();
  dashView();
}

(async () => {
  try { S.store = await createStore(C); } catch (e) { console.warn(e); S.store = null; }
  if (!S.store) return notReady();
  S.store.onUser(async u => {
    const was = S.user && S.user.uid; S.user = u;
    if (!u) { S.data = null; S.kyc = {}; S.kycStep = 0; S.editKyc = false; return render(); }
    if (was !== u.uid) { S.data = null; S.kycStep = 0; render(); }
    if (was !== u.uid) S.jump = true;
    if (u.verified) await load(); else render();
  });
})();
