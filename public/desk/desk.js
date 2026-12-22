/* blade walker: editors' desk. The server checks every request; 
   hiding buttons here is only for tidiness. All text from writers is inserted as plain text. */
{
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
const TABS = [["new", "New"], ["in_review", "In review"], ["accepted", "Accepted"], ["declined", "Declined"]];
const LABEL = Object.fromEntries(TABS), PAGE = 100;
const kind = r => r.genre === "art" ? "visual art" : r.genre;
const when = d => new Date(d).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
let me = null, team = [], rows = [], tab = "new", openId = null, seq = 0, toastT;

const toast = (t, err) => { clearTimeout(toastT); $("toast").textContent = t; $("toast").className = err ? "err" : ""; $("toast").hidden = false; toastT = setTimeout(() => $("toast").hidden = true, err ? 9000 : 4500); };
const view = id => { for (const v of ["auth", "subs", "site", "team"]) $(v).hidden = v !== id; $("nav").hidden = id === "auth"; 
  for (const [b, v] of [["t-subs", "subs"], ["t-site", "site"], ["t-team", "team"]]) v === id ? $(b).setAttribute("aria-current", "page") : $(b).removeAttribute("aria-current"); };
const authView = id => { view("auth"); for (const f of ["login", "setpass", "plain"]) $(f).hidden = f !== id; };
const plain = (t, p) => { $("p-title").textContent = t; $("p-text").textContent = p; authView("plain"); };
const nameOf = email => team.find(t => t.email === email)?.name || email;
/* run an action with its button disabled and any error shown */
const run = async (btn, fn) => { if (btn) { btn.disabled = true; $("toast").hidden = true; } try { return await fn(); } catch (e) { toast(e.message || "Something went wrong. Try again.", true); } finally { if (btn) btn.disabled = false; } };
async function api(method, path, data) {
  const form = data instanceof FormData;
  let r; try { r = await fetch("/api/" + path, { method, headers: data && !form ? { "Content-Type": "application/json" } : {}, body: form ? data : data ? JSON.stringify(data) : undefined }); }
  catch { throw new Error("The server couldn't be reached. Check your connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.error || "Something went wrong. Try again."); e.status = r.status; if (r.status === 401 && me) { me = null; authView("login"); } throw e; }
  return d;
}

start();

function start() {
  let token = (location.hash.match(/^#set=([\w-]+)$/) || [])[1]; /* invite and password-reset links */
  if (token) history.replaceState(null, "", location.pathname);

  async function enter() {
    if (token) return authView("setpass");
    try { const d = await api("GET", "me"); team = d.team; me = d.me; } catch (e) { authView("login"); if (e.status !== 401) throw e; return; }
    view("subs"); $("invite").hidden = me.role !== "admin"; drawTabs(); await load();
  }
  $("login").addEventListener("submit", e => { e.preventDefault(); run(e.submitter, async () => {
    await api("POST", "login", { email: $("l-email").value, password: $("l-pass").value }); $("l-pass").value = "";
    if (changed().length) { const d = await api("GET", "me"); me = d.me; team = d.team; view("site"); drawSite(); } else await enter(); /* keep unpublished edits after a timed-out login */
  }); });
  $("forgot").addEventListener("click", e => run(e.target, async () => {
    if (!$("l-email").value.trim() || !$("l-email").checkValidity()) { $("l-email").focus(); throw new Error("Enter your email first."); }
    await api("POST", "forgot", { email: $("l-email").value }); toast("If that email has an account, a reset link is on its way.");
  }));
  $("setpass").addEventListener("submit", e => { e.preventDefault(); run(e.submitter, async () => {
    try { await api("POST", "set-password", { token, password: $("n-pass").value }); } catch (x) { if (x.status === 400 && /link/.test(x.message)) { token = null; authView("login"); } throw x; }
    token = null; $("n-pass").value = ""; await enter(); toast("Password saved.");
  }); });
  $("out").addEventListener("click", e => run(e.currentTarget, async () => { await api("POST", "logout", {}); location.reload(); }));
  $("t-subs").addEventListener("click", () => { view("subs"); run(null, load); });
  $("t-site").addEventListener("click", () => { view("site"); run(null, openSite); });
  $("t-team").addEventListener("click", () => { view("team"); drawTeam(); });

  /* ---------- list ---------- */
  function drawTabs() {
    $("tabs").replaceChildren(...TABS.map(([k, t]) => { const b = el("button", { type: "button", textContent: t, onclick: () => { tab = k; openId = null; drawTabs(); run(null, load); } }); b.setAttribute("aria-pressed", k === tab); return b; }));
  }
  async function load(more) {
    const mine = ++seq, from = more === true ? rows.length : 0;
    const got = await api("GET", "submissions?" + new URLSearchParams({ status: tab, genre: $("genre").value, q: $("q").value.trim(), offset: from }));
    if (mine !== seq) return;
    rows = from ? rows.concat(got) : got; $("more").hidden = got.length < PAGE;
    drawList(); await openSub(rows.some(r => r.id === openId) ? openId : null);
  }
  const tally = r => { const c = { yes: 0, maybe: 0, no: 0 }; r.votes.forEach(v => c[v.vote]++); return `${c.yes} yes, ${c.maybe} maybe, ${c.no} no`; };
  function drawList() {
    $("list").replaceChildren(...(rows.length ? rows.map(r => {
      const b = el("button", { type: "button", onclick: () => run(null, () => openSub(r.id)) }, el("b", { textContent: r.title }), el("span", { textContent: `${r.name} · ${kind(r)} · ${when(r.created_at)}` }), el("span", { textContent: r.votes.length ? tally(r) : "No votes yet" }), r.ai_check?.found.length ? el("span", { className: "flag", textContent: "AI marker found" }) : null);
      b.setAttribute("aria-current", r.id === openId); return el("li", {}, b);
    }) : [el("li", { className: "soft", textContent: "Nothing here." })]));
  }
  $("genre").addEventListener("change", () => run(null, load));
  let qT; $("q").addEventListener("input", () => { clearTimeout(qT); qT = setTimeout(() => run(null, load), 300); });
  $("more").addEventListener("click", e => run(e.target, () => load(true)));

  /* ---------- one submission ---------- */
  async function openSub(id) {
    openId = id; $("subs").classList.toggle("open", !!id); drawList();
    const box = $("detail"), r = rows.find(x => x.id === id);
    if (!r) { box.replaceChildren(el("p", { className: "soft", textContent: "Choose a submission to read it." })); return; }
    const notes = await api("GET", `submissions/${id}/notes`);
    if (openId !== id) return;
    const undecided = r.status === "new" || r.status === "in_review", mine = r.votes.find(v => v.editor_email === me.email)?.vote;
    const btn = (t, fn, cls = "btn ghost") => el("button", { type: "button", className: cls, textContent: t, onclick: e => run(e.currentTarget, fn) });
    const votes = ["yes", "maybe", "no"].map(v => { const b = btn(v[0].toUpperCase() + v.slice(1), async () => {
      await api("POST", `submissions/${id}/vote`, { vote: v === mine ? null : v });
      await load(); }, "btn ghost vote"); b.setAttribute("aria-pressed", v === mine); return b; });
    const body = el("textarea", { rows: 3, maxLength: 4000 });
    const parts = [
      el("button", { id: "back", type: "button", className: "link", textContent: "← Back to list", onclick: () => run(null, () => openSub(null)) }),
      el("div", { className: "block" }, el("h1", { textContent: r.title }), el("div", { className: "meta" }, ...[r.name, r.email, kind(r), "Sent " + when(r.created_at), LABEL[r.status]].map(t => el("span", { textContent: t })))),
      el("div", { className: "row" }, el("a", { className: "btn", href: `/api/submissions/${id}/file`, textContent: "Download " + r.file_name })),
      r.ai_check ? el("img", { className: "work", src: `/api/submissions/${id}/file?view=1`, alt: "Submitted image: " + r.title }) : null,
      r.ai_check ? aiBox(r, btn) : null,
      r.cover_note ? el("div", { className: "block" }, el("h3", { textContent: "Cover note" }), el("p", { className: "pre", textContent: r.cover_note })) : null,
      undecided ? el("div", { className: "block" }, el("h3", { textContent: "Your vote" }), el("div", { className: "row" }, ...votes)) : null,
      r.votes.length ? el("p", { className: "soft", textContent: r.votes.map(v => `${nameOf(v.editor_email)}: ${v.vote}`).join(" · ") }) : null,
      el("div", { className: "block" }, el("h3", { textContent: "Private notes" }),
        ...notes.map(n => el("div", { className: "note" }, el("p", { className: "soft", textContent: `${nameOf(n.editor_email)}, ${when(n.created_at)}` }), el("p", { textContent: n.body }),
          n.editor_email === me.email ? el("button", { type: "button", className: "link", textContent: "Delete note", onclick: e => run(e.currentTarget, async () => { await api("DELETE", "notes/" + n.id); await openSub(id); }) }) : null)),
        el("label", {}, "Add a note", body),
        btn("Save note", async () => { const t = body.value.trim(); if (!t) throw new Error("Write a note first."); await api("POST", `submissions/${id}/notes`, { body: t }); await openSub(id); })),
      undecided ? el("div", { className: "block" }, el("h3", { textContent: "Decision" }), el("div", { className: "row" },
        btn(r.status === "new" ? "Move to In review" : "Move back to New", async () => { await api("POST", `submissions/${id}/status`, { status: r.status === "new" ? "in_review" : "new" }); toast("Moved."); openId = null; await load(); }),
        btn("Accept…", async () => askDecision(r, "accepted")), btn("Decline…", async () => askDecision(r, "declined"))))
        : el("div", { className: "block" }, el("p", { textContent: `${LABEL[r.status]} by ${nameOf(r.decided_by)} on ${when(r.decided_at)}.` }),
          r.decision_email_at ? null : el("p", { textContent: "The email to the writer didn't go out." }), r.decision_email_at ? null : btn("Send the email…", async () => askDecision(r, r.status), "btn")),
      me.role === "admin" ? btn("Delete submission…", async () => sure("Delete this submission?", `“${r.title}” by ${r.name}, its file, notes and votes will be removed for good.`, "Delete", async () => { await api("DELETE", "submissions/" + id); openId = null; toast("Deleted."); await load(); }), "link") : null,
    ];
    box.replaceChildren(...parts.filter(Boolean));
  }

  function aiBox(r, btn) {
    const c = r.ai_check, site = el("a", { href: "https://synthid.com", target: "_blank", rel: "noopener", textContent: "synthid.com" });
    const lines = c.found.length ? c.found.map(t => el("p", { className: "flag", textContent: t })) : [el("p", { textContent: "No AI markers found. That doesn't prove a person made it: markers can be removed, and many AI tools don't add any." })];
    if (c.signed && !c.found.length) lines.push(el("p", { textContent: "The file has signed Content Credentials, which some cameras and editing apps add. They don't mention AI." }));
    lines.push(el("p", { className: "soft", textContent: { found: "", none: "Checked for OpenAI's SynthID watermark: not found.", failed: "The SynthID check for OpenAI images didn't finish. Try again in a few minutes." }[c.synthid] ?? "The file's labels were checked, but not the SynthID watermark." }));
    lines.push(el("p", { className: "soft" }, "For images from Google Gemini and other tools that use SynthID, download the image and check it at ", site, "."));
    return el("div", { className: "block ai" }, el("h3", { textContent: "AI markers" }), ...lines.filter(l => l.textContent),
      el("div", { className: "row" }, btn("Check again", async () => { await api("POST", `submissions/${r.id}/check`, {}); toast("Checked."); await load(); })));
  }

  const TEXT = {
    accepted: r => `Hi ${r.name},\n\nWe loved "${r.title}" and would be honored to publish it in blade walker.\n\nIf it's still available, please reply to this email to confirm. We'll follow up with a proof, a request for your bio, and publication details.\n\nThank you for trusting us with your work.\n\nThe editors\nblade walker`,
    declined: r => `Hi ${r.name},\n\nThank you for sending us "${r.title}". We read it with care, but we've decided not to take it for blade walker.\n\nWe're grateful you shared it with us, and we wish you the best in finding it the right home.\n\nThe editors\nblade walker`,
  };
  function askDecision(r, status) {
    const verb = r.decided_at ? "Send the email" : status === "accepted" ? "Accept and send" : "Decline and send";
    $("d-title").textContent = `${status === "accepted" ? "Accept" : "Decline"} “${r.title}”`; $("d-to").textContent = `This goes to ${r.name} at ${r.email} right away. A decision can't be undone.`;
    $("d-msg").value = TEXT[status](r); $("d-go").textContent = verb;
    $("d-go").onclick = e => run(e.currentTarget, async () => { const d = await api("POST", `submissions/${r.id}/decide`, { status, message: $("d-msg").value }); $("decide").close(); toast(d.emailed ? "Decision saved and email sent." : "Decision saved, but the email didn't send. Open the piece to try again.", !d.emailed); openId = null; await load(); });
    $("decide").showModal();
  }
  function sure(t, p, b, fn) { $("s-title").textContent = t; $("s-text").textContent = p; $("s-go").textContent = b; $("s-go").onclick = e => run(e.currentTarget, async () => { $("sure").close(); await fn(); }); $("sure").showModal(); }

  /* ---------- website ---------- */
  const SECTIONS = {
    issues: { name: "Issues", file: "issues", list: d => d.issues, one: "issue", label: i => i.title ? `No. ${i.number || "?"}: ${i.title}` : "New issue", blank: () => ({ title: "", number: Math.max(0, ...web.issues.data.issues.map(i => +i.number || 0)) + 1, date: "", description: "", pdf: "", pdf_url: "", cover: "" }), top: true,
      hint: "The issue with the latest release date shows as the current issue.",
      fields: [["title", "Title"], ["number", "Issue number", "number"], ["date", "Release date", "date"], ["description", "Short description", "area"], ["pdf", "PDF", "pdf", "Up to 50 MB. Smaller files open faster for readers."], ["pdf_url", "Or a link to the PDF", "url", "Only if the file is stored somewhere else. Starts with https://"], ["cover", "Cover image", "image", "Optional. Tall images (3:4) work best."]] },
    slides: { name: "Banner", file: "site", list: d => d.slides, one: "slide", label: s => s.title || "Untitled slide", blank: () => ({ image: "", alt: "", title: "", text: "" }),
      fields: [["image", "Image", "image", "Wide images (about 1600×700) work best. Leave it empty for the default pattern."], ["alt", "Image description", "", "For readers who can't see the image."], ["title", "Caption title"], ["text", "Caption text"]] },
    mission: { name: "Mission", file: "site", obj: d => d.mission ??= {}, fields: [["lead", "Opening line", "area"], ["body", "Body", "big", "Leave a blank line between paragraphs."]] },
    staff: { name: "Who we are", file: "site", list: d => d.staff, one: "person", label: p => p.name || "New person", blank: () => ({ name: "", role: "", photo: "", bio: "" }),
      hint: "People appear on the site in this order.", fields: [["name", "Name"], ["role", "Role"], ["photo", "Headshot", "image", "Optional. Initials show until there's a photo."], ["bio", "Bio", "area"]] },
    submissions: { name: "Submissions page", file: "site", obj: d => d.submissions ??= {}, fields: [["open", "Open for submissions", "check"], ["guidelines", "Guidelines", "big", "Leave a blank line between paragraphs."], ["closed_message", "Message when closed"]] },
  };
  let web = null, sec = "issues", saved = {}, openItem = null;
  const changed = () => web ? ["site", "issues"].filter(k => JSON.stringify(web[k].data) !== saved[k]) : [];
  const setWeb = d => { web = d; web.site.data.slides ??= []; web.site.data.staff ??= []; web.issues.data.issues ??= []; for (const k of ["site", "issues"]) saved[k] = JSON.stringify(web[k].data); };
  addEventListener("beforeunload", e => { if (changed().length) e.preventDefault(); });
  async function openSite() { if (!changed().length) { if (!web) $("sbody").textContent = "Loading…"; setWeb(await api("GET", "site")); } drawSite(); }
  const drawBar = () => { $("bar").hidden = !changed().length; $("b-text").textContent = "You have unpublished changes."; };
  function drawSite() {
    $("stabs").replaceChildren(...Object.entries(SECTIONS).map(([k, s]) => { const b = el("button", { type: "button", textContent: s.name, onclick: () => { sec = k; openItem = null; drawSite(); } }); b.setAttribute("aria-pressed", k === sec); return b; }));
    const S = SECTIONS[sec], data = web[S.file].data; drawBar();
    if (S.obj) return $("sbody").replaceChildren(fieldsFor(S, S.obj(data)));
    const items = S.list(data), order = items.map((_, i) => i);
    if (S.top) order.sort((a, b) => String(items[b].date || "9").localeCompare(String(items[a].date || "9")));
    const move = (i, to) => { const [x] = items.splice(i, 1); items.splice(to, 0, x); openItem = x; drawSite(); };
    $("sbody").replaceChildren(...[S.hint ? el("p", { className: "soft", textContent: S.hint }) : null,
      el("button", { type: "button", className: "btn", textContent: "Add " + S.one, onclick: () => { const x = S.blank(); items.push(x); openItem = x; drawSite(); $("sbody").querySelector("details[open] input:not([type=file])")?.focus(); } }),
      ...order.map(i => { const it = items[i], sum = el("summary", { textContent: S.label(it) });
        const small = (t, fn, off) => el("button", { type: "button", className: "link", textContent: t, disabled: !!off, hidden: !!off, onclick: fn });
        return el("details", { className: "item", open: openItem === it }, sum, fieldsFor(S, it, () => sum.textContent = S.label(it)),
          el("div", { className: "row" }, S.top ? null : small("Move up", () => move(i, i - 1), i === 0), S.top ? null : small("Move down", () => move(i, i + 1), i === items.length - 1),
            small("Remove", () => sure(`Remove “${S.label(it)}”?`, "It comes off the site when you publish.", "Remove", async () => { items.splice(items.indexOf(it), 1); drawSite(); })))); })].filter(Boolean));
  }
  const src = p => /^https:/.test(p) ? p : "/" + encodeURI(p);
  function fieldsFor(S, obj, after) {
    const touch = () => { after?.(); drawBar(); };
    return el("div", { className: "fields" }, ...S.fields.map(([k, label, type = "", hint]) => {
      const tip = hint ? el("small", { textContent: hint }) : null;
      if (type === "check") return el("label", { className: "check" }, el("input", { type: "checkbox", checked: obj[k] === true, onchange: e => { obj[k] = e.target.checked; touch(); } }), label);
      if (type === "image" || type === "pdf") {
        const box = el("div", { className: "pic" }), pick = el("input", { type: "file", accept: type === "pdf" ? ".pdf" : "image/jpeg,image/png,image/webp,image/gif" });
        const draw = () => box.replaceChildren(...(obj[k] ? [type === "image" ? el("img", { src: src(obj[k]), alt: "" }) : el("span", { textContent: obj[k].split("/").pop() }),
          el("button", { type: "button", className: "link", textContent: type === "pdf" ? "Remove PDF" : "Remove image", onclick: () => { obj[k] = ""; draw(); touch(); } })] : []));
        pick.addEventListener("change", () => run(pick, async () => { const f = pick.files[0]; if (!f) return; try { toast("Uploading…"); obj[k] = await sendFile(f, type); draw(); touch(); toast("Uploaded. Publish to put it on the site."); } finally { pick.value = ""; } }));
        draw(); return el("div", { className: "block" }, el("label", {}, label, pick, tip), box);
      }
      const big = type === "area" || type === "big";
      const inp = el(big ? "textarea" : "input", { value: obj[k] ?? "", oninput: e => { obj[k] = type === "number" ? Number(e.target.value) : e.target.value; touch(); } });
      if (big) inp.rows = type === "big" ? 10 : 3; else if (type) inp.type = type;
      return el("label", {}, label, inp, tip);
    }));
  }
  /* big photos are shrunk to 2400px so pages stay fast */
  async function shrink(f) {
    if (f.type === "image/gif" || f.size < 900000) return f;
    const bmp = await createImageBitmap(f).catch(() => { throw new Error("That image couldn't be read. Try a JPG or PNG."); }), k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
    const c = el("canvas", { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) }), x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, "image/jpeg", .86)); return b && b.size < f.size ? b : f;
  }
  async function sendFile(f, type) {
    const b = type === "image" ? await shrink(f) : f, form = new FormData();
    if (b.size > 50 * 1024 * 1024) throw new Error("That file is over 50 MB. Try a smaller version.");
    form.set("type", type); form.set("file", b, f.name); return (await api("POST", "upload", form)).path;
  }
  $("b-go").addEventListener("click", e => run(e.currentTarget, async () => {
    const bad = web.issues.data.issues.find(i => !i.title?.trim() || !i.date || !(i.pdf || i.pdf_url)); if (bad) { sec = "issues"; openItem = bad; drawSite(); throw new Error("Each issue needs a title, a release date and a PDF."); }
    const link = web.issues.data.issues.find(i => i.pdf_url && !/^https:\/\//.test(i.pdf_url)); if (link) { sec = "issues"; openItem = link; drawSite(); throw new Error("The PDF link has to start with https://"); }
    const keys = changed(); toast("Publishing…");
    const d = await api("POST", "site", { files: Object.fromEntries(keys.map(k => [k, { base: web[k].sha, data: web[k].data }])) });
    setWeb(d); openItem = null; drawSite(); toast("Published. It's live now.");
  }));
  $("b-undo").addEventListener("click", () => sure("Discard your changes?", "Everything goes back to what's on the site now.", "Discard", async () => { web = null; openItem = null; await openSite(); }));

  /* ---------- team ---------- */
  function drawTeam() {
    $("people").replaceChildren(...team.map(t => el("li", {}, el("div", {}, el("b", { textContent: t.name }), el("p", { className: "soft", textContent: `${t.email} · ${t.role}${t.joined ? "" : " · hasn't logged in yet"}` })),
      me.role === "admin" && t.email !== me.email ? el("button", { type: "button", className: "link", textContent: "Remove", onclick: () => sure(`Remove ${t.name}?`, "They lose access right away. Their notes and votes stay.", "Remove", async () => { await api("DELETE", "team/" + encodeURIComponent(t.email)); await reloadTeam(); }) }) : null)));
  }
  const reloadTeam = async () => { team = (await api("GET", "me")).team; drawTeam(); };
  $("invite").addEventListener("submit", e => { e.preventDefault(); run(e.submitter, async () => {
    const d = await api("POST", "team", { name: $("i-name").value, email: $("i-email").value, role: $("i-role").value });
    const name = $("i-name").value; $("invite").reset(); await reloadTeam();
    if (d.link) { $("i-link").hidden = false; $("i-text").textContent = `The invite email didn't send. Send this link to ${name} yourself. It works once, for a week:`; $("i-url").value = d.link; }
    else { $("i-link").hidden = true; toast(d.existing ? "Saved. They keep their existing password." : "Invite sent."); }
  }); });

  run(null, enter);
}
}
