// Sketch / 2D plan upload with three sources: Camera, Google Drive and Local drive.
// uploadField() returns the HTML; wireUpload(root, cfg) makes it work and returns { file: () => File|null }.
// Camera: phones open the camera app (capture input); laptops get a live camera window (getUserMedia).
// Google Drive: Google Picker with the drive.file scope, so the site only sees the one file the customer picks.

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const CAM = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4 7.2 6H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3.2L15 4H9zm3 4.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"/></svg>`;
const DRIVE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#0066da" d="m3.4 18.6.9 1.6c.2.3.5.6.8.8l3.2-5.6H1.9c0 .4.1.7.3 1z"/><path fill="#00ac47" d="M12 8.4 8.8 2.8c-.3.2-.6.5-.8.8L2.2 13.9c-.2.3-.3.7-.3 1h6.4z"/><path fill="#ea4335" d="M19 21c.3-.2.6-.5.8-.8l.4-.6 1.8-3.1c.2-.3.3-.7.3-1h-6.4l1.4 2.7z"/><path fill="#00832d" d="M12 8.4 15.2 2.8c-.3-.2-.7-.3-1.1-.3H9.9c-.4 0-.8.1-1.1.3z"/><path fill="#2684fc" d="M15.7 15.4H8.3L5.1 21c.3.2.7.3 1.1.3h11.6c.4 0 .8-.1 1.1-.3z"/><path fill="#ffba00" d="m19 9-3-5.2c-.2-.3-.5-.6-.8-.8L12 8.4l3.7 7h6.4c0-.4-.1-.7-.3-1z"/></svg>`;
const DISK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm8 5-4 4h3v4h2v-4h3l-4-4z"/></svg>`;

const css = `
.up{display:grid;gap:10px}
.up [hidden]{display:none!important}
.up-btn{justify-self:start}
.up-menu{display:grid;gap:8px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
.up-menu[hidden]{display:none}
.up-opt{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:14px;border:1.5px solid var(--line,#ddd);background:#fff;font:700 15px Mulish,system-ui,sans-serif;color:var(--ink,#2b211b);cursor:pointer;text-align:left}
.up-opt:hover{border-color:var(--acc,#c4553a)}
.up-opt svg{width:26px;height:26px;flex:none;fill:var(--acc,#c4553a)}
.up-opt small{display:block;font-weight:500;font-size:12px;color:var(--soft,#6b5f57)}
.up-pick{display:flex;align-items:center;gap:12px;padding:10px;border-radius:14px;background:var(--bg,#f6f1ea)}
.up-pick[hidden]{display:none}
.up-pick img{width:72px;height:72px;object-fit:cover;border-radius:10px;background:#fff}
.up-pick b{display:block;word-break:break-all}
.up-cam{position:fixed;inset:0;z-index:1000;background:rgba(20,14,10,.92);display:grid;place-items:center;padding:16px}
.up-cam div{display:grid;gap:12px;max-width:720px;width:100%}
.up-cam video{width:100%;max-height:70vh;border-radius:14px;background:#000}
.up-cam .row{display:flex;gap:10px;flex-wrap:wrap;justify-content:center}
.up-cam .btn.ghost{color:#fff}`;

export function uploadField() {
  return `<div class="up" id="up">
    <button class="btn up-btn" type="button" id="upBtn" aria-expanded="false" aria-controls="upMenu">Upload</button>
    <div class="up-menu" id="upMenu" hidden role="group" aria-label="Choose where your sketch is">
      <button class="up-opt" type="button" data-src="camera">${CAM}<span>Camera<small>Take a photo now</small></span></button>
      <button class="up-opt" type="button" data-src="drive">${DRIVE}<span>Google Drive<small>Pick from your Drive</small></span></button>
      <button class="up-opt" type="button" data-src="local">${DISK}<span>Local drive<small>Files on this phone or computer</small></span></button>
    </div>
    <div class="up-pick" id="upPick" hidden aria-live="polite"><img alt="" id="upThumb"><div><b id="upName"></b><span class="sub" id="upFrom"></span><br><button class="btn ghost small" type="button" id="upChange" style="margin-top:6px">Change</button></div></div>
    <input type="file" accept="image/*" id="upLocal" hidden>
    <input type="file" accept="image/*" capture="environment" id="upShot" hidden>
  </div>`;
}

let gisToken = null, gisExpiry = 0, tokenClient = null, tokenWait = null, driveLoad = null;
// Load Google's sign-in and Picker code ahead of time, so the pop-up opens straight from the customer's tap
function prepareDrive(D) {
  return driveLoad || (driveLoad = (async () => {
    await Promise.all([loadScript("https://accounts.google.com/gsi/client"), loadScript("https://apis.google.com/js/api.js")]);
    await new Promise((ok, bad) => window.gapi.load("picker", { callback: ok, onerror: bad }));
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: D.clientId, scope: "https://www.googleapis.com/auth/drive.file",
      callback: r => { const w = tokenWait; tokenWait = null; if (!w) return; r && r.access_token ? w.ok(r) : w.bad(new Error(r && r.error || "token")); },
      error_callback: e => { const w = tokenWait; tokenWait = null; if (w) w.bad(new Error(e && e.type === "popup_closed" ? "cancel" : (e && e.type) || "token")); }
    });
  })().catch(e => { driveLoad = null; throw e; }));
}
const loadScript = src => new Promise((ok, bad) => {
  if (document.querySelector(`script[src="${src}"]`)) return ok();
  const s = document.createElement("script"); s.src = src; s.async = true; s.onload = ok; s.onerror = () => bad(new Error("script")); document.head.appendChild(s);
});
const phoneLike = () => matchMedia("(pointer: coarse)").matches && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

export function wireUpload(root, cfg, onError, onPick) {
  if (!document.getElementById("up-css")) { const st = document.createElement("style"); st.id = "up-css"; st.textContent = css; document.head.appendChild(st); }
  const q = s => root.querySelector(s), btn = q("#upBtn"), menu = q("#upMenu"), pick = q("#upPick");
  let chosen = null, thumbUrl = null;
  const D = cfg.drive || {};
  const driveReady = !!(D.clientId && D.apiKey && D.appId);

  const show = open => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); btn.hidden = !!chosen && !open; };
  const set = (file, from) => {
    chosen = file; if (thumbUrl) URL.revokeObjectURL(thumbUrl); thumbUrl = URL.createObjectURL(file);
    q("#upThumb").src = thumbUrl; q("#upName").textContent = file.name || "Photo"; q("#upFrom").textContent = from;
    pick.hidden = false; show(false); btn.hidden = true;
    if (onPick) onPick(file);
  };
  const fail = t => onError && onError(t);
  const isImage = f => !f.type || f.type.startsWith("image/");

  btn.onclick = () => show(menu.hidden);
  q("#upChange").onclick = () => { show(true); menu.querySelector(".up-opt").focus(); };
  if (!driveReady) { const o = menu.querySelector('[data-src="drive"] small'); o.textContent = "Coming soon"; }
  else prepareDrive(D).catch(e => console.warn("Drive not loaded yet", e));

  const fromInput = (inp, from) => inp.onchange = () => {
    const f = inp.files && inp.files[0]; inp.value = "";
    if (!f) return;
    if (!isImage(f)) return fail("Please choose an image (JPG, PNG, WEBP…). For a PDF, take a screenshot of the plan page.");
    set(f, from);
  };
  fromInput(q("#upLocal"), "From this device");
  fromInput(q("#upShot"), "Photo from camera");

  menu.querySelectorAll("[data-src]").forEach(o => o.onclick = async () => {
    const src = o.dataset.src;
    if (src === "local") return q("#upLocal").click();
    if (src === "camera") return phoneLike() || !navigator.mediaDevices?.getUserMedia ? q("#upShot").click() : liveCamera();
    if (!driveReady) return fail("Google Drive upload is being switched on. Please use Camera or Local drive for now.");
    try { o.disabled = true; await drivePick(); } catch (e) {
      console.warn(e);
      fail(e.message === "cancel" ? null : e.message === "popup_failed_to_open" ? "Your browser blocked the Google pop-up. Please allow pop-ups for griharambha.com and try again, or use Local drive."
        : e.message === "loading" ? "Google Drive is still loading. Please try again in a moment." : "Couldn't open Google Drive. Please try again, or use Local drive.");
    }
    finally { o.disabled = false; }
  });

  // Laptop / desktop: live camera window with a Take photo button
  async function liveCamera() {
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false }); }
    catch (e) {
      if (e && e.name === "NotAllowedError") return fail("Camera permission was blocked. Allow the camera for this site in your browser, or use Local drive.");
      if (e && e.name === "NotFoundError") return fail("No camera was found on this device. Please use Local drive or Google Drive.");
      return q("#upShot").click();
    }
    const box = document.createElement("div"); box.className = "up-cam"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Camera");
    box.innerHTML = `<div><video autoplay playsinline muted></video><div class="row"><button class="btn" type="button" data-k="shot">Take photo</button><button class="btn ghost" type="button" data-k="x">Cancel</button></div></div>`;
    document.body.appendChild(box);
    const v = box.querySelector("video"); v.srcObject = stream;
    const close = () => { stream.getTracks().forEach(t => t.stop()); box.remove(); document.removeEventListener("keydown", key); btn.focus(); };
    const key = e => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", key);
    box.querySelector('[data-k="x"]').onclick = close;
    box.querySelector('[data-k="shot"]').onclick = () => {
      const c = document.createElement("canvas"); c.width = v.videoWidth || 1280; c.height = v.videoHeight || 960;
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      c.toBlob(b => { close(); if (b) set(new File([b], `sketch-photo-${Date.now()}.jpg`, { type: "image/jpeg" }), "Photo from camera"); }, "image/jpeg", 0.92);
    };
    box.querySelector('[data-k="shot"]').focus();
  }

  // Google Drive: Google sign-in pop-up (drive.file scope) then the Picker, images only
  async function drivePick() {
    if (!gisToken || Date.now() > gisExpiry) {
      if (!tokenClient) { prepareDrive(D).catch(() => {}); throw new Error("loading"); }
      const t = await new Promise((ok, bad) => { tokenWait = { ok, bad }; tokenClient.requestAccessToken({ prompt: "" }); });
      gisToken = t.access_token; gisExpiry = Date.now() + (Number(t.expires_in || 3600) - 60) * 1000;
    }
    const doc = await new Promise((ok, bad) => {
      const P = window.google.picker;
      const view = new P.DocsView(P.ViewId.DOCS_IMAGES).setMimeTypes("image/png,image/jpeg,image/jpg,image/webp,image/gif,image/bmp,image/heic,image/heif").setIncludeFolders(true).setSelectFolderEnabled(false);
      new P.PickerBuilder().setAppId(D.appId).setOAuthToken(gisToken).setDeveloperKey(D.apiKey)
        .addView(view).addView(new P.DocsUploadView()).setTitle("Choose your sketch or floor plan").setOrigin(location.origin)
        .setCallback(d => { if (d.action === P.Action.PICKED) ok(d.docs[0]); else if (d.action === P.Action.CANCEL) bad(new Error("cancel")); })
        .build().setVisible(true);
    });
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.id)}?alt=media`, { headers: { Authorization: "Bearer " + gisToken } });
    if (!r.ok) throw new Error("download " + r.status);
    const b = await r.blob();
    const f = new File([b], doc.name || "drive-image", { type: b.type || doc.mimeType || "image/jpeg" });
    if (!isImage(f)) return fail("Please choose an image from Drive (JPG, PNG, WEBP…).");
    set(f, "From Google Drive");
  }

  return { file: () => chosen, set };
}
