// "Upload first": a visitor can pick their sketch or 2D plan before signing in.
// The picture is shrunk and kept only in this browser (localStorage) until they send it,
// so it survives sign-in, email verification in another tab, and the move from the home page.
// No Firebase here: the home page loads this without the account code.

const KEY = "gr_pending_plan", DAYS = 3;

function shrink(file) {
  return createImageBitmap(file).then(bmp => {
    let max = 1800;
    for (let q = 0.85; ; q -= 0.12) {
      const s = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
      c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
      const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
      const url = c.toDataURL("image/jpeg", Math.max(q, 0.5));
      if (url.length < 880000 || max < 900) return url;
      if (q < 0.55) { max = Math.round(max * 0.75); q = 0.97; }
    }
  });
}

export async function savePending(file) {
  const url = await shrink(file);   // throws for HEIC and other unreadable images
  const rec = { url, name: (file.name || "my-plan").replace(/\.[^.]+$/, "") + ".jpg", at: Date.now() };
  try { localStorage.setItem(KEY, JSON.stringify(rec)); } catch { /* storage full or blocked: keep it for this page only */ }
  window.__grPending = rec;
  window.dispatchEvent(new CustomEvent("gr-pending"));
  return rec;
}

export function readPending() {
  let rec = window.__grPending || null;
  if (!rec) try { rec = JSON.parse(localStorage.getItem(KEY) || "null"); } catch { rec = null; }
  if (!rec || !rec.url || Date.now() - rec.at > DAYS * 864e5) { clearPending(); return null; }
  return rec;
}

export async function pendingFile() {
  const rec = readPending();
  if (!rec) return null;
  const b = await (await fetch(rec.url)).blob();
  return new File([b], rec.name, { type: "image/jpeg" });
}

export function clearPending() {
  window.__grPending = null;
  try { localStorage.removeItem(KEY); } catch { }
}

// The big "drop your plan here" card. opts.after(rec) runs once a picture is saved.
export function wireDrop(root, opts = {}) {
  const inp = root.querySelector("input[type=file]:not([capture])"), cam = root.querySelector("input[capture]");
  const msg = root.querySelector(".drop-msg"), thumb = root.querySelector(".drop-thumb");
  const say = (t, err) => { if (msg) { msg.textContent = t; msg.classList.toggle("err", !!err); } };
  const show = rec => {
    root.classList.add("has");
    if (thumb) { thumb.src = rec.url; thumb.hidden = false; }
    say(opts.doneText || "Got it! Your plan is saved.");
  };
  const take = async f => {
    if (!f) return;
    if (f.type && !f.type.startsWith("image/")) return say("Please choose a picture (JPG, PNG, WEBP…). For a PDF, take a screenshot of the plan page.", true);
    say("Saving your plan…");
    try { const rec = await savePending(f); show(rec); if (opts.after) opts.after(rec); }
    catch { say("We couldn't read this picture. iPhone HEIC photos aren't supported yet: please choose a JPG or PNG, or a screenshot.", true); }
  };
  [inp, cam].forEach(i => i && (i.onchange = () => { const f = i.files && i.files[0]; i.value = ""; take(f); }));
  root.querySelectorAll("[data-pick]").forEach(b => b.onclick = e => { e.preventDefault(); (b.dataset.pick === "camera" && cam ? cam : inp).click(); });
  root.addEventListener("dragover", e => { e.preventDefault(); root.classList.add("over"); });
  root.addEventListener("dragleave", () => root.classList.remove("over"));
  root.addEventListener("drop", e => { e.preventDefault(); root.classList.remove("over"); take(e.dataTransfer.files && e.dataTransfer.files[0]); });
  const rec = readPending();
  if (rec) show(rec);
}
