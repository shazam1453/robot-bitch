/* blade walker — site script.
   All content comes from content/site.json and content/issues.json,
   which editors change through the content manager at /admin/. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const url = u => { u = String(u || ""); return /^(https:\/\/|\/(?![\/\\])|(?![a-z][a-z0-9+.-]*:)[^\/\\])/i.test(u) ? esc(u) : ""; };

/* placeholder art for slides and covers without an image: a walker in a rainy neon city */
const SKIES = [["#160b2b", "#d01e6c", "#2de2e6", "#ffd84a"], ["#04161f", "#0c8f98", "#ff2d87", "#ffd84a"], ["#1c0d10", "#dc6b1c", "#2de2e6", "#ff2d87"], ["#0b0f30", "#4b45d8", "#ff2d87", "#2de2e6"]];
const art = i => {
  const [top, haze, n1, n2] = SKIES[i % SKIES.length], id = "a" + i + Math.random().toString(36).slice(2, 7);
  let seed = 97 + (i % SKIES.length) * 1013;
  const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return Math.round(a + (seed / 2147483647) * (b - a)); };
  /* one row of towers, with a gap left around the walker */
  const row = (fill, lo, hi, wMin, wMax, gap, lit) => {
    let d = "", win = "";
    for (let x = -20; x < 1620;) {
      const w = rnd(wMin, wMax), y = rnd(lo, hi);
      if (x + w < 960 - gap || x > 960 + gap) {
        d += `M${x} 540V${y}h${Math.round(w * .3)}v-${rnd(8, 34)}h${Math.round(w * .4)}V${y}H${x + w}V540z`;
        if (lit) for (let wy = y + 16; wy < 500; wy += 20) for (let wx = x + 10; wx < x + w - 12; wx += 16) if (rnd(0, 9) < 3) win += `M${wx} ${wy}h7v9h-7z`;
      }
      x += w + rnd(2, 16);
    }
    return `<path d="${d}" fill="${fill}"/><path d="${win}" fill="${n2}" fill-opacity=".55"/>`;
  };
  const sign = (x, y, h, c) => {
    let marks = "";
    for (let k = y + 14; k < y + h - 16; k += 30) marks += `M${x + 9} ${k}h22M${x + 9 + rnd(0, 16)} ${k}v16M${x + 9} ${k + 16}h${rnd(10, 22)}`;
    return `<g stroke="${c}" fill="none"><rect x="${x - 6}" y="${y - 6}" width="52" height="${h + 12}" stroke-width="14" stroke-opacity=".18"/><rect x="${x}" y="${y}" width="40" height="${h}" fill="#07080c" stroke-width="3"/><path d="${marks}" stroke-width="4"/></g>
      <rect x="${x + 4}" y="545" width="32" height="${Math.round(h * .5)}" fill="${c}" fill-opacity=".28"/>`;
  };
  let rain = "";
  for (let k = 0; k < 110; k++) { const l = rnd(18, 52); rain += `M${rnd(0, 1640)} ${rnd(-20, 690)}l-${Math.round(l * .28)} ${l}`; }
  return `<svg viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stop-color="${top}"/><stop offset="1" stop-color="${haze}"/></linearGradient></defs>
    <rect width="1600" height="545" fill="url(#${id})"/>
    <g opacity=".45">${row(top, 120, 330, 70, 150, 0, false)}</g>
    ${row("#0d0e17", 90, 380, 90, 190, 150, true)}
    <rect y="538" width="1600" height="162" fill="#07080c"/>
    <path d="M820 540h280l90 160H730z" fill="${haze}" fill-opacity=".38"/>
    ${sign(752, 210, 200, n1)}${sign(1136, 150, 260, n2)}${sign(1330, 270, 150, n1)}${sign(420, 190, 170, n2)}
    <g fill="#07080c"><path d="M868 392q92-92 184 0l-30-9-31 9-31-9-31 9-31-9z"/><path d="M957 330h5v120h-5z"/><circle cx="948" cy="414" r="15"/>
      <path d="M931 432l34-2 12 40 12 62-22 4-6 48-13 0 1-46-14 2-24 45-13-5 22-50-8-2z"/></g>
    <path d="M868 392q92-92 184 0" fill="none" stroke="${n1}" stroke-width="4"/>
    <path d="M966 432l12 38 11 61" fill="none" stroke="${n1}" stroke-width="3"/>
    <path d="${rain}" stroke="#fff" stroke-opacity=".28" stroke-width="2"/>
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
