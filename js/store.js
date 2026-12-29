// Data layer for the 3D plan service.
// Live: Firebase Auth + Firestore (rules in firestore.rules enforce the limits).
// Preview: on localhost with no Firebase config, a browser-only stand-in for testing.
const V = "10.12.2", CDN = `https://www.gstatic.com/firebasejs/${V}/`;

export function monthKey(d = new Date()) { return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; }
export function cleanPhone(p) { return String(p || "").replace(/\D/g, "").replace(/^(91|0)(?=\d{10}$)/, ""); }

export async function createStore(cfg) {
  if (cfg.firebase && cfg.firebase.apiKey) return firebaseStore(cfg);
  if (["localhost", "127.0.0.1"].includes(location.hostname)) return previewStore(cfg);
  return null; // not set up yet
}

function mapUser(u) {
  return u && { uid: u.uid, email: u.email || "", name: u.displayName || "", verified: !!u.emailVerified };
}

/* ---------------- Firebase ---------------- */
async function firebaseStore(cfg) {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(CDN + "firebase-app.js"), import(CDN + "firebase-auth.js"), import(CDN + "firebase-firestore.js")]);
  const app = initializeApp(cfg.firebase), auth = A.getAuth(app), db = F.getFirestore(app);
  const d = (...p) => F.doc(db, ...p), now = F.serverTimestamp;
  const get = async ref => { const s = await F.getDoc(ref); return s.exists() ? { id: s.id, ...s.data() } : null; };
  const all = async q => (await F.getDocs(q)).docs.map(s => ({ id: s.id, ...s.data() }));
  const toDate = t => t && (t.toDate ? t.toDate() : new Date(t));

  return {
    mode: "live",
    onUser: cb => A.onAuthStateChanged(auth, u => cb(mapUser(u))),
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
      const m = monthKey();
      const [profile, sub, demo, usage, requests] = await Promise.all([
        get(d("users", uid)), get(d("subscriptions", uid)), get(d("requests", "demo_" + uid)),
        get(d("usage", uid + "_" + m)),
        all(F.query(F.collection(db, "requests"), F.where("uid", "==", uid)))]);
      if (sub) sub.until = toDate(sub.until);
      requests.forEach(r => r.created = toDate(r.created));
      requests.sort((a, b) => (b.created || 0) - (a.created || 0));
      return { profile, sub, demo, used: usage ? usage.n : 0, requests };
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
      if (kind === "demo") return F.setDoc(d("requests", "demo_" + uid), body);
      const usage = await get(d("usage", uid + "_" + m));
      const b = F.writeBatch(db);
      b.set(d("usage", uid + "_" + m), { uid, m, n: (usage ? usage.n : 0) + 1 });
      b.set(F.doc(F.collection(db, "requests")), body);
      await b.commit();
    },
    payment: (uid, email, plan, ref) => F.addDoc(F.collection(db, "payments"), { uid, email, plan, ref, status: "new", created: now() }),

    /* admin */
    async adminLoad() {
      const [users, requests, subs, payments] = await Promise.all(
        ["users", "requests", "subscriptions", "payments"].map(c => all(F.collection(db, c))));
      requests.forEach(r => r.created = toDate(r.created));
      payments.forEach(p => p.created = toDate(p.created));
      subs.forEach(s => s.until = toDate(s.until));
      return { users, requests, subs, payments };
    },
    async activate(uid, plan, until, paymentId) {
      const b = F.writeBatch(db);
      b.set(d("subscriptions", uid), { plan, until: F.Timestamp.fromDate(until), updated: now() });
      if (paymentId) b.update(d("payments", paymentId), { status: "done" });
      await b.commit();
    },
    updateRequest: (id, patch) => F.updateDoc(d("requests", id), patch),
    file: async id => (await get(d("files", id)) || {}).img || ""
  };
}

/* ---------------- Preview (localhost only, data stays in this browser) ---------------- */
function previewStore(cfg) {
  const KEY = "grPreview";
  const load = () => JSON.parse(localStorage.getItem(KEY) || '{"accounts":{},"users":{},"phones":{},"requests":{},"usage":{},"subs":{},"payments":{},"files":{},"me":null}');
  const save = db => localStorage.setItem(KEY, JSON.stringify(db));
  const id = () => Math.random().toString(36).slice(2, 12);
  const listeners = new Set();
  const cur = () => { const db = load(); return db.me && db.accounts[db.me] ? db.accounts[db.me].user : null; };
  const emit = () => listeners.forEach(cb => cb(cur()));
  const fail = msg => { const e = new Error(msg); e.code = msg; throw e; };
  const verifiedUser = () => { const u = cur(); if (!u || !u.verified) fail("permission-denied"); return u; };
  const login = (db, email, name, verified) => {
    let acc = Object.values(db.accounts).find(a => a.user.email === email);
    if (!acc) { const uid = "p_" + id(); acc = db.accounts[uid] = { pw: "", user: { uid, email, name, verified } }; }
    db.me = acc.user.uid; save(db); emit();
  };
  const revive = o => o && JSON.parse(JSON.stringify(o), (k, v) => (k === "until" || k === "created") && v ? new Date(v) : v);

  return {
    mode: "preview",
    onUser(cb) { listeners.add(cb); setTimeout(() => cb(cur())); return () => listeners.delete(cb); },
    async google() { login(load(), "preview.user@griharambha.test", "Preview User", true); },
    async signUp(name, email, pw) {
      const db = load();
      if (Object.values(db.accounts).some(a => a.user.email === email)) fail("auth/email-already-in-use");
      const uid = "p_" + id(); db.accounts[uid] = { pw, user: { uid, email, name, verified: false } }; db.me = uid; save(db); emit();
    },
    async signIn(email, pw) {
      const db = load(), acc = Object.values(db.accounts).find(a => a.user.email === email);
      if (!acc || acc.pw !== pw) fail("auth/invalid-credential");
      db.me = acc.user.uid; save(db); emit();
    },
    async resendVerify() {},
    async refresh() { const db = load(); db.accounts[db.me].user.verified = true; save(db); emit(); return cur(); }, // simulates clicking the email link
    async reset() {},
    async signOut() { const db = load(); db.me = null; save(db); emit(); },

    async state(uid) {
      const db = load(), m = monthKey();
      const requests = Object.entries(db.requests).filter(([, r]) => r.uid === uid).map(([k, r]) => ({ id: k, ...revive(r) }))
        .sort((a, b) => b.created - a.created);
      return { profile: db.users[uid] || null, sub: revive(db.subs[uid]) || null, demo: db.requests["demo_" + uid] || null,
        used: (db.usage[uid + "_" + m] || { n: 0 }).n, requests };
    },
    async saveKyc(uid, data, isNew) {
      verifiedUser(); const db = load();
      if (db.phones[data.phone] && db.phones[data.phone] !== uid) fail("permission-denied");
      db.phones[data.phone] = uid;
      db.users[uid] = { ...(db.users[uid] || {}), ...data, kycDone: true, updated: Date.now(), ...(isNew ? { created: Date.now() } : {}) };
      save(db);
    },
    async request(uid, kind, data, img) {
      verifiedUser(); const db = load(), m = monthKey();
      if (!db.users[uid] || !db.users[uid].kycDone) fail("permission-denied");
      let fileId = ""; if (img) { fileId = id(); db.files[fileId] = { uid, img }; }
      const body = { uid, kind, m, title: data.title, notes: data.notes || "", home: data.home || "", fileId, status: "new", link: "", created: Date.now() };
      if (kind === "demo") { if (db.requests["demo_" + uid]) fail("permission-denied"); db.requests["demo_" + uid] = body; }
      else {
        const s = db.subs[uid], u = db.usage[uid + "_" + m] || { uid, m, n: 0 };
        if (!s || new Date(s.until) < new Date() || u.n >= cfg.modelsPerMonth) fail("permission-denied");
        u.n++; db.usage[uid + "_" + m] = u; db.requests[id()] = body;
      }
      save(db);
    },
    async payment(uid, email, plan, ref) { const db = load(); db.payments[id()] = { uid, email, plan, ref, status: "new", created: Date.now() }; save(db); },

    async adminLoad() {
      const u = verifiedUser(); if (!cfg.adminEmails.includes(u.email)) fail("permission-denied");
      const db = load(), list = (o, f) => Object.entries(o).map(([k, v]) => ({ id: k, ...revive(v) })).filter(f || (() => true));
      return { users: list(db.users), requests: list(db.requests), subs: list(db.subs), payments: list(db.payments) };
    },
    async activate(uid, plan, until, paymentId) {
      const db = load(); db.subs[uid] = { plan, until: until.getTime(), updated: Date.now() };
      if (paymentId && db.payments[paymentId]) db.payments[paymentId].status = "done"; save(db);
    },
    async updateRequest(rid, patch) { const db = load(); Object.assign(db.requests[rid], patch); save(db); },
    async file(fid) { return (load().files[fid] || {}).img || ""; }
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
