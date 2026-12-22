/* blade walker — site script.
   All content comes from content/site.json and content/issues.json,
   which editors change through the content manager at /admin/. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const url = u => { u = String(u || ""); return /^(https:\/\/|\/(?![\/\\])|(?![a-z][a-z0-9+.-]*:)[^\/\\])/i.test(u) ? esc(u) : ""; };

/* default background for slides and covers without an image: a quiet field of cut-corner tiles */
const art = i => {
  const tint = i % 2 ? "#2de2e6" : "#ff2d87", id = "p" + Math.random().toString(36).slice(2, 9);
  const tile = "M8 6H78L90 18V54H20L8 42z"; /* the same clipped corners as the cards and buttons */
  return `<svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <pattern id="${id}" width="96" height="120" patternUnits="userSpaceOnUse" patternTransform="translate(${i * 31} ${i * 17})">
        <path d="${tile}" fill="none" stroke="#c9cee6" stroke-opacity=".085"/>
        <path d="${tile}" fill="none" stroke="#c9cee6" stroke-opacity=".085" transform="translate(48 60)"/>
        <path d="${tile}" fill="none" stroke="#c9cee6" stroke-opacity=".085" transform="translate(-48 60)"/>
        <path d="M78 6L90 18" stroke="${tint}" stroke-opacity=".5" stroke-width="1.5"/>
      </pattern>
      <radialGradient id="${id}g" cx=".72" cy=".3" r=".7"><stop stop-color="${tint}" stop-opacity=".13"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient>
    </defs>
    <rect width="1600" height="700" fill="#11131c"/><rect width="1600" height="700" fill="url(#${id}g)"/><rect width="1600" height="700" fill="url(#${id})"/>
  </svg>`;
};

const getJSON = p => fetch(p, { cache: "no-cache" }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });

/* ---------- banner slideshow ---------- */
const track = $("track"), dots = $("dots");
let slides = [], dotBtns = [], cur = 0, timer = null, paused = false;
const go = i => { if (!slides.length) return; cur = (i + slides.length) % slides.length; track.scrollTo({ left: slides[cur].offsetLeft, behavior: "smooth" }); };
const mark = () => { cur = Math.round(track.scrollLeft / (track.clientWidth || 1)); dotBtns.forEach((b, i) => b.setAttribute("aria-current", i === cur)); };
const stop = () => { clearInterval(timer); timer = null; };

function renderSlides(list) {
  if (!list.length) list = [{ title: "blade walker", text: "A digital literary magazine." }];
  track.innerHTML = list.map((s, i) => `
    <figure class="slide" style="margin:0" aria-roledescription="slide" aria-label="${i + 1} of ${list.length}">
      ${url(s.image) ? `<img src="${url(s.image)}" alt="${esc(s.alt || s.title)}">` : art(i)}
      <figcaption>${s.title ? `<h3>${esc(s.title)}</h3>` : ""}${s.text ? `<p>${esc(s.text)}</p>` : ""}</figcaption>
    </figure>`).join("");
  dots.innerHTML = list.map((s, i) => `<button aria-label="Slide ${i + 1}${s.title ? ": " + esc(s.title) : ""}"></button>`).join("");
  slides = [...track.children]; dotBtns = [...dots.children];
  dotBtns.forEach((b, i) => b.addEventListener("click", () => { go(i); stop(); }));
  dots.parentElement.hidden = slides.length < 2;
  mark();
  stop();
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && slides.length > 1)
    timer = setInterval(() => { if (!paused && !document.hidden) go(cur + 1); }, 6000);
}
track.addEventListener("scroll", () => requestAnimationFrame(mark), { passive: true });
$("prev").addEventListener("click", () => { go(cur - 1); stop(); });
$("next").addEventListener("click", () => { go(cur + 1); stop(); });
track.addEventListener("keydown", e => {
  if (e.key === "ArrowRight") { e.preventDefault(); go(cur + 1); stop(); }
  if (e.key === "ArrowLeft") { e.preventDefault(); go(cur - 1); stop(); }
});
const hero = track.parentElement;
hero.addEventListener("pointerenter", () => paused = true);
hero.addEventListener("pointerleave", () => paused = false);
hero.addEventListener("focusin", () => paused = true);
hero.addEventListener("focusout", () => paused = false);

/* ---------- mission ---------- */
function renderMission(m) {
  if (!m) return;
  if (m.lead) $("m-lead").textContent = m.lead;
  if (m.body) $("m-body").innerHTML = String(m.body).split(/\n\s*\n/).filter(p => p.trim()).map(p => `<p>${esc(p.trim())}</p>`).join("");
}

/* ---------- staff slideshow ---------- */
const strack = $("staff"), sprev = $("sprev"), snext = $("snext"), sdots = $("sdots");
let cards = [], sdotBtns = [], pages = 0;
const initials = n => String(n || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
const firstVisible = () => cards.findIndex(c => c.offsetLeft - strack.offsetLeft >= strack.scrollLeft - 4);
const perView = () => Math.max(1, Math.round(strack.clientWidth / ((cards[0]?.offsetWidth || 1) + 20)));
const toCard = i => cards.length && strack.scrollTo({ left: cards[Math.min(i, cards.length - 1)].offsetLeft - strack.offsetLeft, behavior: "smooth" });
const sgo = dir => toCard(Math.max(firstVisible() + dir * perView(), 0));
const buildDots = () => {
  const n = Math.ceil(cards.length / perView());
  if (n === pages) return;
  pages = n;
  sdots.innerHTML = Array.from({ length: n }, (_, p) => `<button aria-label="Page ${p + 1} of ${n}"></button>`).join("");
  sdotBtns = [...sdots.children];
  sdotBtns.forEach((b, p) => b.addEventListener("click", () => toCard(p * perView())));
  sdots.hidden = n < 2;
};
const supdate = () => {
  if (!cards.length) return;
  buildDots();
  const atEnd = strack.scrollLeft + strack.clientWidth >= strack.scrollWidth - 4;
  const page = atEnd ? pages - 1 : Math.floor(Math.max(firstVisible(), 0) / perView());
  sdotBtns.forEach((d, p) => d.setAttribute("aria-current", p === page));
  sprev.disabled = strack.scrollLeft < 4;
  snext.disabled = atEnd;
};
function renderStaff(list) {
  strack.innerHTML = list.map((p, i) => `
    <article class="card" aria-roledescription="slide" aria-label="${i + 1} of ${list.length}">
      <div class="shot">${url(p.photo) ? `<img src="${url(p.photo)}" alt="Headshot of ${esc(p.name)}" loading="lazy">` : `<span class="ini" aria-hidden="true">${esc(initials(p.name))}</span>`}</div>
      <div class="body"><h3>${esc(p.name)}</h3>${p.role ? `<span class="role">${esc(p.role)}</span>` : ""}<p>${esc(p.bio)}</p></div>
    </article>`).join("");
  cards = [...strack.children]; pages = 0;
  supdate();
}
sprev.addEventListener("click", () => sgo(-1));
snext.addEventListener("click", () => sgo(1));
strack.addEventListener("keydown", e => {
  if (e.key === "ArrowRight") { e.preventDefault(); sgo(1); }
  if (e.key === "ArrowLeft") { e.preventDefault(); sgo(-1); }
});
strack.addEventListener("scroll", () => requestAnimationFrame(supdate), { passive: true });
const sro = new ResizeObserver(supdate); sro.observe(strack);

/* ---------- issues ---------- */
const fmtDate = d => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ""));
  return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : "";
};
const coverHTML = it => url(it.cover)
  ? `<img src="${url(it.cover)}" alt="Cover of ${esc(it.title)}">`
  : art(Math.abs(Math.trunc(Number(it.number)) || 0)) + `<span class="cn">No. ${esc(it.number)}</span>`;
const pdfOf = it => url(it.pdf_url) || url(it.pdf);
const readAttrs = it => `href="${pdfOf(it)}" target="_blank" rel="noopener"`;

function renderIssues(list) {
  list = list.filter(it => it && it.title && pdfOf(it))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || (Number(b.number) - Number(a.number)));
  const c = list[0], rest = list.slice(1);
  $("current").innerHTML = c ? `<div class="wrap">
      <a ${readAttrs(c)} class="cover" aria-label="Read ${esc(c.title)}">${coverHTML(c)}</a>
      <div>
        <span class="tag">Current issue${c.number ? " · No. " + esc(c.number) : ""}</span>
        <h2>${esc(c.title)}</h2>
        <p class="meta">${esc(fmtDate(c.date))}</p>
        ${c.description ? `<p class="blurb">${esc(c.description)}</p>` : ""}
        <a class="btn" ${readAttrs(c)}>Read the issue (PDF)</a>
      </div></div>`
    : `<div class="wrap" style="display:block"><span class="tag">Issues</span><h2>The first issue is on its way.</h2><p class="meta">Check back soon.</p></div>`;
  $("archive").innerHTML = rest.length ? rest.map(it => `
    <article class="issue">
      <a class="cv" ${readAttrs(it)} aria-label="Read ${esc(it.title)}"><div class="cover">${coverHTML(it)}</div></a>
      <h3>${esc(it.title)}</h3>
      <p>${it.number ? "No. " + esc(it.number) + " · " : ""}${esc(fmtDate(it.date))}</p>
      <div class="row"><a ${readAttrs(it)}>Read PDF</a></div>
    </article>`).join("")
    : `<p class="empty">Past issues will appear here.</p>`;
}

/* ---------- page routing: #issues shows the Issues page ---------- */
const homeEls = [...document.querySelectorAll(".home")], issuesView = $("issues-view");
const navIssues = document.querySelector('nav a[href="#issues"]');
const route = () => {
  const onIssues = location.hash === "#issues";
  homeEls.forEach(el => el.hidden = onIssues);
  issuesView.hidden = !onIssues;
  onIssues ? navIssues.setAttribute("aria-current", "page") : navIssues.removeAttribute("aria-current");
  if (onIssues) scrollTo(0, 0);
  else if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  supdate();
};
addEventListener("hashchange", route);
route();

/* ---------- load content ---------- */
getJSON("content/site.json").then(d => {
  renderSlides(d.slides || []);
  renderMission(d.mission);
  renderStaff(d.staff || []);
}).catch(() => renderSlides([]));

getJSON("content/issues.json")
  .then(d => renderIssues(d.issues || []))
  .catch(() => { $("current").innerHTML = `<div class="wrap" style="display:block"><h2>Issues</h2><p class="meta">Issues couldn't load. Try refreshing the page.</p></div>`; $("archive").innerHTML = ""; });
}
