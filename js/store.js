import { capOf, topUp } from "./pool.js?v=202701021619";
// Data layer for the 3D plan service.
// Live: Firebase Auth + Firestore (rules in firestore.rules enforce the limits).
// Preview: on localhost with no Firebase config, a browser-only stand-in for testing.
const V = "10.12.2", CDN = `https://www.gstatic.com/firebasejs/${V}/`;

const DELETED = { status: "deleted", title: "Deleted after saving period", notes: "", home: "", link: "", fileId: "" };
export function monthKey(d = new Date()) { return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; }
export function cleanPhone(p) { return String(p || "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""); }

// One store per page, shared by the page script and the account badge (Firebase can only start once).
let shared = null;
export function createStore(cfg) { return shared || (shared = makeStore(cfg)); }
async function makeStore(cfg) {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  // localhost only: ?preview=1 tests with the in-browser store and never touches the real database
  if (local && new URLSearchParams(location.search).has("preview")) return previewStore(cfg);
  if (cfg.firebase && cfg.firebase.apiKey) return firebaseStore(cfg);
  if (local) return previewStore(cfg);
  return null; // not set up yet
}

function mapUser(u) {
  return u && { uid: u.uid, email: u.email || "", name: u.displayName || "", verified: !!u.emailVerified, provider: providerOf(u), phone: u.phoneNumber || "" };
}
const providerOf = u => { const p = ((u.providerData || [])[0] || {}).providerId || ""; return p === "google.com" ? "google" : p === "password" ? "password" : "other"; };

/* ---------------- Firebase ---------------- */
async function firebaseStore(cfg) {
  const [{ initializeApp, deleteApp }, A, F] = await Promise.all([
    import(CDN + "firebase-app.js"), import(CDN + "firebase-auth.js"), import(CDN + "firebase-firestore.js")]);
  const app = initializeApp(cfg.firebase), auth = A.getAuth(app), db = F.getFirestore(app);
  const d = (...p) => F.doc(db, ...p), now = F.serverTimestamp;
  const get = async ref => { const s = await F.getDoc(ref); return s.exists() ? { id: s.id, ...s.data() } : null; };
  const all = async q => (await F.getDocs(q)).docs.map(s => ({ id: s.id, ...s.data() }));
  const toDate = t => t && (t.toDate ? t.toDate() : new Date(t));
  const costsFix = cs => cs.map(c => ({ ...c, at: toDate(c.at) }));
  const fixSub = s => { if (s) { s.until = toDate(s.until); s.schedule = (s.schedule || []).map(g => ({ at: toDate(g.at), n: g.n })); } return s; };

  const otp = { verifier: null, id: "", phone: "" };
  // Read me rule 38: every account is saved the moment it signs in (Google or email), before KYC.
  // Once per browser session; the studio engine also copies all sign-ins from Firebase, in case this fails.
  async function seen(u) {
    const k = "grSeen_" + u.uid;
    try {
      if (sessionStorage.getItem(k)) return;
      const ref = d("accounts", u.uid), info = { uid: u.uid, email: u.email || "", name: (u.displayName || "").slice(0, 120),
        provider: providerOf(u), verified: !!u.emailVerified, lastSeen: now() };
      if ((await F.getDoc(ref)).exists()) await F.updateDoc(ref, info); else await F.setDoc(ref, { ...info, created: now() });
      sessionStorage.setItem(k, "1");
    } catch (e) { console.warn("account not saved", e); }
  }

  return {
    mode: "live",
    onUser: cb => A.onAuthStateChanged(auth, u => { if (u) seen(u); cb(mapUser(u)); }),
    google: () => A.signInWithPopup(auth, new A.GoogleAuthProvider()),
    async signUp(name, email, pw) {
      const c = await A.createUserWithEmailAndPassword(auth, email, pw);
      await A.updateProfile(c.user, { displayName: name });
      await A.sendEmailVerification(c.user);
    },
    signIn: (email, pw) => A.signInWithEmailAndPassword(auth, email, pw),
    resendVerify: () => A.sendEmailVerification(auth.currentUser),
    async refresh() { await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); return mapUser(auth.currentUser); },
    reset: email => A.sendPasswordResetEmail(auth, email),
    signOut: () => A.signOut(auth),

    async state(uid) {
      const [profile, sub, demo, pool, renewal, requests] = await Promise.all([
        get(d("users", uid)), get(d("subscriptions", uid)), get(d("requests", "demo_" + uid)),
        get(d("pools", uid)), get(d("renewals", uid)),
        all(F.query(F.collection(db, "requests"), F.where("uid", "==", uid)))]);
      fixSub(sub);
      requests.forEach(r => r.created = toDate(r.created));
      requests.sort((a, b) => (b.created || 0) - (a.created || 0));
      if (renewal) renewal.at = toDate(renewal.at);
      return { profile, sub, demo, pool, renewal, requests };
    },
    // Cancel (on = false) or turn back on auto-renewal. The rules record the time and check the 48-hour notice.
    async setAutoRenew(uid, on, sub) {
      await F.setDoc(d("renewals", uid), { uid, autoRenew: on, at: now(), until: F.Timestamp.fromDate(new Date(sub.until)),
        inTime: Date.now() <= new Date(sub.until) - cfg.cancelNoticeHours * 36e5, done: false });
    },
    // add monthly top-ups that are due (each step is checked by the rules)
    async claim(uid, steps) {
      if (!steps.length) return;
      if (!(await get(d("pools", uid)))) await F.setDoc(d("pools", uid), { uid, credits: 0, grants: 0, used: 0 });
      for (const st of steps) await F.updateDoc(d("pools", uid), { credits: st.credits, grants: st.grants });
    },
    // Read me rule 45: the mobile number is verified by an SMS code (Firebase phone sign-in) and linked to this account.
    // Firebase lets a number belong to one account only; the database rules accept only the verified number.
    async sendOtp(phone) {
      if (otp.verifier) { try { otp.verifier.clear(); } catch {} }
      document.getElementById("grRecaptcha")?.remove();
      const el = document.createElement("div"); el.id = "grRecaptcha"; document.body.appendChild(el);
      otp.verifier = new A.RecaptchaVerifier(auth, el, { size: "invisible" });
      otp.phone = phone; otp.id = await new A.PhoneAuthProvider(auth).verifyPhoneNumber("+91" + phone, otp.verifier);
    },
    async confirmOtp(code) {
      const u = auth.currentUser; if (!otp.id || !u) { const e = new Error("no code sent"); e.code = "auth/missing-verification-id"; throw e; }
      const cred = A.PhoneAuthProvider.credential(otp.id, code);
      if (u.phoneNumber) await A.updatePhoneNumber(u, cred); else await A.linkWithCredential(u, cred);
      await u.getIdToken(true); const num = "+91" + otp.phone; otp.id = ""; return num;
    },
    async saveKyc(uid, data, isNew) {
      const b = F.writeBatch(db);
      b.set(d("phones", data.phone), { uid });
      b.set(d("users", uid), { ...data, kycDone: true, updated: now(), ...(isNew ? { created: now() } : {}) }, { merge: !isNew });
      await b.commit();
    },
    async request(uid, kind, data, img) {
      const m = monthKey();
      let fileId = "";
      if (img) fileId = (await F.addDoc(F.collection(db, "files"), { uid, img, created: now() })).id;
      const body = { uid, kind, m, title: data.title, notes: data.notes || "", home: data.home || "", fileId, status: "new", link: "", created: now() };
      if (kind === "demo") { await F.setDoc(d("requests", "demo_" + uid), body); return "demo_" + uid; }
      if (kind === "test") return (await F.addDoc(F.collection(db, "requests"), body)).id;   // admin only: no pool, no limit
      const pool = await get(d("pools", uid));
      const b = F.writeBatch(db), ref = F.doc(F.collection(db, "requests"));
      b.update(d("pools", uid), { credits: pool.credits - 1, used: pool.used + 1 });
      b.set(ref, body);
      await b.commit();
      return ref.id;
    },
    // live updates while the cloud engine works on a request (the loading bar follows engine.stage)
    watchRequest(rid, cb) {
      return F.onSnapshot(d("requests", rid), s => cb(s.exists() ? { id: s.id, ...s.data() } : null), e => { console.warn(e); cb(undefined); });
    },
    retryDemo: uid => F.deleteDoc(d("requests", "demo_" + uid)),   // only allowed after the engine gave the demo back
    // The claim is saved under the Razorpay ID itself, so one ID can be claimed only once (firestore.rules),
    // and claims/{uid} limits each account to one claim every 10 minutes.
    payment: async (uid, email, plan, ref) => {
      const b = F.writeBatch(db);
      b.set(d("payments", ref), { uid, email, plan, ref, status: "new", created: now() });
      b.set(d("claims", uid), { at: now() });
      try { await b.commit(); }
      catch (e) { if (e && e.code === "permission-denied") { const x = new Error("claim refused"); x.code = "claim-refused"; throw x; } throw e; }
    },

    /* admin */
    async adminLoad() {
      const [users, requests, subs, payments, pools, costs, renewals, accounts] = await Promise.all(
        ["users", "requests", "subscriptions", "payments", "pools", "costs", "renewals", "accounts"].map(c =>
          all(F.collection(db, c)).catch(e => { if (c !== "accounts") throw e; console.warn("accounts list not readable yet", e); return []; })));
      accounts.forEach(a => { a.created = toDate(a.created || a.authCreated); a.lastSeen = toDate([a.lastSeen, a.lastSignIn].filter(Boolean).map(toDate).sort((x, y) => y - x)[0]); });
      renewals.forEach(r => { r.at = toDate(r.at); r.until = toDate(r.until); });
      requests.forEach(r => r.created = toDate(r.created));
      payments.forEach(p => p.created = toDate(p.created));
      users.forEach(u => u.created = toDate(u.created));
      subs.forEach(fixSub);
      return { users, requests, subs, payments, pools, costs: costsFix(costs), renewals, accounts };
    },
    // r comes from renewal() in pool.js
    async activate(uid, r, paymentId) {
      const T = x => F.Timestamp.fromDate(new Date(x)), b = F.writeBatch(db);
      b.set(d("subscriptions", uid), { plan: r.sub.plan, until: T(r.sub.until), perMonth: r.sub.perMonth, cap: r.sub.cap,
        schedule: r.sub.schedule.map(g => ({ at: T(g.at), n: g.n })), updated: now() });
      if (r.pool) b.set(d("pools", uid), { uid, ...r.pool });
      if (paymentId) b.update(d("payments", paymentId), { status: "done" });
      // auto-renewal: a late cancellation (charged once more) stays off for the new period; otherwise a new payment turns it back on
      const rn = await get(d("renewals", uid));
      if (rn && rn.autoRenew === false && !rn.inTime) b.update(d("renewals", uid), { until: T(r.sub.until), inTime: true, carried: true });
      else if (rn) b.delete(d("renewals", uid));
      await b.commit();
    },
    // 3-year saving period over: delete a customer's saved requests and floor plans
    async purge(reqs) {
      const b = F.writeBatch(db);
      // the free-demo record stays (emptied) so the demo can never be claimed twice
      reqs.forEach(r => { r.kind === "demo" ? b.update(d("requests", r.id), DELETED) : b.delete(d("requests", r.id)); if (r.fileId) b.delete(d("files", r.fileId)); });
      await b.commit();
    },
    updateRequest: (id, patch) => F.updateDoc(d("requests", id), patch),
    // Admin creates a customer account. A second Firebase app makes the account, so the admin stays signed in.
    // The customer gets emails to verify their address and set their own password; the admin never sees one.
    async adminCreateUser(info) {
      const phoneDoc = await get(d("phones", info.phone));
      if (phoneDoc) { const e = new Error("phone-taken"); e.code = "phone-taken"; throw e; }
      const sec = initializeApp(cfg.firebase, "add-" + Date.now()), sa = A.getAuth(sec);
      const pw = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$%"[b % 61]).join("");
      try {
        const c = await A.createUserWithEmailAndPassword(sa, info.email, pw);
        await A.updateProfile(c.user, { displayName: info.name });
        await A.sendEmailVerification(c.user);
        const uid = c.user.uid;
        await A.signOut(sa);
        await A.sendPasswordResetEmail(auth, info.email);            // "set your password" email
        const b = F.writeBatch(db);
        b.set(d("phones", info.phone), { uid });
        b.set(d("users", uid), { ...info, kycDone: true, addedBy: "admin", created: now(), updated: now() });
        await b.commit();
        return uid;
      } finally { await deleteApp(sec); }
    },
    renewalDone: uid => F.updateDoc(d("renewals", uid), { done: true }),     // admin turned the mandate off in Razorpay
    file: async id => (await get(d("files", id)) || {}).img || "",
    // 3D engine: drafts in models/<id>; the customer can open one only after approval
    model: id => get(d("models", id)),
    // Premium designs list (Read me rule 44): everyone reads it; only the admin can save it (firestore.rules)
    premiumList: () => get(d("config", "premium")),
    savePremium: (add, remove) => F.setDoc(d("config", "premium"), { add, remove, updated: now(), by: (auth.currentUser && auth.currentUser.email) || "" }),
    async approve(rid, mid, link) {
      const b = F.writeBatch(db);
      b.update(d("models", mid), { approved: true });
      b.update(d("requests", rid), { status: "delivered", link, checked: true });
      await b.commit();
    },
    retryEngine: rid => F.updateDoc(d("requests", rid), { status: "new", engine: F.deleteField(), studioRetry: true }),   // studio retries skip the try limit
    async refundModel(rid, uid) {            // a plan we could not deliver gives its model back to the pool
      const pool = await get(d("pools", uid)), b = F.writeBatch(db);
      if (pool) b.update(d("pools", uid), { credits: pool.credits + 1, used: Math.max(0, pool.used - 1) });
      b.update(d("requests", rid), { refunded: true, status: "delivered", title: "Not delivered: model returned" });
      await b.commit();
    }
  };
}

/* ---------------- Preview (localhost only, data stays in this browser) ---------------- */
function previewStore(cfg) {
  const KEY = "grPreview";
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"accounts":{},"users":{},"phones":{},"requests":{},"usage":{},"subs":{},"pools":{},"payments":{},"files":{},"me":null}');
  const save = db => localStorage.setItem(KEY, JSON.stringify(db));
  const id = () => Math.random().toString(36).slice(2, 12);
  // Preview only: pretend to be the cloud engine (?sim=unreadable or ?sim=fail to test those paths)
  function simulateEngine(rid) {
    const sim = new URLSearchParams(location.search).get("sim") || "ok", put = f => { const db = load(); if (db.requests[rid]) { f(db.requests[rid], db); save(db); } };
    const at = (ms, f) => setTimeout(() => put(f), ms);
    at(3000, r => { r.status = "working"; r.engine = { state: "running", stage: "starting" }; });
    at(4000, r => { r.engine.stage = "reading"; });
    if (sim !== "ok") return at(7000, r => { r.engine = { state: sim === "fail" ? "failed" : "unreadable", reason: sim === "fail" ? "test failure" : "This image doesn't look like a floor plan." }; r.status = "returned"; });
    at(8000, r => { r.engine.stage = "checking"; });
    at(11000, r => { r.engine.stage = "building"; });
    setTimeout(async () => {
      const plan = await (await fetch("3d/sample-plan.json")).text(), mid = "m" + id();
      put((r, db) => { db.models = db.models || {}; db.models[mid] = { uid: r.uid, rid, title: r.title, plan, approved: false, aiDraft: true };
        Object.assign(r, { status: "delivered", link: "view.html?m=" + mid, engine: { state: "draft", auto: true, modelId: mid, rooms: 8, confidence: "high" } }); });
    }, 12500);
  }
  const listeners = new Set();
  const cur = () => { const db = load(); return db.me && db.accounts[db.me] ? db.accounts[db.me].user : null; };
  const emit = () => listeners.forEach(cb => cb(cur()));
  const fail = msg => { const e = new Error(msg); e.code = msg; throw e; };
  const verifiedUser = () => { const u = cur(); if (!u || !u.verified) fail("permission-denied"); return u; };
  const login = (db, email, name, verified) => {
    let acc = Object.values(db.accounts).find(a => a.user.email === email);
    if (!acc) { const uid = "p_" + id(); acc = db.accounts[uid] = { pw: "", user: { uid, email, name, verified, provider: "google" }, created: Date.now() }; }
    acc.lastSeen = Date.now(); db.me = acc.user.uid; save(db); emit();
  };
  const revive = o => o && JSON.parse(JSON.stringify(o), (k, v) => (k === "until" || k === "created" || k === "at") && v ? new Date(v) : v);

  let otpFor = "";                                       // preview: the number a test code was "sent" to (the code is always 123456)
  return {
    mode: "preview",
    async sendOtp(phone) { verifiedUser(); if (!/^[6-9]\d{9}$/.test(phone)) fail("auth/invalid-phone-number"); otpFor = phone; console.info("preview: OTP for +91" + phone + " is 123456"); },
    async confirmOtp(code) {
      const u = verifiedUser(); if (!otpFor) fail("auth/missing-verification-id"); if (code !== "123456") fail("auth/invalid-verification-code");
      const db = load(), num = "+91" + otpFor;
      if (Object.values(db.accounts).some(a => a.user.uid !== u.uid && a.user.phone === num)) fail("auth/credential-already-in-use");
      db.accounts[u.uid].user.phone = num; otpFor = ""; save(db); emit(); return num;
    },
    onUser(cb) { listeners.add(cb); setTimeout(() => cb(cur())); return () => listeners.delete(cb); },
    async google() { login(load(), "preview.user@griharambha.test", "Preview User", true); },
    async signUp(name, email, pw) {
      const db = load();
      if (Object.values(db.accounts).some(a => a.user.email === email)) fail("auth/email-already-in-use");
      const uid = "p_" + id(); db.accounts[uid] = { pw, user: { uid, email, name, verified: false, provider: "password" }, created: Date.now(), lastSeen: Date.now() }; db.me = uid; save(db); emit();
    },
    async signIn(email, pw) {
      const db = load(), acc = Object.values(db.accounts).find(a => a.user.email === email);
      if (!acc || acc.pw !== pw) fail("auth/invalid-credential");
      acc.lastSeen = Date.now(); db.me = acc.user.uid; save(db); emit();
    },
    async resendVerify() {},
    async refresh() { const db = load(); db.accounts[db.me].user.verified = true; save(db); emit(); return cur(); }, // simulates clicking the email link
    async reset() {},
    async signOut() { const db = load(); db.me = null; save(db); emit(); },

    async state(uid) {
      const db = load();
      const requests = Object.entries(db.requests).filter(([, r]) => r.uid === uid).map(([k, r]) => ({ id: k, ...revive(r) }))
        .sort((a, b) => b.created - a.created);
      return { profile: db.users[uid] || null, sub: revive(db.subs[uid]) || null, demo: db.requests["demo_" + uid] || null,
        pool: db.pools[uid] || null, renewal: (db.renewals || {})[uid] || null, requests };
    },
    async setAutoRenew(uid, on, sub) {
      const u = verifiedUser(), db = load(), s = db.subs[uid];
      if (u.uid !== uid || !s || s.until <= Date.now()) fail("permission-denied");
      (db.renewals || (db.renewals = {}))[uid] = { uid, autoRenew: on, at: Date.now(), until: s.until, inTime: Date.now() <= s.until - cfg.cancelNoticeHours * 36e5, done: false };
      save(db);
    },
    async claim(uid, steps) {
      if (!steps.length) return;
      verifiedUser(); const db = load(), s = revive(db.subs[uid]);
      const p = db.pools[uid] || (db.pools[uid] = { uid, credits: 0, grants: 0, used: 0 });
      for (const st of steps) {                     // same checks as firestore.rules
        const g = s && s.schedule[p.grants];
        if (!g || g.at > new Date() || s.until <= new Date() || st.grants !== p.grants + 1 || st.credits !== topUp(p.credits, g.n, capOf(s, cfg))) fail("permission-denied");
        p.grants = st.grants; p.credits = st.credits;
      }
      save(db);
    },
    async saveKyc(uid, data, isNew) {
      const u = verifiedUser(), db = load();
      if (u.phone !== "+91" + data.phone) fail("permission-denied");          // the number must be verified by OTP first (Read me rule 45)
      db.phones[data.phone] = uid;
      db.users[uid] = { ...(db.users[uid] || {}), ...data, kycDone: true, updated: Date.now(), ...(isNew ? { created: Date.now() } : {}) };
      save(db);
    },
    async request(uid, kind, data, img) {
      verifiedUser(); const db = load(), m = monthKey();
      const admin = cfg.adminEmails.includes(verifiedUser().email);
      if (kind === "test" ? !admin : (!db.users[uid] || !db.users[uid].kycDone || verifiedUser().phone !== "+91" + db.users[uid].phone)) fail("permission-denied");
      let fileId = ""; if (img) { fileId = id(); db.files[fileId] = { uid, img }; }
      const body = { uid, kind, m, title: data.title, notes: data.notes || "", home: data.home || "", fileId, status: "new", link: "", created: Date.now() };
      let rid;
      if (kind === "demo") { rid = "demo_" + uid; if (db.requests[rid]) fail("permission-denied"); db.requests[rid] = body; }
      else if (kind === "test") { rid = id(); db.requests[rid] = body; }
      else {
        const s = db.subs[uid], p = db.pools[uid];
        if (!s || new Date(s.until) <= new Date() || !p || p.credits < 1) fail("permission-denied");
        p.credits--; p.used++; rid = id(); db.requests[rid] = body;
      }
      save(db);
      simulateEngine(rid);
      return rid;
    },
    watchRequest(rid, cb) {
      let last = "";
      const tick = () => { const r = load().requests[rid], j = JSON.stringify(r || null); if (j !== last) { last = j; cb(r ? { id: rid, ...revive(r) } : null); } };
      tick(); const t = setInterval(tick, 400); return () => clearInterval(t);
    },
    async retryDemo(uid) { const db = load(), r = db.requests["demo_" + uid]; if (!r || r.status !== "returned") fail("permission-denied"); delete db.requests["demo_" + uid]; save(db); },
    async payment(uid, email, plan, ref) { const db = load(); if (db.payments[ref]) { const x = new Error("claim refused"); x.code = "claim-refused"; throw x; }
      db.payments[ref] = { uid, email, plan, ref, status: "new", created: Date.now() }; save(db); },

    async adminLoad() {
      const u = verifiedUser(); if (!cfg.adminEmails.includes(u.email)) fail("permission-denied");
      const db = load(), list = (o, f) => Object.entries(o).map(([k, v]) => ({ id: k, ...revive(v) })).filter(f || (() => true));
      const accounts = Object.values(db.accounts).map(a => ({ id: a.user.uid, ...a.user, created: a.created ? new Date(a.created) : null, lastSeen: a.lastSeen ? new Date(a.lastSeen) : null }));
      return { users: list(db.users), requests: list(db.requests), subs: list(db.subs), payments: list(db.payments), pools: list(db.pools), costs: list(db.costs || {}), renewals: list(db.renewals || {}), accounts };
    },
    async activate(uid, r, paymentId) {
      const db = load();
      db.subs[uid] = { plan: r.sub.plan, until: +new Date(r.sub.until), perMonth: r.sub.perMonth, cap: r.sub.cap, schedule: r.sub.schedule.map(g => ({ at: +new Date(g.at), n: g.n })), updated: Date.now() };
      if (r.pool) db.pools[uid] = { uid, ...r.pool };
      if (paymentId && db.payments[paymentId]) db.payments[paymentId].status = "done";
      const rn = (db.renewals || {})[uid];
      if (rn && rn.autoRenew === false && !rn.inTime) Object.assign(rn, { until: +new Date(r.sub.until), inTime: true, carried: true });
      else if (rn) delete db.renewals[uid];
      save(db);
    },
    async purge(reqs) { const db = load(); reqs.forEach(r => { r.kind === "demo" ? Object.assign(db.requests[r.id], DELETED) : delete db.requests[r.id]; if (r.fileId) delete db.files[r.fileId]; }); save(db); },
    async adminCreateUser(info) {
      const u = verifiedUser(); if (!cfg.adminEmails.includes(u.email)) fail("permission-denied");
      const db = load();
      if (db.phones[info.phone]) fail("phone-taken");
      if (Object.values(db.accounts).some(a => a.user.email === info.email)) fail("auth/email-already-in-use");
      const uid = "p_" + id();
      db.accounts[uid] = { pw: "", user: { uid, email: info.email, name: info.name, verified: true } };
      db.phones[info.phone] = uid;
      db.users[uid] = { ...info, kycDone: true, addedBy: "admin", created: Date.now(), updated: Date.now() };
      save(db); return uid;
    },
    async renewalDone(uid) { const db = load(); db.renewals[uid].done = true; save(db); },
    async updateRequest(rid, patch) { const db = load(); Object.assign(db.requests[rid], patch); save(db); },
    async file(fid) { return (load().files[fid] || {}).img || ""; },
    async model(mid) {
      const m = (load().models || {})[mid], u = cur();
      if (!m || (!m.approved && !(u && (m.uid === u.uid || (u.verified && cfg.adminEmails.includes(u.email)))))) fail("permission-denied");
      return { id: mid, ...m };
    },
    async premiumList() { return (load().config || {}).premium || null; },
    async savePremium(add, remove) { const db = load(), u = cur(); if (!(u && u.verified && cfg.adminEmails.includes(u.email))) fail("permission-denied");
      db.config = db.config || {}; db.config.premium = { add, remove, updated: Date.now(), by: u.email }; save(db); },
    async approve(rid, mid, link) { const db = load(); db.models[mid].approved = true; Object.assign(db.requests[rid], { status: "delivered", link, checked: true }); save(db); },
    async retryEngine(rid) { const db = load(); db.requests[rid].status = "new"; db.requests[rid].studioRetry = true; delete db.requests[rid].engine; save(db); },
    async refundModel(rid, uid) { const db = load(), p = db.pools[uid]; if (p) { p.credits = p.credits + 1; p.used = Math.max(0, p.used - 1); }
      Object.assign(db.requests[rid], { refunded: true, status: "delivered", title: "Not delivered: model returned" }); save(db); }
  };
}

/* Shrink a floor-plan photo so it fits in one Firestore document (< 900 KB). */
export async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  let w = bmp.width, h = bmp.height, max = 1800;
  for (let q = 0.85; ; q -= 0.12) {
    const s = Math.min(1, max / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", Math.max(q, 0.5));
    if (url.length < 880000 || max < 900) return url;
    if (q < 0.55) { max = Math.round(max * 0.75); q = 0.97; }
  }
}
