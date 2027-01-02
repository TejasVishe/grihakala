// Opens a 3D plan made by the studio engine: view.html?m=<model id>
import { createStore } from "./store.js?v=202701021122";
import { poolStatus } from "./pool.js?v=202701021122";

const C = window.GR_CONFIG, box = document.getElementById("msg");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const say = h => { box.innerHTML = h; };
const help = `<p><a class="btn" href="plan.html#app">Go to my account</a></p><p class="sub">Need help? <a href="https://wa.me/${C.whatsapp}">WhatsApp us</a>.</p>`;

(async () => {
  const id = new URLSearchParams(location.search).get("m") || "";
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(id)) return say(`<h1 style="font-size:30px">This link is not complete</h1><p>Please open the link from your Griharambha account.</p>${help}`);
  const store = await createStore(C);
  if (!store) return say(`<h1 style="font-size:30px">Not available yet</h1>${help}`);
  const user = await new Promise(res => { let done = false; store.onUser(u => { if (!done) { done = true; res(u); } }); });   // let sign-in settle (admins can preview drafts)
  let m;
  try { m = await store.model(id); } catch { m = null; }
  if (!m) return say(`<h1 style="font-size:30px">This 3D plan isn't ready yet</h1><p>We'll message you on WhatsApp as soon as it is.</p>${help}`);
  const tpl = await (await fetch("3d/template.html", { cache: "no-cache" })).text();
  const title = String(m.title || "Your home").replace(/[<>&'"\\`$]/g, "").slice(0, 60) || "Your home";
  const plan = (typeof m.plan === "string" ? m.plan : JSON.stringify(m.plan)).replace(/</g, "\\u003c");
  // Premium designs (Read me rule 43): open to an active Monthly or Yearly plan (and the admin); everyone else sees them with a crown and a paywall
  const admin = !!(user && user.verified && C.adminEmails.includes(user.email));
  let premium = admin;
  if (!premium && user) { try { const st = await store.state(user.uid); premium = poolStatus(st.sub, st.pool, C).state === "active"; } catch { premium = false; } }
  // the admin's Premium marks (Read me rule 44), saved in config/premium
  let pl = null; try { pl = await store.premiumList(); } catch { pl = null; }
  const keys = a => (Array.isArray(a) ? a : []).filter(k => typeof k === "string").slice(0, 2000);
  const viewer = { premium, admin, payUrl: "plan.html?go=premium#app", prices: C.prices, premAdd: keys(pl && pl.add), premRemove: keys(pl && pl.remove),
    models: { monthly: C.plans.monthly.perMonth, yearly: C.plans.yearly.perMonth } };
  // the viewer's admin Save button calls this (the database rules refuse anyone but the admin)
  window.GR_PREMIUM_SAVE = admin ? (add, remove) => store.savePremium(keys(add), keys(remove)) : undefined;
  let html = tpl.split("__TITLE__").join(title).replace("__PLAN_DATA__", () => plan).replace("__LAYOUT__", "null")
    .replace("__VIEWER__", () => JSON.stringify(viewer).replace(/</g, "\\u003c"));
  const pill = (bg, t) => `<body><div style="position:fixed;z-index:99;top:8px;left:50%;transform:translateX(-50%);max-width:92vw;text-align:center;background:${bg};color:#fff;padding:6px 14px;border-radius:20px;font:600 13px system-ui">${t}</div>`;
  // the AI-draft note shows for 2 seconds when the plan opens, then fades away for good (the admin's draft warning stays)
  const fade = `<script>setTimeout(()=>{const p=document.getElementById("grNote");if(!p)return;p.style.transition="opacity .5s";p.style.opacity="0";setTimeout(()=>p.remove(),550)},2000)<\/script>`;
  if (!m.approved) html = html.replace("<body>", m.aiDraft ? pill("rgba(43,33,27,.88)", "AI draft · made by our servers from your sketch · sizes can be off by up to 6 in").replace("<div ", '<div id="grNote" ') + fade
    : pill("#c0392b", "Draft: only you (admin) can see this until you approve it"));
  // inside the account page's preview: a clean view (drag to look around); full screen keeps every control
  if (new URLSearchParams(location.search).has("embed")) html = html.replace("</head>", `<style>#bar,#zoom,#hint,#help,#room,#vidPanel,#tourBar,#tourEd,#tourRec,#catalog,#colorPanel,#premAdmin{display:none!important}#title{transform:scale(.85);transform-origin:top left}body>div:first-child{top:auto!important;bottom:8px}</style></head>`);
  document.open(); document.write(html); document.close();
})();
