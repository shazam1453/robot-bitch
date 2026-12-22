/* blade walker: the public submission form. Text comes from content/site.json. */
{
const $ = id => document.getElementById(id);
const show = (title, ...lines) => {
  $("form").hidden = true; $("note").hidden = false; $("note").replaceChildren();
  if (title) { const h = document.createElement("h2"); h.textContent = title; $("note").append(h); }
  for (const l of lines) { const p = document.createElement("p"); p.textContent = l; $("note").append(p); }
};
const say = (t, err) => { $("msg").textContent = t; $("msg").className = err ? "full err" : "full"; };

fetch("content/site.json", { cache: "no-cache" }).then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => {
  const s = d.submissions || {};
  $("guide").replaceChildren(...String(s.guidelines || "").split(/\n\s*\n/).filter(x => x.trim()).map(x => { const p = document.createElement("p"); p.textContent = x.trim(); return p; }));
  if (!s.open) return show("Not open yet", s.closed_message || "Submissions are closed right now.");
  $("note").hidden = true; $("form").hidden = false;
}).catch(() => show("", "This page couldn't load. Try refreshing it."));

const IMAGE = /\.(jpe?g|png|webp|gif)$/i;
let peek = "";
const preview = () => { const f = $("file").files[0]; URL.revokeObjectURL(peek); peek = f && IMAGE.test(f.name) ? URL.createObjectURL(f) : ""; $("peek").hidden = !peek; if (peek) $("peek").src = peek; };
$("file").addEventListener("change", preview);

$("form").addEventListener("submit", async e => {
  e.preventDefault();
  const file = $("file").files[0];
  const image = file && IMAGE.test(file.name);
  if (file && !image && !/\.(pdf|docx?|rtf|txt)$/i.test(file.name)) return say("Please attach a JPG, PNG, WebP or GIF image, or a PDF, Word, RTF or text file.", true);
  if (file && file.size > (image ? 20 : 10) * 1024 * 1024) return say(`That file is over ${image ? 20 : 10} MB. Try saving a smaller version.`, true);
  const title = $("title").value.trim(), email = $("email").value.trim();
  $("go").disabled = true; say("Sending your work…");
  try {
    const r = await fetch("api/submit", { method: "POST", body: new FormData($("form")) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) throw new Error(d.error || "Something went wrong on our side. Please try again.");
    $("form").reset(); preview();
    show("We've got it", `Thank you for sending “${title}”.`, d.emailed ? `A confirmation is on its way to ${email}.` : "Your work arrived safely, but we couldn't send a confirmation email.", "We'll email you when we have a decision.");
    $("note").scrollIntoView({ block: "center" });
  } catch (err) { say(err instanceof TypeError ? "We couldn't reach the server. Check your connection and try again." : err.message, true); }
  finally { $("go").disabled = false; }
});
}
