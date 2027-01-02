import { createStore, shrinkImage, cleanPhone } from "./store.js?v=202701021804";
import { poolStatus, dueGrants, keepUntil, autoRenewal } from "./pool.js?v=202701021804";
import { uploadField, wireUpload } from "./upload.js?v=202701021804";
import { readPending, pendingFile, clearPending } from "./pending.js?v=202701021804";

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

// ?go=monthly|yearly opens that plan; ?go=premium comes from the 3D viewer's Premium paywall (Read me rule 43)
const GO = new URLSearchParams(location.search).get("go"), fromPaywall = GO === "premium";
let want = GO === "monthly" || GO === "yearly" ? GO : fromPaywall ? "yearly" : "";  // plan the visitor clicked on
document.querySelectorAll("[data-go]").forEach(a => a.addEventListener("click", () => { want = a.dataset.go; if (S.user) render(); }));

/* ---------- state ---------- */
const S = { store: null, user: null, data: null, kycStep: 0, kyc: {}, authTab: "signup", msg: null, editKyc: false };
const ERR = {
  "auth/email-already-in-use": "An account with this email already exists. Please sign in instead.",
  "auth/invalid-credential": "Email or password is not correct.", "auth/wrong-password": "Email or password is not correct.",
  "auth/user-not-found": "Email or password is not correct.", "auth/weak-password": "Please use a password of at least 6 characters.",
  "auth/invalid-email": "Please enter a valid email address.", "auth/popup-closed-by-user": "Google sign-in was closed before finishing.",
  "auth/too-many-requests": "Too many attempts. Please wait a few minutes and try again.",
  "auth/network-request-failed": "No internet connection. Please check and try again.",
  // mobile number OTP (Read me rule 45)
  "auth/credential-already-in-use": "This mobile number is already verified on another account. Please sign in with that account, or WhatsApp us on 9167236874 for help.",
  "auth/account-exists-with-different-credential": "This mobile number is already verified on another account. Please sign in with that account, or WhatsApp us on 9167236874 for help.",
  "auth/provider-already-linked": "This account already has a verified mobile number. WhatsApp us on 9167236874 if you need to change it.",
  "auth/invalid-verification-code": "That code is not right. Please check the SMS and try again.",
  "auth/missing-verification-code": "Please enter the 6-digit code from the SMS.",
  "auth/code-expired": "That code has expired. Press Resend code to get a new one.",
  "auth/session-expired": "That code has expired. Press Resend code to get a new one.",
  "auth/missing-verification-id": "Please press Get OTP first.",
  "auth/invalid-phone-number": "Please enter a valid 10-digit Indian mobile number.",
  "auth/captcha-check-failed": "The security check didn't finish. Please refresh the page and try again.",
  "auth/quota-exceeded": "We can't send SMS codes right now. Please try again later, or WhatsApp us on 9167236874.",
  "auth/billing-not-enabled": "We can't send SMS codes right now. Please try again later, or WhatsApp us on 9167236874.",
  "auth/operation-not-allowed": "We can't send SMS codes right now. Please try again later, or WhatsApp us on 9167236874.",
  "auth/requires-recent-login": "For your safety, please sign out, sign in again and then verify your number."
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

// "Upload first": the plan picked in the hero waits in this browser until the account is ready
function pendNote(next) {
  const r = readPending();
  return r ? `<div class="msg ok pend"><img src="${esc(r.url)}" alt=""><span><b>Your plan is saved ✓</b> ${next}</span></div>` : "";
}
function authView() {
  const up = S.authTab === "signup";
  app.innerHTML = `${previewNote()}${journey(0)}${pendNote(up ? "Create your free account to turn it into 3D. It takes about a minute." : "Sign in to turn it into 3D.")}<h2>${up ? "Create your free account" : "Sign in"}</h2>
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
  app.innerHTML = `${previewNote()}${journey(0)}${pendNote("Verify your email, then we'll start your 3D plan.")}<h2>Verify your email</h2>${msgHtml()}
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
// Read me rule 39: KYC is 4 quick questions on one screen, then straight to the upload step.
const STEPS = [
  { title: "4 quick questions", html: () => `
    <label class="full">1. Your full name<input name="name" autocomplete="name" maxlength="80" required></label>
    <label class="full">2. WhatsApp mobile number<input name="phone" type="tel" inputmode="numeric" autocomplete="tel-national" placeholder="10-digit mobile" required>
     <span class="hint">${S.user && S.kyc.phone && S.user.phone === "+91" + S.kyc.phone ? `<b class="okTag">✓ Verified</b> ` : ""}We send your 3D plan here. We check it with a one-time SMS code: one account and one free demo per mobile number.</span></label>
    ${S.otp ? `<div class="full otpBox"><label>Enter the 6-digit code we sent by SMS to +91 ${esc(S.otp.phone)}<input name="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="6-digit code" aria-describedby="otpHint"></label>
     <span class="hint" id="otpHint">The code takes up to a minute to arrive. <button class="linkbtn" type="button" id="resendOtp">Resend code</button> · <button class="linkbtn" type="button" id="changeNum">Change number</button></span></div>` : ""}
    <label class="full">3. City<select name="city" required><option value="">Choose your city</option>${CITIES.map(c => `<option>${c}</option>`).join("")}</select></label>
    <fieldset class="full"><legend>4. Home type</legend>${chips("bhk", ["1 BHK", "2 BHK", "3 BHK", "4+ BHK / Duplex", "Villa / Bungalow", "Office / Shop"])}</fieldset>
    <label class="check full"><input type="checkbox" name="consent" required> <span>I agree to the <a href="terms.html" target="_blank">terms</a> and <a href="privacy.html" target="_blank">privacy policy</a>. Griharambha may use these details to prepare my 3D plan and contact me about it.</span></label>`,
    check: d => !d.name || d.name.trim().length < 2 ? "Please enter your full name." :
      !/^[6-9]\d{9}$/.test(d.phone) ? "Please enter a valid 10-digit Indian mobile number." :
      !d.city ? "Please choose your city." : !d.bhk ? "Please choose your home type." :
      !d.consent ? "Please tick the box to agree before continuing." : "" }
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
  if ("otp" in d) d.otp = String(d.otp).replace(/\D/g, "");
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
  app.innerHTML = `${previewNote()}${S.verifyPhone ? `<div class="msg warn"><b>Please verify your mobile number once.</b> Every account now needs a mobile number checked with a one-time SMS code, so each number has one account only (<a href="readme.html">Read me rule 45</a>).</div>` : ""}${S.editKyc || S.verifyPhone ? "" : journey(0) + pendNote("Answer these quick questions, then press Create my 3D plan.")}${STEPS.length > 1 ? `<div class="wizard-head" aria-hidden="true">${STEPS.map((_, k) => `<span class="${k <= i ? "on" : ""}"></span>`).join("")}</div><p class="sub" style="margin:0">Step ${i + 1} of ${STEPS.length} · KYC</p>` : `<p class="sub" style="margin:0">${S.editKyc ? "Your details" : "Takes about 30 seconds · then upload your plan"}</p>`}<h2>${S.editKyc ? "Edit your details" : st.title}</h2>${msgHtml()}
   <form id="kyc" class="fgrid" novalidate>${st.html()}
    <div class="full row">${i ? `<button class="btn ghost" type="button" id="back">Back</button>` : ""}
     <button class="btn" type="submit">${i < STEPS.length - 1 ? "Continue" : S.otp ? "Verify code & continue →" : S.kyc.phone && S.user.phone === "+91" + S.kyc.phone ? (S.editKyc || S.verifyPhone ? "Save changes" : "Continue to upload →") : "Get OTP on SMS →"}</button>
     ${S.editKyc ? `<button class="btn ghost small" type="button" id="cancelKyc">Cancel</button>` : ""}</div></form>`;
  const form = $("#kyc"); fillStep(form);
  if (S.otp) { const o = form.elements.otp; o.value = ""; o.focus();
    $("#changeNum").onclick = () => { S.otp = null; S.msg = null; kycView(); form.isConnected || $("#kyc").elements.phone.focus(); };
    $("#resendOtp").onclick = e => busy(e.currentTarget, async () => {
      if (Date.now() - S.otp.at < 30000) { say("err", "Please wait 30 seconds before asking for a new code."); kycView(); return; }
      await S.store.sendOtp(S.otp.phone); S.otp.at = Date.now(); say("ok", `We've sent a new code to +91 ${S.otp.phone}.`); kycView(); }); }
  const back = $("#back"); if (back) back.onclick = () => { S.kyc = readStep(form); S.kycStep--; S.msg = null; kycView(); };
  const cancel = $("#cancelKyc"); if (cancel) cancel.onclick = () => { S.editKyc = false; S.msg = null; render(); };
  form.onsubmit = e => {
    e.preventDefault(); const d = readStep(form), problem = st.check(d); S.kyc = d;
    if (problem) { say("err", problem); kycView(); return; }
    S.msg = null;
    if (i < STEPS.length - 1) { S.kycStep++; kycView(); app.scrollIntoView({ block: "start" }); return; }
    busy(e.submitter, async () => {
      // Read me rule 45: the mobile number is verified with a one-time SMS code before the details are saved
      if (S.user.phone !== "+91" + d.phone) {
        if (!S.otp || S.otp.phone !== d.phone) {
          await S.store.sendOtp(d.phone); S.otp = { phone: d.phone, at: Date.now() };
          say("ok", `We've sent a 6-digit code by SMS to +91 ${d.phone}. Enter it below.`); kycView(); return;
        }
        if (!/^\d{6}$/.test(d.otp || "")) { say("err", "Please enter the 6-digit code from the SMS."); kycView(); return; }
        try { S.user.phone = await S.store.confirmOtp(d.otp); }
        catch (err) { if (/already-in-use|exists-with|already-linked/.test(err.code || "")) S.otp = null; throw err; }
        S.otp = null; delete S.kyc.otp;
      }
      const keep = ["name", "phone", "email", "city", "bhk"];
      const data = Object.fromEntries(keep.map(k => [k, d[k] ?? ""]));
      data.whatsapp = true; data.consent = !!d.consent;
      try { await S.store.saveKyc(S.user.uid, data, !S.data.profile); }
      catch (err) { if (err.code === "permission-denied") { say("err", "This mobile number is already registered with another account. Please sign in with that account, or WhatsApp us for help."); S.kycStep = 0; kycView(); return; } throw err; }
      const wasEdit = S.editKyc || S.verifyPhone; S.editKyc = false; S.verifyPhone = false; S.jump = !wasEdit;
      say("ok", wasEdit ? "Your mobile number is verified and your details are saved." : "KYC complete. Now upload your sketch or 2D plan."); await load();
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
  const price = inr(C.prices[plan]), link = C.payLinks[plan], label = plan === "monthly" ? "Monthly" : "Yearly", per = plan === "monthly" ? "month" : "year";
  const what = plan === "monthly" ? `${C.plans.monthly.perMonth} models for 1 month` : `${C.plans.yearly.perMonth} models every month for 12 months`;
  const autoNote = `<p class="msg warn" style="font-size:14px"><b>Renews automatically</b> every ${per} at ${price} until you cancel. Cancel anytime in My account, at least ${C.cancelNoticeHours} hours before your plan's end date, to stop the next renewal. <a href="readme.html">Rules 29–34</a></p>`;
  const typedNote = `<p class="msg warn" style="font-size:14px"><b>No automatic renewal</b> with this option: we'll remind you on WhatsApp before your plan ends, and you renew by paying ${price} again here. <a href="readme.html">Rule 40</a></p>`;
  const typedStep = `<li>Pay securely on Razorpay (UPI, cards, netbanking). On the Razorpay page, <b>type exactly ${price}</b> as the amount, and write your registered email <b>${esc(S.user.email)}</b> in "Add a note".</li>`;
  const idSteps = `<li>Come back and enter the ID from your Razorpay receipt (it starts with <code>sub_</code> or <code>pay_</code>).</li>
    <li>We activate your plan within a few working hours and confirm on WhatsApp.</li>`;
  const paidForm = `<form class="paid row" data-plan="${plan}" novalidate><input name="ref" placeholder="Subscription or payment ID, e.g. sub_ABC123" maxlength="80" style="flex:1 1 220px">
     <button class="btn ghost" type="submit">I've paid</button></form>`;
  const head = `<div class="panel" style="background:var(--bg)"><h3>${label} plan · ${price}</h3>
    <p class="sub">${what}. Unused models carry forward, up to ${C.plans[plan].cap}.</p>`;
  if (C.subscribeButtonId) return `${head}
    <p style="margin:14px 0 6px"><b>Subscribe with a debit or credit card</b></p>${autoNote}
    <ol><li>Press <b>Subscribe Here</b> below (the <b>${label}</b> plan, ${price}, is already ticked) and use your registered email <b>${esc(S.user.email)}</b>. Your bank asks for an OTP once to approve the monthly or yearly charge.</li>${idSteps}</ol>
    <form class="rzp-sub" data-plan="${plan}" aria-label="Subscribe with Razorpay"></form>
    <p class="sub" style="font-size:13px;margin:10px 0 0"><b>Stay safe:</b> pay only with this Subscribe button on griharambha.com. We never send payment links or QR codes on WhatsApp, and we never ask for your OTP, UPI PIN, card number or password. <a href="readme.html">Rule 42</a></p>
    ${link ? `<details style="margin-top:16px"><summary>No card? Pay once by UPI instead</summary>${typedNote}<ol>${typedStep}</ol>
    <div class="row"><a class="btn ghost" href="${esc(link)}" target="_blank" rel="noopener">Pay ${price} once on Razorpay</a></div></details>` : ""}
    ${paidForm}</div>`;
  if (!link) return `${head}${autoNote}
    <p>Online payment opens very soon. To subscribe, message us on WhatsApp and we'll tell you when the Subscribe button is ready.</p>
    <a class="btn" target="_blank" rel="noopener" href="${wa(`Hello Griharambha, I'd like the ${label} 3D plan subscription (${price}). My registered email: ${S.user.email}`)}">Subscribe on WhatsApp</a></div>`;
  const typed = !!C.payAmountTyped;
  return `${head}${typed ? typedNote : autoNote}
    <ol>${typed ? typedStep : `<li>Pay securely on Razorpay (UPI, cards, netbanking). Use your registered email <b>${esc(S.user.email)}</b>.</li>`}${idSteps}</ol>
    <div class="row"><a class="btn" href="${esc(link)}" target="_blank" rel="noopener">Pay ${price} on Razorpay</a></div>
    ${paidForm}</div>`;
}
// Razorpay's subscription widget: a <script> set by innerHTML never runs, so add it after each render.
function mountSubscribe(root) {
  if (!C.subscribeButtonId) return;
  root.querySelectorAll("form.rzp-sub").forEach(f => {
    if (f.querySelector("script")) return;
    const sc = document.createElement("script");
    sc.src = "https://cdn.razorpay.com/static/widget/subscription-button.js";
    sc.setAttribute("data-subscription_button_id", C.subscribeButtonId);
    sc.setAttribute("data-button_theme", "brand-color");
    sc.async = true; f.appendChild(sc);
    // Razorpay's box lists both plans with nothing ticked: tick the plan picked above and hide the other, so there is one clear choice.
    // If Razorpay changes its box and no title matches, both plans stay visible as before.
    const pick = f.dataset.plan === "yearly" ? "yearly" : "monthly";
    const sync = () => {
      const labels = [...f.querySelectorAll(".item-label")];
      if (!labels.length) return false;
      const mine = labels.find(l => (l.querySelector(".item-title") || l).textContent.toLowerCase().includes(pick));
      if (!mine) return true;
      labels.forEach(l => l.classList.toggle("rzp-other", l !== mine));
      const r = mine.querySelector("input[type=radio]");
      if (r && !r.checked) mine.click();
      return true;
    };
    if (!sync()) { const mo = new MutationObserver(() => { if (sync()) mo.disconnect(); }); mo.observe(f, { childList: true, subtree: true }); setTimeout(() => mo.disconnect(), 20000); }
  });
}
function choosePlan(title, text) {
  const y = want === "yearly", opt = (plan, on, name, per, note, badge) => `<button type="button" data-plan="${plan}" aria-pressed="${on}">
      ${badge ? `<span class="pp-badge">${badge}</span>` : ""}<span class="pp-tick" aria-hidden="true"></span>
      <span class="pp-name">${name}</span><span class="pp-price">${inr(C.prices[plan])}<small> / ${per}</small></span><span class="pp-note">${note}</span></button>`;
  return `<h3>${title}</h3><p>${text}</p>
    <div class="planpick" role="group" aria-label="Choose your plan">
    ${opt("monthly", !y, "Monthly", "month", `${C.plans.monthly.perMonth} models a month`, "")}
    ${opt("yearly", y, "Yearly", "year", `${C.plans.yearly.perMonth} models every month`, "Best value")}</div>
    ${payBox(y ? "yearly" : "monthly")}`;
}
// Shown when the customer came from the 3D viewer's Premium paywall (Read me rule 43)
function premiumNote(ps) {
  if (!fromPaywall) return "";
  if (ps.state === "active") return `<div class="msg ok" role="status"><b>Premium is open to you.</b> Your ${ps.plan === "yearly" ? "Yearly" : "Monthly"} plan is active until ${fmtDate(ps.until)}, so every Premium design (the ones with a gold crown) is unlocked. Go back to your 3D plan and reload it.</div>`;
  return `<div class="premium-box"><h3><span class="crown" aria-hidden="true">♛</span> Unlock Premium designs</h3>
    <ul><li>Every Premium design in the 3D furniture wheel, marked with a gold crown</li>
    <li>${C.plans.monthly.perMonth} new 3D plans a month on Monthly, ${C.plans.yearly.perMonth} a month on Yearly</li>
    <li>Unused 3D plans carry forward (pool up to ${C.plans.monthly.cap} on Monthly, ${C.plans.yearly.cap} on Yearly)</li>
    <li>Walk through, redecorate and share every plan on phone or laptop</li></ul>
    <p class="sub" style="margin:0">Pick Monthly or Yearly below. Premium opens as soon as we activate your plan.</p></div>`;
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
  reading: [10, 55, 55, "Our servers are reading your sketch: rooms, sizes, doors and windows…"],
  checking: [55, 88, 45, "Checking every room against your sketch…"], building: [88, 97, 6, "Building your 3D home…"]
};
if (STUDIO) { STAGE.reading[2] = 55; STAGE.checking[2] = 8; STAGE.building[2] = 8; }   // the fast studio engine: about 1 to 2 minutes in all (Read me rule 26)
function readyHtml(r, head) {
  const mid = r.engine && r.engine.modelId, src = r.link || (mid ? "view.html?m=" + mid : "");
  if (!src) return `<div class="msg ok">${esc(head)}</div>`;
  const u = src + (src.includes("?") ? "&" : "?") + "embed=1" + (new URLSearchParams(location.search).has("preview") ? "&preview=1" : "");
  return `<div class="ready"><div class="msg ok"><b>${esc(head)}</b> Drag to look around, or open it full screen to walk through your home.</div>
    <div class="preview"><iframe src="${esc(u)}" title="Your 3D plan" loading="lazy" allowfullscreen></iframe></div>
    <div class="row" style="margin-top:10px"><a class="btn" href="${esc(src)}" target="_blank" rel="noopener">Open full screen</a>
     <span class="sub"><b>AI draft:</b> made by our servers from your sketch. Sizes can be off by up to 6 inches; our team may send an improved version. <a href="readme.html">Rule 26</a></span></div></div>`;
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
        : "Our 3D engine usually starts on your sketch within seconds, then builds your plan in about 1 to 2 minutes. Keep this page open to watch it being built, or come back later: your 3D plan will be saved in your account."}</p>`);
      raf = requestAnimationFrame(frame); return;
    }
    const slow = !STUDIO && !waitNote && stage === "starting" && t > 90;
    if (slow) waitNote = true;
    paint(words, shown, `<p class="sub lv-note">${waitNote ? "Our 3D engine is busy right now. Keep this page open, or come back later: your plan will be saved in your account and we'll message you on WhatsApp." : STUDIO ? "Usually about 1 minute from here, always under 2 minutes when our engine is free. You can keep this page open." : "Usually 1 to 3 minutes. You can keep this page open."}</p>`);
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
        ${r.engine && r.engine.reason && unread ? `<br>${esc(String(r.engine.reason).replace(/\b(claude|anthropic)\b/gi, "our servers"))}` : ""}<br>${r.kind === "test" ? "Admin test: try again with another image as many times as you like." : r.kind === "demo" ? "This didn't use up your free demo. Please try again with a clearer photo or screenshot of your plan, with the room sizes written on it." : "The model has been given back to your pool. Please try again with a clearer image."}</div>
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
   ${admin ? "" : premiumNote(ps)}
   ${action}
   ${reqs ? `<h3 style="margin-top:30px">Your 3D models</h3><div class="tablewrap"><table><thead><tr><th>Plan</th><th>Status</th><th>3D model</th></tr></thead><tbody>${reqs}</tbody></table></div>
     ${ps.keep ? `<p class="sub" style="font-size:14px;margin-top:10px">Your models are saved until <b>${fmtDate(ps.keep)}</b>${ps.state === "none" ? "" : ` (${C.keepYears} years after your plan ends; renewing resets this)`}. <a href="readme.html">Plan rules</a></p>` : ""}` : ""}
   <div class="row" style="margin-top:26px">${admin ? "" : `<button class="btn ghost small" id="editKyc">Edit my details</button>`}<button class="btn ghost small" id="out">Sign out</button></div>`;

  app.querySelectorAll("button[data-plan]").forEach(b => b.onclick = () => { want = b.dataset.plan; S.msg = null; dashView(); });
  if (fromPaywall && !S.pwShown) { const t = app.querySelector(".premium-box, .planpick"); if (t) { S.pwShown = true; requestAnimationFrame(() => t.scrollIntoView({ block: "start", behavior: "smooth" })); } }
  mountSubscribe(app);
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
    busy(e.submitter, async () => {
      try { await S.store.payment(S.user.uid, S.user.email, pf.dataset.plan, ref); }
      catch (err) { if (err.code !== "claim-refused") throw err;
        say("err", "We couldn't save this ID. Each Razorpay ID can be sent only once, and one claim every 10 minutes per account. If you typed it wrong, wait 10 minutes and try again, or WhatsApp us."); dashView(); return; }
      say("ok", "Thank you! We'll check the payment in Razorpay and activate your plan within a few working hours."); dashView(); });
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
    if (readPending() && up.set) pendingFile().then(f => {
      if (!f || up.file() || !rf.isConnected) return;
      up.set(f, "The plan you picked above");
      requestAnimationFrame(() => go.scrollIntoView({ block: "center", behavior: "smooth" }));
    }).catch(e => console.warn(e));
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
      clearPending();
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
  // Read me rule 45: accounts made before OTP checks (or added by the studio) verify their number once
  if (S.data.profile && !isAdmin() && S.user.phone !== "+91" + S.data.profile.phone) { S.verifyPhone = true; return kycView(); }
  dashView();
}

window.addEventListener("gr-pending", () => {
  if (S.store) render();
  requestAnimationFrame(() => app.scrollIntoView({ block: "start", behavior: "smooth" }));
});
(async () => {
  try { S.store = await createStore(C); } catch (e) { console.warn(e); S.store = null; }
  if (!S.store) return notReady();
  S.store.onUser(async u => {
    const was = S.user && S.user.uid; S.user = u;
    if (!u) { S.data = null; S.kyc = {}; S.kycStep = 0; S.editKyc = false; S.verifyPhone = false; S.otp = null; return render(); }
    if (was !== u.uid) { S.data = null; S.kycStep = 0; render(); }
    if (was !== u.uid) S.jump = true;
    if (u.verified) await load(); else render();
  });
})();
