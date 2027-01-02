// Signed-in badge at the top right of every page: the customer's initial, with My account, Dashboard (admin only)
// and Sign out. Visitors who are not signed in see a "Sign in" button (customers and the studio admin use the same one).
import { createStore } from "./store.js?v=202701021513";

const C = window.GR_CONFIG || {};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const css = `
.acct-in{font:700 14px Mulish,system-ui,sans-serif;text-decoration:none;padding:9px 16px;border-radius:999px;border:2px solid var(--ink,#2b211b);color:var(--ink,#2b211b);white-space:nowrap}
.acct-in:hover{background:var(--ink,#2b211b);color:var(--bg,#fff)}
.acct{position:relative;display:flex;align-items:center;gap:10px;margin-left:4px}
.acct-dash{font:700 13px Mulish,system-ui,sans-serif;text-decoration:none;padding:8px 12px;border-radius:999px;background:#2b211b;color:#fff;white-space:nowrap}
.acct-btn{position:relative;width:40px;height:40px;border-radius:50%;border:2px solid var(--acc,#c8553d);background:#fff;color:#2b211b;font:700 16px Mulish,system-ui,sans-serif;cursor:pointer;display:grid;place-items:center;padding:0}
.acct-btn img{width:100%;height:100%;border-radius:50%;object-fit:cover}
.acct-btn::after{content:"";position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:50%;background:#2e7d4f;border:2px solid #fff}
.acct-menu{position:absolute;right:0;top:50px;min-width:230px;background:#fff;color:#2b211b;border:1px solid #e4d9cc;border-radius:14px;box-shadow:0 12px 30px rgba(0,0,0,.14);padding:8px;z-index:50;font:500 14px Mulish,system-ui,sans-serif}
.acct-menu[hidden]{display:none}
.acct-menu .who{padding:8px 10px 10px;border-bottom:1px solid #efe6db;margin-bottom:6px;line-height:1.35}
.acct-menu .who small{display:block;color:#7a6a5d;font-size:12px;word-break:break-all}
.acct-menu a,.acct-menu button{display:block;width:100%;text-align:left;padding:9px 10px;border-radius:9px;text-decoration:none;color:inherit;background:none;border:0;font:inherit;cursor:pointer}
.acct-menu a:hover,.acct-menu button:hover,.acct-menu a:focus-visible,.acct-menu button:focus-visible{background:#f6efe6}
.acct-tag{display:inline-block;margin-top:4px;font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;background:#e7f3eb;color:#2e7d4f}
@media(max-width:620px){.acct-dash{display:none}.acct{margin-left:0}.acct-in{padding:6px 12px;font-size:13px;border-width:1.5px}.acct-btn{width:34px;height:34px;font-size:14px}.acct-menu{top:44px;min-width:210px}}`;

(async () => {
  const wrap = document.querySelector("nav .wrap");
  if (!wrap) return;
  const store = await createStore(C);
  if (!store) return;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const box = document.createElement("div"); box.className = "acct"; box.hidden = true;
  wrap.insertBefore(box, wrap.querySelector("#menu"));        // before the mobile menu button on the home page
  store.onUser(u => {
    const navAcc = document.getElementById("navAcc");          // the plan page's own "My account" button: the badge replaces it
    if (navAcc) navAcc.style.display = u ? "none" : "";
    if (!u) {                                   // signed out: a Sign in button (the plan page already has its own)
      box.innerHTML = navAcc ? "" : `<a class="acct-in" href="plan.html#app">Sign in</a>`; box.hidden = !!navAcc; return;
    }
    const admin = u.verified && (C.adminEmails || []).includes(u.email);
    const name = u.name || u.email.split("@")[0], initial = (name.trim()[0] || "?").toUpperCase();
    box.innerHTML = `${admin ? `<a class="acct-dash" href="admin.html#dashboard">Dashboard</a>` : ""}
      <button class="acct-btn" type="button" aria-haspopup="true" aria-expanded="false" title="Signed in as ${esc(u.email)}" aria-label="Your account: signed in as ${esc(name)}">${esc(initial)}</button>
      <div class="acct-menu" role="menu" hidden>
        <div class="who"><b>${esc(name)}</b><small>${esc(u.email)}</small><span class="acct-tag">${admin ? "Studio admin" : "Signed in"}</span></div>
        <a role="menuitem" href="plan.html#app">My account</a>
        ${admin ? `<a role="menuitem" href="admin.html#dashboard">Dashboard</a><a role="menuitem" href="admin.html">Requests &amp; customers</a>` : ""}
        <button role="menuitem" type="button" data-out>Sign out</button></div>`;
    box.hidden = false;
    const btn = box.querySelector(".acct-btn"), menu = box.querySelector(".acct-menu");
    const show = on => { menu.hidden = !on; btn.setAttribute("aria-expanded", on); };
    btn.onclick = e => { e.stopPropagation(); show(menu.hidden); };
    box.querySelector("[data-out]").onclick = () => { show(false); store.signOut(); };
    document.addEventListener("click", e => { if (!box.contains(e.target)) show(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") show(false); });
  });
})();
