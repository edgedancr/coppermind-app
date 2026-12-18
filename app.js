// The screens. Reading only: nothing here writes to GitHub.
"use strict";
(() => {
  const VERSION = "0.2.6";
  const PREVIEW = !!document.querySelector('meta[name="cm-preview"]'); // Nicrosil's mobile preview on the desktop
  if (PREVIEW) window.addEventListener("message", (e) => { if (e.source === window.parent && e.data === "cm-reload") location.reload(); }); // Nicrosil's Reload keeps the page you're on
  const $ = (id) => document.getElementById(id);
  const bar = $("bar"), main = $("main"), tabs = $("tabs"), sheet = $("sheet"), toastEl = $("toast");

  /* ---------- small helpers ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = v; else if (k.startsWith("on")) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c);
    return el;
  }
  const ICONS = {
    check: "M5 12.5l4.5 4.5L19 7",
    map: "M12 3a3 3 0 100 6 3 3 0 000-6zM5 14a3 3 0 100 6 3 3 0 000-6zM19 14a3 3 0 100 6 3 3 0 000-6zM10.5 8.5l-4 6M13.5 8.5l4 6M8 17h8",
    back: "M15 5l-7 7 7 7", more: "M5 12h.01M12 12h.01M19 12h.01", search: "M11 4a7 7 0 100 14 7 7 0 000-14zM16 16l4.5 4.5",
    gear: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4", notes: "M6 3h9l4 4v14H6zM9 11h7M9 15h7", sync: "M19 8a8 8 0 00-14-1M5 3v4h4M5 16a8 8 0 0014 1M19 21v-4h-4", right: "M9 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18", edit: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
  };
  const LOGO = "M -161.19707,-1.8874443 V -79.964444 c 22.166,18.637 46.922,37.621 46.922,37.621 l 22.132996,-22.167 c 0,0 -40.038996,-25.523 -69.054996,-46.888996 v -143.076 l 279.99996,395.104 -10.77,-47.203004 -307.69096,-452.796996 v 212.379 c -21.332,-25.804 -50.807,-66.68 -53.221,-69.965 1.504,3.705 25.49,61.466 53.221,98.776 v 82.970996 l -83.637,-72.412996 v 33.812996 l 83.637,73.28499966 V 140.62856 H 3.4179256 L -43.020074,100.41856 -161.19707,-1.8874443 z m 0,102.3070043 V 33.147556 l 76.743996,67.272004 h -76.743996 z";
  const NS = "http://www.w3.org/2000/svg";
  function svg(box, d, tf) {
    const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", box); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); if (tf) p.setAttribute("transform", tf); s.append(p); return s;
  }
  const icon = (n) => { const s = svg("0 0 24 24", ICONS[n]); s.setAttribute("class", "ic"); return s; };
  const logo = () => {
    const s = svg("0 0 402.09796 500", LOGO, "translate(283.29507 359.37144)"); s.setAttribute("class", "logo");
    const g = document.createElementNS(NS, "linearGradient"); g.id = "lg"; g.setAttribute("x2", "1"); g.setAttribute("y2", "1");
    for (const [o, c] of [[0, "a"], [0.21, "b"], [0.32, "a"], [1, "c"]]) { const st = document.createElementNS(NS, "stop"); st.setAttribute("offset", o); st.setAttribute("class", "st-" + c); g.append(st); }
    s.prepend(g); return s;
  };
  let toastTimer;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add("on"); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("on"), 4200); }
  const day = (s) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ""); return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : s || ""; };
  const moment = (iso) => new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : `${Math.round(m / 1440)} days ago`; };
  const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

  /* ---------- the vault in memory ---------- */
  const V = { pages: new Map(), byName: new Map(), tree: [], head: null, checked: 0, back: null, atlas: null };
  const TIN = "The Tinmind/";
  const isTin = (p) => p.startsWith(TIN);
  const editable = (p) => isTin(p) || Review.reviewable(p); // pages that can be edited here; their raw text is kept on the phone
  const base = (p) => p.split("/").pop().replace(/\.md$/i, "");
  const collate = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
  const byTitle = (a, b) => collate(a.name, b.name);

  async function load() {
    const [rows, tree, head, checked] = await Promise.all([Store.all(), Store.meta("tree"), Store.meta("head"), Store.meta("checked")]);
    V.pages = new Map(); V.byName = new Map(); V.back = null; V.atlas = null;
    V.tree = tree || rows.map((r) => ({ path: r.path, sha: r.sha })); V.head = head; V.checked = checked || 0;
    for (const r of rows) {
      const { fm, body } = MD.split(r.text);
      V.pages.set(r.path, { path: r.path, sha: r.sha, name: base(r.path), fm, body, kind: kindOf(r.path), raw: editable(r.path) ? r.text : null });
    }
    for (const f of V.tree) {
      const file = f.path.split("/").pop(), k = file.replace(/\.md$/i, "").toLowerCase();
      for (const n of new Set([k, file.toLowerCase()])) { if (!V.byName.has(n)) V.byName.set(n, []); V.byName.get(n).push(f.path); }
    }
  }
  function kindOf(p) {
    if (p.startsWith("Wiki/")) return p.split("/")[1];
    if (p.startsWith("Sources/Source Cards/")) return "Source Cards";
    return p.split("/")[0];
  }
  const ONE = { Analyses: "Analysis", "Case Studies": "Case study", Concepts: "Concept", Frameworks: "Framework", Glossary: "Glossary term", Guides: "Guide", People: "Person", Prompts: "Prompt", Summaries: "Summary", Workflows: "Workflow", "Source Cards": "Source card", Perspectives: "Perspective", SCHEMAS: "Rule file" };
  const summaryOf = (pg) => {
    if (pg.sum === undefined) { const m = /^> ?\[!summary\][^\n]*\n((?:>[^\n]*(?:\n|$))*)/m.exec(pg.body); pg.sum = m ? MD.plain(m[1].replace(/^> ?/gm, "")) : ""; }
    return pg.sum;
  };
  /** The file a [[link]] points to, the way Obsidian picks it. */
  function resolve(page, from) {
    if (!page) return from;
    const want = page.toLowerCase();
    if (want.includes("/")) { const f = V.tree.find((x) => { const p = x.path.toLowerCase(); return p === want || p === want + ".md" || p.endsWith("/" + want) || p.endsWith("/" + want + ".md"); }); return f && f.path; }
    const c = V.byName.get(want);
    if (!c) return null;
    const dir = (from || "").split("/").slice(0, -1).join("/");
    return c.find((p) => p.split("/").slice(0, -1).join("/") === dir) || c.slice().sort((a, b) => a.split("/").length - b.split("/").length)[0];
  }
  function backlinks(path) {
    if (!V.back) {
      V.back = new Map();
      for (const pg of V.pages.values()) {
        if (pg.kind === "SCHEMAS") continue;
        const text = pg.body + "\n" + Object.values(pg.fm).flat().join("\n");
        for (const t of new Set(MD.links(text).filter((l) => l.page).map((l) => resolve(l.page, pg.path)))) if (t && t !== pg.path) { if (!V.back.has(t)) V.back.set(t, []); V.back.get(t).push(pg); }
      }
    }
    return (V.back.get(path) || []).slice().sort(byTitle);
  }
  /* ---------- topics (as on Nicrosil's atlas) ---------- */
  function atlas() {
    if (V.atlas) return V.atlas;
    const tp = V.pages.get("_topics.md"), A = Atlas.build(tp ? tp.body : "", V.pages, MD.links, resolve);
    const NO = A.topics.length; // "No topic yet" sorts last
    V.atlas = { B: A, map: null, topics: A.topics, of: (path) => { const k = A.of.has(path) ? A.of.get(path) : -1; return k >= 0 ? { name: A.topics[k].name, rank: k } : { name: "No topic yet", rank: NO }; }, has: !!tp };
    return V.atlas;
  }

  /* ---------- the desktop's touches: sparks, page-type colors, a one-time entrance ---------- */
  const KIND_COLORS = { Concepts: "#7aa2d6", Glossary: "#9ac28a", Frameworks: "#d6a76a", "Case Studies": "#d98a8a", People: "#c3a0d9", Summaries: "#8fb8b0", Prompts: "#d9cf7a", Workflows: "#8aa0b8", Guides: "#b8b08a", Analyses: "#cc9a7a", Perspectives: "#a8a8a8", "Source Cards": "#d99a62" };
  const tileAcc = (el, kind) => { if (KIND_COLORS[kind]) el.style.setProperty("--acc", KIND_COLORS[kind]); return el; };
  /** Copper and teal sparks drifting up the hero, as on the desktop's dashboard. Same place every time, so a redraw doesn't jump. */
  function sparks() {
    const box = h("span", { class: "sparks", "aria-hidden": "true" });
    for (let i = 0; i < 14; i++) {
      const s = h("span", { class: "spark" + (i % 3 === 1 ? " teal" : "") }), r = (n) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
      s.style.left = (4 + r(1) * 92).toFixed(1) + "%"; s.style.setProperty("--s", (2 + r(2) * 2.5).toFixed(1) + "px"); s.style.setProperty("--d", (7 + r(3) * 6).toFixed(1) + "s"); s.style.animationDelay = (-r(4) * 12).toFixed(1) + "s";
      box.append(s);
    }
    return box;
  }
  let introDone = false; // the home screen rises in once per launch, not on every redraw
  const intro = () => { if (introDone) return ""; introDone = true; return " intro"; };

  /* ---------- the review queue (as in Nicrosil's sidebar) ---------- */
  const SORTS = { clean: "Clean", flagged: "Flagged", type: "Type", topic: "Topic", az: "A–Z" };
  const GROUPS = ["Frameworks", "Concepts", "Case Studies", "Glossary", "People", "Summaries", "Prompts", "Workflows", "Guides", "Analyses", "Perspectives", "Source Cards"];
  const Q = { sort: "clean", auto: true, folded: [] }; // kept on this phone
  try { Object.assign(Q, JSON.parse(localStorage.getItem("cm-queue") || "{}")); } catch (e) {}
  if (!SORTS[Q.sort]) Q.sort = "clean";
  const keepQ = () => { try { localStorage.setItem("cm-queue", JSON.stringify(Q)); } catch (e) {} };
  let skipped = []; // skipped drafts go to the end until the app is closed, like the desktop's session
  const flagMemo = new Map();
  const flagsOf = (pg) => { const m = flagMemo.get(pg.path); if (m && m.sha === pg.sha) return m.flags; const flags = Review.flags(pg.raw || ""); flagMemo.set(pg.path, { sha: pg.sha, flags }); return flags; };
  const changesOf = (pg) => arr(pg.fm.changes_since_verified).map(String).filter(Boolean);
  const groupRank = (g) => { const i = GROUPS.indexOf(g); return i < 0 ? GROUPS.length : i; };
  /** Drafts in review order: pages changed since verified first, then the chosen order; skipped pages last, in the order they were skipped. */
  function queue() {
    const d = [...V.pages.values()].filter((p) => p.fm.status === "draft" && Review.reviewable(p.path));
    const byType = (x, y) => groupRank(x.kind) - groupRank(y.kind) || collate(x.name, y.name);
    const base = { clean: (x, y) => flagsOf(x).length - flagsOf(y).length || byType(x, y), flagged: (x, y) => flagsOf(y).length - flagsOf(x).length || byType(x, y), type: byType, topic: (x, y) => atlas().of(x.path).rank - atlas().of(y.path).rank || byType(x, y), az: (x, y) => collate(x.name, y.name) }[Q.sort];
    const cmp = (x, y) => (changesOf(y).length > 0) - (changesOf(x).length > 0) || base(x, y);
    skipped = skipped.filter((s) => d.some((p) => p.path === s));
    return d.filter((p) => !skipped.includes(p.path)).sort(cmp).concat(skipped.map((s) => d.find((p) => p.path === s)));
  }
  const drafts = queue;

  /* ---------- moving between screens ---------- */
  let at = 0;
  const scrolls = new Map(), memory = { q: "", scope: "All", sem: null };
  const pageUrl = (p, head) => "#/p/" + encodeURIComponent(p) + (head ? "?h=" + encodeURIComponent(head) : "");
  function go(url) {
    if (url === location.hash && !url.includes("?h=")) { scrollTo({ top: 0, behavior: "smooth" }); return; }
    scrolls.set(at, scrollY); at++;
    history.pushState({ at }, "", url); show();
  }
  let swallow = false;
  addEventListener("popstate", (e) => {
    if (swallow) { swallow = false; return; }
    if (Editor.isOpen()) { swallow = true; history.go(1); toast("Tap Close to leave the editor"); return; } // a back swipe must not lose an edit
    scrolls.set(at, scrollY); at = e.state ? e.state.at : 0; closeSheet(); show(scrolls.get(at) || 0); });
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#/']");
    if (a) { e.preventDefault(); closeSheet(); go(a.getAttribute("href")); return; }
    const f = e.target.closest("button.fn");
    if (f) footnote(+f.dataset.fn);
  });

  function show(y) {
    const [path, qs] = (location.hash.replace(/^#/, "") || "/").split("?");
    const part = path.split("/").slice(1).map((s) => { try { return decodeURIComponent(s); } catch (e) { return s; } });
    const opt = new URLSearchParams(qs || "");
    main.replaceChildren(); if (mapOff) { mapOff(); mapOff = null; }
    document.body.classList.toggle("mapping", part[0] === "map");
    const routes = { "": home, tin, course, p: page, browse, review, search, more, topics, topic, map: mapView, links: linkMap };
    document.body.classList.toggle("tin", part[0] === "tin" || part[0] === "course" || (part[0] === "p" && isTin(part[1] || "")));
    (routes[part[0]] || home)(part[1], opt);
    drawTabs(part[0] === "p" ? (isTin(part[1]) ? "tin" : "") : { course: "tin", browse: "", review: "", topics: "", topic: "", map: "", links: "" }[part[0]] ?? part[0]);
    const head = opt.get("h");
    if (y != null) scrollTo(0, y);
    else if (!(head && jump(head))) scrollTo(0, 0);
  }
  function jump(head) {
    const want = MD.key(head);
    const el = [...main.querySelectorAll(".md h1,.md h2,.md h3,.md h4,.md h5,.md h6")].find((x) => MD.key(x.textContent) === want);
    if (!el) return false;
    scrollTo(0, el.getBoundingClientRect().top + scrollY - bar.offsetHeight - 12);
    el.classList.add("lit"); return true;
  }
  function drawBar(title, right) {
    bar.replaceChildren(h("div", { class: "bar-in" },
      at > 0 ? h("button", { class: "ib", "aria-label": "Back", onclick: () => history.back() }, icon("back")) : h("a", { class: "ib", href: "#/", "aria-label": "Home" }, icon("back")),
      h("div", { class: "bar-t" }, title), right || h("span", { class: "ib" })));
    bar.hidden = false;
  }
  function drawTabs(on) {
    tabs.hidden = false;
    tabs.replaceChildren(...[["", "Coppermind", () => logo()], ["tin", "Tinmind", () => icon("notes")], ["search", "Search", () => icon("search")], ["more", "More", () => icon("gear")]]
      .map(([r, label, ic]) => h("a", { href: "#/" + r, class: r === on ? "on" : "", "aria-current": r === on ? "page" : null }, ic(), h("span", {}, label))));
  }
  const label = (t) => h("h2", { class: "lab" }, t);
  const row = (href, title, sub, o = {}) => h("a", { class: "row" + (o.draft ? " draft" : ""), href }, h("span", { class: "row-b" }, h("span", { class: "row-t" }, title), sub && h("span", { class: "row-s" }, sub)), o.end != null ? h("span", { class: "row-n" }, o.end) : null);
  const pageRow = (pg, sub) => row(pageUrl(pg.path), pg.name, sub !== undefined ? sub : summaryOf(pg), { draft: pg.fm.status === "draft" });
  const quote = (path, block) => { const p = V.pages.get(path); const m = p && new RegExp("```" + block + "\\n([\\s\\S]*?)\\n?```").exec(p.body); return m ? m[1].trim() : ""; };
  function stamp() {
    return h("button", { class: "stamp", id: "stamp", onclick: () => update(true) }, icon("sync"), h("span", {}, stampText()));
  }
  const stampText = () => (syncing ? "Checking GitHub…" : !V.head ? "Not synced yet" : `Last push ${moment(V.head.when)} · checked ${ago(V.checked)}`);
  const restamp = () => { const s = $("stamp"); if (s) { s.lastChild.textContent = stampText(); s.classList.toggle("spin", !!syncing); } };

  /* ---------- Coppermind ---------- */
  function home() {
    bar.hidden = true;
    const all = [...V.pages.values()], d = drafts();
    const counts = {};
    all.forEach((p) => { if (ONE[p.kind] && p.kind !== "SCHEMAS") counts[p.kind] = (counts[p.kind] || 0) + 1; });
    const recent = all.filter((p) => p.fm.verified_on && p.fm.status === "verified" && p.kind !== "SCHEMAS").sort((a, b) => b.fm.verified_on.localeCompare(a.fm.verified_on) || byTitle(a, b)).slice(0, 6);
    const q = quote("_dashboard.md", "coppermind-hero");
    main.append(h("div", { class: "hero card-hero" + intro() }, sparks(), logo(), h("h1", { class: "grad" }, "The Coppermind"), q && h("p", { class: "q" }, q), stamp()),
      h("a", { class: "find", href: "#/search" }, icon("search"), "Search the Coppermind"));
    if (d.length) main.append(h("a", { class: "panel review", href: "#/review" }, h("span", { class: "big" }, d.length), h("span", {}, h("b", {}, "Waiting for review"), h("small", {}, "Open the review queue")), icon("right")));
    main.append(label("Browse"), V.pages.has("_topics.md") ? h("a", { class: "panel topics-link", href: "#/topics" }, icon("map"), h("span", {}, h("b", {}, "Topics"), h("small", {}, "The atlas, and every page in each topic")), icon("right")) : "", h("div", { class: "grid" }, Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map((k) => tileAcc(h("a", { class: "tile", href: "#/browse/" + encodeURIComponent(k) }, h("span", {}, k), h("b", {}, counts[k])), k))));
    if (recent.length) main.append(label("Recently verified"), h("div", { class: "rows" }, recent.map((p) => pageRow(p, `${ONE[p.kind]} · ${day(p.fm.verified_on)}`))));
  }
  function browse(kind) {
    drawBar(kind);
    const list = [...V.pages.values()].filter((p) => p.kind === kind).sort(byTitle);
    const strip = (n) => n.replace(/^(SRC|Summary|ACH) - /, "");
    const title = h("h1", { class: "grad" }, kind);
    const input = h("input", { type: "search", class: "inp", placeholder: `Filter ${plural(list.length, "page")}`, "aria-label": "Filter", autocomplete: "off" });
    const box = h("div", {});
    const draw = () => {
      const q = input.value.trim().toLowerCase(), out = []; let last = null;
      for (const p of list) {
        if (q && !(p.name + " " + arr(p.fm.aliases).join(" ")).toLowerCase().includes(q)) continue;
        const c = strip(p.name)[0].toUpperCase(), l = /[A-Z]/.test(c) ? c : "0–9";
        if (l !== last && !q && list.length > 20) out.push(h("div", { class: "letter" }, l));
        last = l; const r = pageRow(p); r.querySelector(".row-t").textContent = strip(p.name); out.push(r);
      }
      box.replaceChildren(...(out.length ? out : [h("p", { class: "none" }, "No page has that in its title.")]));
    };
    input.addEventListener("input", draw); draw();
    main.append(title, list.length > 12 ? input : "", h("div", { class: "rows" }, box));
  }
  function review() {
    drawBar("Review queue");
    const all = [...V.pages.values()].filter((p) => Review.reviewable(p.path) && (p.fm.status === "draft" || p.fm.status === "verified"));
    const done = all.filter((p) => p.fm.status === "verified").sort(byTitle), order = queue(), pct = all.length ? Math.round((done.length / all.length) * 100) : 0;
    main.append(h("h1", { class: "grad" }, "Review queue"),
      h("div", { class: "q-bar", role: "progressbar", "aria-valuenow": String(pct), "aria-valuemin": "0", "aria-valuemax": "100" }, (() => { const f = h("div", { class: "q-fill" }); f.style.width = pct + "%"; return f; })()),
      h("p", { class: "lead" }, `${done.length} of ${all.length} pages verified (${pct}%)`),
      h("p", { class: "q-lab" }, "Order"), h("div", { class: "seg q-sort" }, Object.entries(SORTS).map(([k, t]) => h("button", { class: k === Q.sort ? "on" : "", "aria-pressed": String(k === Q.sort), onclick: () => { Q.sort = k; keepQ(); show(scrollY); } }, t))),
      h("label", { class: "q-auto" }, h("input", { type: "checkbox", checked: Q.auto, onchange: (e) => { Q.auto = e.target.checked; keepQ(); } }), "Open the next draft after verifying"),
      h("label", { class: "q-auto" }, h("input", { type: "checkbox", checked: Q.fx !== false, onchange: (e) => { Q.fx = e.target.checked; keepQ(); } }), "Play the verify animation"),
      order.length ? h("a", { class: "btn main", href: pageUrl(order[0].path) }, "Open next draft") : h("p", { class: "none" }, "The queue is empty."));
    if (Q.sort === "topic" && !atlas().has) main.append(h("p", { class: "lead sm" }, "_topics.md isn't on this phone yet, so every page is under No topic yet. Tap the sync line on the Home screen."));
    if (Q.sort === "topic") main.append(h("p", { class: "lead sm" }, "Topics are worked out from the links, as on the atlas. Source cards aren't on the atlas, so they're under No topic yet."));
    if (skipped.length) main.append(h("p", { class: "lead sm" }, `${plural(skipped.length, "page")} skipped for now: dimmed below, and opened after the others.`));
    const re = order.filter((p) => changesOf(p).length), nu = order.filter((p) => !changesOf(p).length);
    const list = (title, rows) => {
      const box = h("div", { class: "rows q-list" }), grouped = Q.sort === "type" || Q.sort === "topic", counts = {};
      const gOf = (p) => (Q.sort === "topic" ? atlas().of(p.path).name : p.kind);
      rows.forEach((p) => { counts[gOf(p)] = (counts[gOf(p)] || 0) + 1; });
      let last = null, hide = false;
      for (const p of rows) {
        if (grouped && gOf(p) !== last) {
          const g = gOf(p), key = Q.sort === "topic" ? `${title}|topic|${g}` : `${title}|${g}`, shut = Q.folded.includes(key);
          box.append(h("button", { class: "q-group" + (shut ? " shut" : ""), "aria-expanded": String(!shut), onclick: () => { Q.folded = shut ? Q.folded.filter((k) => k !== key) : Q.folded.concat(key); keepQ(); show(scrollY); } }, h("span", {}, g), h("span", { class: "row-n" }, counts[g])));
          last = g; hide = shut;
        }
        if (!hide) box.append(qRow(p, Q.sort !== "type"));
      }
      main.append(label(`${title} · ${rows.length}`), box);
    };
    if (re.length) list("Changed since verified", re);
    if (nu.length) list(re.length ? "New drafts" : "Drafts", nu);
    const rules = [...V.pages.values()].filter((p) => p.fm.status === "draft" && !Review.reviewable(p.path) && !isTin(p.path));
    if (rules.length) main.append(h("p", { class: "lead sm" }, `${plural(rules.length, "other draft")} (rules or vault files) can only be verified on the desktop: ${rules.map((p) => p.name).join(", ")}.`));
    if (done.length) main.append(h("details", { class: "fold" }, h("summary", {}, "Verified", h("span", { class: "row-n" }, done.length)), h("div", { class: "rows q-list q-done" }, done.map((p) => qRow(p, true, true)))));
  }
  /** One row of the queue: the name, its page type, and badges (R = changed since verified; A, G, Q, W = open flags; ✓ = none). */
  function qRow(p, type, quiet) {
    const fl = quiet ? [] : flagsOf(p), ch = quiet ? [] : changesOf(p), n = {};
    fl.forEach((f) => { n[f.kind] = (n[f.kind] || 0) + 1; });
    const short = { caution: "A", todo: "G", question: "Q", warning: "W" }, words = { caution: "accuracy check", todo: "gap", question: "question", warning: "warning" };
    const badges = quiet ? [] : [ch.length ? h("span", { class: "q-b q-b-r", "aria-label": `Changed since verified: ${plural(ch.length, "change")}` }, "R") : "",
      ...Object.keys(short).filter((k) => n[k]).map((k) => h("span", { class: "q-b q-b-" + k, "aria-label": plural(n[k], words[k]) }, short[k] + (n[k] > 1 ? n[k] : ""))),
      fl.length ? "" : h("span", { class: "q-b q-b-ok", "aria-label": "No open flags" }, "✓")];
    return h("a", { class: "row q-row" + (ch.length ? " has-changes" : fl.length ? " has-flags" : "") + (skipped.includes(p.path) ? " is-skipped" : ""), href: pageUrl(p.path) },
      h("span", { class: "row-b" }, h("span", { class: "row-t" }, p.name), type ? h("span", { class: "row-k" }, ONE[p.kind] || p.kind) : ""), h("span", { class: "q-bs" }, badges));
  }

  /** The topics in _topics.md, each with how far along its pages are. */
  function topics() {
    drawBar("Topics");
    const A = atlas(), pages = [...V.pages.values()].filter((p) => Atlas.inAtlas(p.path) && (p.fm.status === "draft" || p.fm.status === "verified"));
    const by = new Map(); pages.forEach((p) => { const r = A.of(p.path).rank; if (!by.has(r)) by.set(r, []); by.get(r).push(p); });
    main.append(h("h1", { class: "grad" }, "Topics"), h("p", { class: "lead" }, "The topics in _topics.md. As on the atlas, every wiki page and perspective joins the topic it is most closely linked to; anchor pages are pinned to theirs."),
      h("a", { class: "btn main", href: "#/map" }, "Open the atlas"));
    const rowFor = (name, desc, rank) => {
      const l = by.get(rank) || [], v = l.filter((p) => p.fm.status === "verified").length, d = l.length - v, pct = l.length ? Math.round((v / l.length) * 100) : 0;
      const fill = h("div", { class: "q-fill" }); fill.style.width = pct + "%";
      return h("a", { class: "topic-row", href: "#/topic/" + rank }, h("span", { class: "topic-n" }, name), desc ? h("span", { class: "row-s" }, MD.plain(desc)) : "",
        h("div", { class: "q-bar sm" }, fill), h("span", { class: "row-k" }, `${plural(l.length, "page")} · ${v} verified${d ? ` · ${d} waiting` : ""}`));
    };
    main.append(h("div", { class: "topic-list" }, A.topics.map((t, i) => rowFor(t.name, t.desc, i)), by.has(A.topics.length) ? rowFor("No topic yet", "Pages with no path of links to any anchor.", A.topics.length) : ""));
  }
  /** One topic: its anchors, then its drafts in queue order, then its verified pages. */
  function topic(k) {
    const A = atlas(), rank = Number(k), t = A.topics[rank], name = t ? t.name : "No topic yet";
    drawBar(name);
    const l = [...V.pages.values()].filter((p) => Atlas.inAtlas(p.path) && A.of(p.path).rank === rank);
    const anchors = t ? t.anchors.map((p) => V.pages.get(p)).filter(Boolean) : [];
    const order = queue(), d = order.filter((p) => l.includes(p) && !anchors.includes(p)), v = l.filter((p) => !anchors.includes(p) && !d.includes(p)).sort(byTitle);
    main.append(h("h1", { class: "grad" }, name), t && t.desc ? h("p", { class: "lead" }, MD.plain(t.desc)) : "", l.length ? h("a", { class: "btn", href: "#/map?t=" + rank }, "See it on the atlas") : "");
    if (anchors.length) main.append(label("Anchor pages"), h("div", { class: "rows q-list" }, anchors.map((p) => qRow(p, true, p.fm.status !== "draft"))));
    if (d.length) main.append(label(`Waiting for review · ${d.length}`), h("div", { class: "rows q-list" }, d.map((p) => qRow(p, true))));
    if (v.length) main.append(label(`Other pages · ${v.length}`), h("div", { class: "rows q-list q-done" }, v.map((p) => qRow(p, true, true))));
    if (!l.length) main.append(h("p", { class: "none" }, "No pages are in this topic."));
  }


  /* ---------- the atlas (Nicrosil's map, for a touch screen) ---------- */
  // The layout is the desktop's (atlas.js), shaped for a tall screen. Drag to move, pinch to zoom; tap a topic to look inside it, a page to trace its links.
  let mapOff = null;
  const PAGE_COLORS = { concept: "#7aa2d6", glossary: "#9ac28a", framework: "#d6a76a", "case-study": "#d98a8a", person: "#c3a0d9", summary: "#8fb8b0", prompt: "#d9cf7a", workflow: "#8aa0b8", guide: "#b8b08a", analysis: "#cc9a7a", perspective: "#a8a8a8" };
  const STATE_COLORS = { verified: "#5fae9e", rereview: "#ecb54e", draft: "#a65f2b", "": "#8a8178" };
  const STATE_LABELS = { verified: "Verified", rereview: "Changed since verified", draft: "Draft", "": "No status" };
  const stateOf = (pg) => (!pg ? "" : pg.fm.status === "verified" ? "verified" : pg.fm.status === "draft" ? (changesOf(pg).length ? "rereview" : "draft") : "");
  function mapView(_, opt) {
    const A = atlas();
    drawBar("Atlas");
    if (!A.has) { main.append(h("h1", { class: "grad dull" }, "No topics yet"), h("p", { class: "lead" }, "_topics.md isn't on this phone. Tap the sync line on the Home screen.")); return; }
    const B = A.B, M = A.map || (A.map = Atlas.layout(B, 0.62)), NS2 = "http://www.w3.org/2000/svg";
    const S = (parent, tag, attrs, text) => { const el = document.createElementNS(NS2, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); if (text != null) el.textContent = text; if (parent) parent.append(el); return el; };
    const st = { topic: null, focus: null, color: localStorage.getItem("cm-map-color") || "type" };
    if (opt.get("p") && M.pos.has(opt.get("p"))) { st.focus = opt.get("p"); st.topic = B.of.get(st.focus); }
    else if (opt.get("t") != null && M.groups.some((g) => String(g.key) === opt.get("t"))) st.topic = Number(opt.get("t"));
    const tname = (k) => (k < 0 ? "No topic yet" : B.topics[k].name), grp = (k) => M.groups.find((g) => g.key === k);
    const topicOf = (p) => B.of.get(p);
    const out = new Map(B.ids.map((p) => [p, []])), inn = new Map(B.ids.map((p) => [p, []]));
    B.edges.forEach((e) => { out.get(e.from).push(e); inn.get(e.to).push(e); });

    const stage = h("div", { class: "map-stage" }), crumbs = h("div", { class: "map-crumbs" }), card = h("div", { class: "map-card" });
    const seg = h("div", { class: "seg map-seg" });
    const svg = S(null, "svg", { class: "map-svg", role: "img", "aria-label": "Atlas of the wiki's topics" });
    const defs = S(svg, "defs", {});
    const grad = (id, kind, attrs, stops) => { const g = S(defs, kind, { id, ...attrs }); stops.forEach(([o, c, op]) => S(g, "stop", { offset: o, "stop-color": c, ...(op != null ? { "stop-opacity": op } : {}) })); };
    grad("mf", "radialGradient", { cx: 0.5, cy: 0.5, r: 0.6 }, [["0%", "#86d2c1", 0.06], ["80%", "#d99a62", 0.02], ["100%", "#d99a62", 0.07]]);
    grad("mfn", "radialGradient", { cx: 0.5, cy: 0.5, r: 0.6 }, [["0%", "#8a8178", 0.05], ["100%", "#8a8178", 0.03]]);
    grad("mr", "linearGradient", { x1: 0, y1: 0, x2: 1, y2: 0.35 }, [["0", "#d99a62"], ["0.45", "#f6d3a8"], ["0.6", "#d99a62"], ["1", "#86d2c1"]]);
    const gBands = S(svg, "g", {}), gTopics = S(svg, "g", {}), gEdges = S(svg, "g", {}), gDots = S(svg, "g", {}), gLabels = S(svg, "g", {}), gNames = S(svg, "g", {});
    // bands between topics, rim to rim, as wide as the links between them
    const bands = [];
    for (const [k, n] of M.pairs) {
      const [a, b] = k.split("|").map(Number), P = grp(a), Q2 = grp(b); if (!P || !Q2) continue;
      const dx = Q2.x - P.x, dy = Q2.y - P.y, dist = Math.hypot(dx, dy) || 1, ux = dx / dist, uy = dy / dist;
      const x1 = P.x + ux * P.r, y1 = P.y + uy * P.r, x2 = Q2.x - ux * Q2.r, y2 = Q2.y - uy * Q2.r;
      const mx = (x1 + x2) / 2 - uy * dist * 0.08, my = (y1 + y2) / 2 + ux * dist * 0.08, id = "mb" + bands.length;
      grad(id, "linearGradient", { gradientUnits: "userSpaceOnUse", x1, y1, x2, y2 }, [["0", "#d99a62"], ["0.5", "#f0c590"], ["1", "#86d2c1"]]);
      const el = S(gBands, "path", { d: `M${x1},${y1} Q${mx},${my} ${x2},${y2}`, class: "m-band", stroke: `url(#${id})` });
      el.style.strokeWidth = `calc(${Math.min(5, 0.8 + 0.5 * Math.sqrt(n))}px * var(--k, 1))`;
      bands.push({ a, b, el });
    }
    // topic circles and their names
    const discs = new Map(), names = new Map();
    for (const g of M.groups) {
      discs.set(g.key, S(gTopics, "circle", { cx: g.x, cy: g.y, r: g.r, class: "m-disc" + (g.key < 0 ? " none" : ""), fill: g.key < 0 ? "url(#mfn)" : "url(#mf)", stroke: "url(#mr)" }));
      const nm = S(gNames, "g", { class: "m-name" + (g.key < 0 ? " none" : ""), transform: `translate(${g.x} ${g.y - g.r})` }), sc = S(nm, "g", { class: "m-scale" });
      S(sc, "line", { x1: 0, y1: -11, x2: 0, y2: 0, class: "m-tick" }); S(sc, "circle", { cx: 0, cy: 0, r: 1.8, class: "m-tdot" });
      const words = tname(g.key).split(" "), lines = []; let ln = "";
      for (const w of words) { if (ln && (ln + " " + w).length > 16) { lines.push(ln); ln = w; } else ln = ln ? ln + " " + w : w; }
      lines.push(ln);
      const tx = S(sc, "text", { x: 0, y: -17, "text-anchor": "middle", class: "m-tname" });
      lines.slice(0, 2).concat(lines.length > 2 ? [] : []).forEach((l, i) => S(tx, "tspan", { x: 0, dy: i ? "1.3em" : `${-(Math.min(2, lines.length) - 1) * 1.3}em` }, i === 1 && lines.length > 2 ? lines.slice(1).join(" ") : l));
      names.set(g.key, nm);
    }
    // one dot per page; anchors get a ring
    const dots = new Map(), rings = new Map(), labels = new Map(), rad = (p) => Atlas.dotRadius(B.inDeg.get(p));
    for (const p of B.ids) {
      const xy = M.pos.get(p); if (!xy) continue;
      dots.set(p, S(gDots, "circle", { cx: xy.x, cy: xy.y, r: rad(p), class: "m-dot" }));
      if (B.anchorSet.has(p)) rings.set(p, S(gDots, "circle", { cx: xy.x, cy: xy.y, r: rad(p) + 2.6, class: "m-ring" }));
      const pg = V.pages.get(p); labels.set(p, S(gLabels, "text", { x: xy.x, y: xy.y - rad(p) - 3, "text-anchor": "middle", class: "m-label" }, (pg ? pg.name : base(p)).replace(/^(.{25}).+$/, "$1…")));
    }
    const paint = () => { for (const [p, el] of dots) { const pg = V.pages.get(p); el.style.fill = st.color === "type" ? PAGE_COLORS[String(pg && pg.fm.type || "")] || "#999999" : STATE_COLORS[stateOf(pg)]; } };
    const drawSeg = () => seg.replaceChildren(...[["type", "Type"], ["status", "Status"]].map(([k, t]) => h("button", { class: st.color === k ? "on" : "", "aria-pressed": String(st.color === k), onclick: () => { st.color = k; try { localStorage.setItem("cm-map-color", k); } catch (e) {} drawSeg(); paint(); drawCard(); } }, t)));

    /* ----- the view box ----- */
    let vb = null, anim = 0;
    const box = () => stage.getBoundingClientRect();
    const setVB = (v) => { vb = v; svg.setAttribute("viewBox", `${v.x} ${v.y} ${v.w} ${v.h}`); svg.style.setProperty("--k", String(v.w / Math.max(1, box().width))); };
    const all = () => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const g of M.groups) { x0 = Math.min(x0, g.x - g.r); x1 = Math.max(x1, g.x + g.r); y0 = Math.min(y0, g.y - g.r - 40); y1 = Math.max(y1, g.y + g.r); } return { x0, y0, x1, y1 }; };
    const WHOLE = all();
    function fit() {
      let b;
      if (st.focus) { const ps = [st.focus, ...out.get(st.focus).map((e) => e.to), ...inn.get(st.focus).map((e) => e.from)].map((p) => M.pos.get(p)).filter(Boolean); b = { x0: Math.min(...ps.map((q) => q.x)) - 30, x1: Math.max(...ps.map((q) => q.x)) + 30, y0: Math.min(...ps.map((q) => q.y)) - 30, y1: Math.max(...ps.map((q) => q.y)) + 30 }; }
      else if (st.topic != null && grp(st.topic)) { const g = grp(st.topic); b = { x0: g.x - g.r - 8, x1: g.x + g.r + 8, y0: g.y - g.r - 34, y1: g.y + g.r + 8 }; }
      else b = WHOLE;
      const r = box(), top = crumbs.offsetHeight + (st.focus ? 22 : 54) /* room for the topic names above the circles */, visH = Math.max(80, r.height - card.offsetHeight - top - 8);
      const s = Math.max((b.x1 - b.x0) / (r.width - 24), (b.y1 - b.y0) / visH);
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
      return { x: cx - (r.width * s) / 2, y: cy - (top + visH / 2) * s, w: r.width * s, h: r.height * s };
    }
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function glide(to) {
      cancelAnimationFrame(anim);
      if (!vb || reduced) return setVB(to);
      const from = { ...vb }, t0 = performance.now();
      const step = (t) => { const f = Math.min(1, (t - t0) / 320), e = 1 - Math.pow(1 - f, 3); setVB({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e }); if (f < 1) anim = requestAnimationFrame(step); };
      anim = requestAnimationFrame(step);
    }

    /* ----- what is shown ----- */
    function apply() {
      const tkey = st.focus ? topicOf(st.focus) : st.topic, focus = st.focus;
      const near = new Set(focus ? [focus, ...out.get(focus).map((e) => e.to), ...inn.get(focus).map((e) => e.from)] : []);
      svg.classList.toggle("zoomed", tkey != null); svg.classList.toggle("tracing", !!focus);
      for (const [k, el] of discs) el.classList.toggle("on", k === tkey);
      for (const [k, el] of names) el.classList.toggle("on", k === tkey);
      for (const b of bands) { b.el.classList.toggle("lit", !focus && tkey != null && (b.a === tkey || b.b === tkey)); b.el.classList.toggle("faded", !!focus || (tkey != null && b.a !== tkey && b.b !== tkey)); }
      const shown = new Set();
      if (focus) { const typed = [...out.get(focus), ...inn.get(focus)].filter((e) => e.type !== "see").map((e) => (e.from === focus ? e.to : e.from)); const l = [...near]; (l.length <= 12 ? l : [focus, ...typed.slice(0, 8), ...l.sort((x, y) => B.inDeg.get(y) - B.inDeg.get(x)).slice(0, 5)]).forEach((p) => shown.add(p)); }
      else if (tkey != null) { const g = grp(tkey); if (g) { [...g.members].sort((x, y) => B.inDeg.get(y) - B.inDeg.get(x)).slice(0, 12).forEach((p) => shown.add(p)); g.members.forEach((p) => { if (B.anchorSet.has(p)) shown.add(p); }); } }
      for (const [p, el] of dots) { const dim = focus ? !near.has(p) : tkey != null && topicOf(p) !== tkey; el.classList.toggle("dim", dim); el.classList.toggle("focus", p === focus); el.classList.toggle("near", !!focus && near.has(p) && p !== focus); const r = rings.get(p); if (r) r.classList.toggle("dim", dim); }
      for (const [p, el] of labels) el.classList.toggle("shown", shown.has(p));
      gEdges.replaceChildren();
      const merged = new Map();
      const line = (e, cls) => {
        const a = M.pos.get(e.from), b = M.pos.get(e.to); if (!a || !b) return;
        const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy) || 1, rb = rad(e.to) + 1.5, x2 = b.x - (dx / dist) * rb, y2 = b.y - (dy / dist) * rb;
        const mx = (a.x + x2) / 2 - (dy / dist) * dist * 0.1, my = (a.y + y2) / 2 + (dx / dist) * dist * 0.1;
        const d = `M${a.x.toFixed(1)},${a.y.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`, k = cls + "|" + e.type;
        merged.set(k, (merged.get(k) || "") + d);
      };
      if (focus) { out.get(focus).forEach((e) => line(e, "trace")); inn.get(focus).forEach((e) => line(e, "trace")); }
      else if (tkey != null) for (const e of B.edges) { const ta = topicOf(e.from), tb = topicOf(e.to); if (ta === tkey && tb === tkey) line(e, "inside"); else if (ta === tkey || tb === tkey) line(e, "across"); }
      for (const [k, d] of merged) { const [cls, type] = k.split("|"); const p = S(gEdges, "path", { d, class: `m-edge ${cls}` + (type === "see" ? " see" : "") }); p.style.stroke = Atlas.LINK_COLORS[type] || "#8c8174"; }
      drawCrumbs(); drawCard();
      const q = focus ? "?p=" + encodeURIComponent(focus) : tkey != null ? "?t=" + tkey : "";
      history.replaceState(history.state, "", "#/map" + q);
      requestAnimationFrame(() => glide(fit()));
    }
    function drawCrumbs() {
      const tkey = st.focus ? topicOf(st.focus) : st.topic, bits = [h("button", { class: "map-crumb", onclick: () => { st.topic = null; st.focus = null; apply(); } }, "All topics")];
      if (tkey != null) bits.push(h("span", { class: "map-sep" }, "›"), h("button", { class: "map-crumb", onclick: () => { st.topic = tkey; st.focus = null; apply(); } }, tname(tkey)));
      if (st.focus) bits.push(h("span", { class: "map-sep" }, "›"), h("span", { class: "map-crumb here" }, base(st.focus)));
      crumbs.replaceChildren(...bits);
    }
    const counts = (list) => { const n = { verified: 0, rereview: 0, draft: 0, "": 0 }; list.forEach((p) => n[stateOf(V.pages.get(p))]++); return n; };
    const legend = () => st.color === "type"
      ? h("div", { class: "map-key" }, Object.entries(PAGE_COLORS).filter(([t]) => B.ids.some((p) => (V.pages.get(p) || { fm: {} }).fm.type === t)).map(([t, c]) => { const s = h("span", { class: "map-kd" }); s.style.background = c; return h("span", {}, s, t.replace("-", " ")); }))
      : h("div", { class: "map-key" }, ["verified", "rereview", "draft"].map((t) => { const s = h("span", { class: "map-kd" }); s.style.background = STATE_COLORS[t]; return h("span", {}, s, STATE_LABELS[t].toLowerCase()); }));
    function drawCard() {
      const tkey = st.focus ? topicOf(st.focus) : st.topic;
      if (st.focus) {
        const pg = V.pages.get(st.focus), o = out.get(st.focus), i = inn.get(st.focus), typed = [...o, ...i].filter((e) => e.type !== "see").length;
        card.replaceChildren(h("b", { class: "map-t" }, pg ? pg.name : base(st.focus)),
          h("p", { class: "map-s" }, [ONE[kindOf(st.focus)] || "", STATE_LABELS[stateOf(pg)], plural(B.inDeg.get(st.focus), "page") + " link here", typed ? plural(typed, "typed link") : ""].filter(Boolean).join(" · ")),
          h("div", { class: "pair" }, h("a", { class: "btn main", href: pageUrl(st.focus) }, "Open page"), h("button", { class: "btn", onclick: () => { st.focus = null; apply(); } }, "Back to topic")));
      } else if (tkey != null) {
        const g = grp(tkey), n = counts(g ? g.members : []), t = B.topics[tkey];
        card.replaceChildren(h("b", { class: "map-t" }, tname(tkey)), t && t.desc ? h("p", { class: "map-s" }, MD.plain(t.desc)) : "",
          h("p", { class: "map-s" }, [plural(g ? g.members.length : 0, "page"), n.verified + " verified", n.draft + n.rereview ? `${n.draft + n.rereview} waiting` : ""].filter(Boolean).join(" · ") + ". Tap a dot to trace its links."),
          h("a", { class: "btn", href: "#/topic/" + tkey }, "List its pages"));
      } else {
        const key = h("details", { class: "map-fold" }, h("summary", {}, "Key"), legend());
        key.addEventListener("toggle", () => glide(fit()));
        card.replaceChildren(h("p", { class: "map-s" }, `${plural(M.groups.length - (M.groups.some((g) => g.key < 0) ? 1 : 0), "topic")}, ${plural(B.ids.length, "page")}. Tap a topic to look inside it; pinch to zoom.`), key);
      }
    }

    /* ----- touch: drag, pinch, tap ----- */
    const pts = new Map(); let gst = null;
    const local = (e) => { const r = box(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const toUser = (p, v = vb) => { const r = box(); return { x: v.x + (p.x / r.width) * v.w, y: v.y + (p.y / r.height) * v.h }; };
    const clampW = (w) => Math.min((WHOLE.x1 - WHOLE.x0) * 4, Math.max(40, w));
    svg.addEventListener("pointerdown", (e) => {
      cancelAnimationFrame(anim); try { svg.setPointerCapture(e.pointerId); } catch (x) {}
      pts.set(e.pointerId, local(e));
      if (pts.size === 1) gst = { p0: local(e), vb0: { ...vb }, t0: Date.now(), moved: false };
      else if (pts.size === 2) { const [a, b] = [...pts.values()]; gst = { pinch: true, d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, m0: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, vb0: { ...vb }, moved: true }; }
    });
    svg.addEventListener("pointermove", (e) => {
      if (!pts.has(e.pointerId) || !gst) return;
      pts.set(e.pointerId, local(e)); const r = box();
      if (gst.pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y) || 1, m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const u = toUser(gst.m0, gst.vb0), w = clampW(gst.vb0.w * (gst.d0 / d)), hh = w * (r.height / r.width);
        setVB({ x: u.x - (m.x / r.width) * w, y: u.y - (m.y / r.height) * hh, w, h: hh });
      } else if (!gst.pinch) {
        const p = local(e), dx = p.x - gst.p0.x, dy = p.y - gst.p0.y;
        if (!gst.moved && Math.hypot(dx, dy) < 8) return;
        gst.moved = true; const k = gst.vb0.w / r.width;
        setVB({ ...gst.vb0, x: gst.vb0.x - dx * k, y: gst.vb0.y - dy * k });
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId); pts.delete(e.pointerId);
      if (gst && !gst.moved && pts.size === 0 && Date.now() - gst.t0 < 600) tap(p);
      if (pts.size === 1 && gst && gst.pinch) { const q = [...pts.values()][0]; gst = { p0: q, vb0: { ...vb }, t0: 0, moved: true }; }
      else if (!pts.size) gst = null;
    };
    svg.addEventListener("pointerup", up); svg.addEventListener("pointercancel", (e) => { pts.delete(e.pointerId); if (!pts.size) gst = null; });
    svg.addEventListener("wheel", (e) => { e.preventDefault(); const r = box(), m = local(e), u = toUser(m), w = clampW(vb.w * Math.exp(e.deltaY * 0.0015)), hh = w * (r.height / r.width); setVB({ x: u.x - (m.x / r.width) * w, y: u.y - (m.y / r.height) * hh, w, h: hh }); }, { passive: false });
    function tap(p) {
      const u = toUser(p), k = vb.w / box().width, tkey = st.focus ? topicOf(st.focus) : st.topic;
      if (tkey != null) { // inside a topic: the nearest dot within a finger's reach
        const pool = st.focus ? [...new Set([st.focus, ...out.get(st.focus).map((e) => e.to), ...inn.get(st.focus).map((e) => e.from)])] : (grp(tkey) || { members: [] }).members;
        let best = null, bd = Infinity;
        for (const q of pool) { const xy = M.pos.get(q); if (!xy) continue; const d = Math.hypot(xy.x - u.x, xy.y - u.y); if (d < bd) { bd = d; best = q; } }
        if (best && bd <= Math.max(rad(best) + 4 * k, 18 * k)) { st.focus = best; st.topic = topicOf(best); return apply(); }
      }
      const g = M.groups.find((x) => Math.hypot(x.x - u.x, x.y - u.y) <= x.r);
      if (g && g.key !== tkey) { st.topic = g.key; st.focus = null; return apply(); }
      if (g) { if (st.focus) { st.focus = null; apply(); } return; }
      if (st.focus) st.focus = null; else st.topic = null; // empty space: one step back out
      apply();
    }

    drawSeg(); paint();
    stage.append(svg, crumbs, seg, card); main.append(stage);
    stage.style.top = bar.offsetHeight + "px";
    const onResize = () => { stage.style.top = bar.offsetHeight + "px"; setVB(fit()); };
    addEventListener("resize", onResize);
    mapOff = () => { removeEventListener("resize", onResize); cancelAnimationFrame(anim); };
    apply(); setVB(fit());
  }


  /* ---------- Connections (Nicrosil's section on each page, and its map) ---------- */
  const SVGNS = "http://www.w3.org/2000/svg";
  const sv = (parent, tag, attrs, text) => { const el = document.createElementNS(SVGNS, tag); for (const k in attrs) el.setAttribute(k, attrs[k]); if (text != null) el.textContent = text; if (parent) parent.append(el); return el; };
  const clipT = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
  /** A title in at most `max` lines of about `chars` letters (Nicrosil's wrapTitle). */
  function wrapT(name, chars, max) {
    const lines = []; let cur = "";
    const words = name.split(/\s+/);
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (cur && (cur + " " + w).length > chars) {
        if (lines.length === max - 1) { cur = clipT(words.slice(i - cur.split(" ").length).join(" "), chars); break; }
        lines.push(cur); cur = w;
      } else cur = cur ? cur + " " + w : w;
    }
    if (cur) lines.push(clipT(cur, chars));
    return lines.slice(0, max);
  }
  const connGrad = (svg, id) => { const g = sv(sv(svg, "defs", {}), "linearGradient", { id, x1: 0, y1: 0, x2: 1, y2: 1 }); sv(g, "stop", { offset: "0%", "stop-color": "#e89a5a" }); sv(g, "stop", { offset: "100%", "stop-color": "#86d2c1" }); };
  let gradN = 0;
  /** A page's links: out and in, with its neighbors grouped by link type (typed first, then the most-linked pages), as Nicrosil's neighbors() and linkGroups(). */
  function linksOf(path) {
    const B = atlas().B, out = B.links.filter((e) => e.from === path), inn = B.links.filter((e) => e.to === path), T = Atlas.LINK_TYPES;
    const near = (list, key) => {
      const m = new Map();
      for (const e of list) { const id = key(e); if (!m.has(id)) m.set(id, { path: id, name: V.pages.get(id) ? V.pages.get(id).name : base(id), types: [] }); const n = m.get(id); if (!n.types.includes(e.type)) n.types.push(e.type); }
      const typed = (n) => n.types.some((t) => t !== "see");
      return [...m.values()].sort((a, b) => typed(b) - typed(a) || (B.linkIn.get(b.path) || 0) - (B.linkIn.get(a.path) || 0) || collate(a.name, b.name));
    };
    const groups = (list, dir, key) => Object.keys(T).map((t) => ({ t, label: T[t][dir], color: T[t].color, dash: T[t].dash, plain: t === "see", items: near(list.filter((e) => e.type === t), key) })).filter((g) => g.items.length);
    return { out, inn, groups: { inn: groups(inn, "inn", (e) => e.from), out: groups(out, "out", (e) => e.to) }, nIn: new Set(inn.map((e) => e.from)).size, nOut: new Set(out.map((e) => e.to)).size };
  }
  const dotState = (p) => stateOf(V.pages.get(p));
  function connections(pg) {
    const L = linksOf(pg.path), open = localStorage.getItem("cm-conn-open") === "1", typedN = (l) => l.filter((e) => e.type !== "see").length;
    const root = h("section", { class: "conn" + (open ? " open" : "") });
    const chips = [];
    if (!open) {
      const gs = [];
      for (const [list, dir, key] of [[L.out, "out", (e) => e.to], [L.inn, "inn", (e) => e.from]]) for (const t of Object.keys(Atlas.REL_TYPES)) { const n = new Set(list.filter((e) => e.type === t).map(key)).size; if (n) gs.push({ t, dir, n }); }
      gs.sort((a, b) => b.n - a.n).slice(0, 2).forEach((g) => chips.push(chip(`${Atlas.LINK_TYPES[g.t][g.dir]} ${g.n}`, Atlas.LINK_TYPES[g.t].color)));
    }
    root.append(h("button", { class: "conn-head", "aria-expanded": String(open), onclick: () => { try { localStorage.setItem("cm-conn-open", open ? "0" : "1"); } catch (e) {} root.replaceWith(connections(pg)); } },
      h("span", { class: "conn-chev" }), h("span", { class: "conn-title" }, "Connections"), h("span", { class: "conn-count" }, `${L.out.length} out (${typedN(L.out)} typed) · ${L.inn.length} in (${typedN(L.inn)} typed)`), chips.length ? h("span", { class: "conn-chips" }, chips) : ""));
    if (!open) return root;
    if (!L.out.length && !L.inn.length) { root.append(h("p", { class: "lead sm" }, "No links to or from this page yet.")); }
    else root.append(summaryCard(pg, L));
    const lists = h("div", { class: "conn-lists" });
    if (Atlas.inAtlas(pg.path)) {
      const B = atlas().B, skip = (id) => { const p = V.pages.get(id); return !p || ["summary", "guide", "prompt"].includes(String(p.fm.type || "")); };
      const sug = Atlas.suggestLinks(pg.path, B.adj, { skip, limit: 6 });
      lists.append(section("Two steps away, not linked yet", sug.length, sug.length ? h("div", {}, sug.map((s) => { const via = s.via.map((p) => (V.pages.get(p) || { name: base(p) }).name); return relRow(s.id, `via ${via.slice(0, 2).join(", ")}${via.length > 2 ? ` +${via.length - 2}` : ""}`); }))
        : h("p", { class: "lead sm" }, "None: no page is linked with two of this page's neighbors without being linked with it.")));
    }
    if (L.out.length) lists.append(section("This page links to", L.nOut, relGroups(L.groups.out)));
    if (L.inn.length) lists.append(section("Pointing at this page", L.nIn, relGroups(L.groups.inn)));
    root.append(lists);
    return root;
  }
  const chip = (t, c) => { const s = h("span", { class: "conn-chip" }, t); s.style.setProperty("--c", c); return s; };
  const openLists = new Set(); // which lists are open, for this session
  function section(title, n, body) {
    const d = h("details", { class: "conn-list" }, h("summary", {}, h("span", {}, title), h("span", { class: "row-n" }, n)), body);
    d.open = openLists.has(title); d.addEventListener("toggle", () => { if (d.open) openLists.add(title); else openLists.delete(title); });
    return d;
  }
  function relRow(p, via) {
    const st = dotState(p), dot = h("span", { class: "rel-dot " + (st ? "is-" + st : ""), "aria-label": STATE_LABELS[st] });
    return h("a", { class: "rel-row", href: pageUrl(p) }, dot, h("span", { class: "rel-b" }, h("span", {}, (V.pages.get(p) || { name: base(p) }).name), via ? h("small", {}, via) : ""));
  }
  function relGroups(gs) {
    return h("div", {}, gs.map((g) => {
      const sw = h("span", { class: "rel-sw" + (g.dash ? " dashed" : "") }); sw.style.setProperty("--c", g.color);
      const head = [sw, g.label, h("span", { class: "row-n" }, g.items.length)], rows = [...g.items].sort((a, b) => collate(a.name, b.name)).map((it) => relRow(it.path));
      if (!g.plain) return h("div", { class: "rel-group" }, h("div", { class: "rel-head" }, head), rows);
      const d = h("details", { class: "rel-group" }, h("summary", { class: "rel-head" }, head), rows); d.open = g.items.length <= 8; return d;
    }));
  }
  /** The card in the page: the groups flowing into and out of the page's tile. Tapping it opens the full map. */
  function summaryCard(pg, L) {
    const id = "cg" + ++gradN, svg = sv(null, "svg", { class: "conn-svg", role: "img", "aria-label": `Summary of the links of ${pg.name}` });
    connGrad(svg, id);
    const layer = sv(svg, "g", {});
    const draw = () => {
      const W = Math.max(300, Math.round(svg.getBoundingClientRect().width) || 340), H = 92, cy = 46;
      svg.setAttribute("viewBox", `0 0 ${W} ${H}`); layer.replaceChildren();
      const TW = Math.min(190, Math.round(W * 0.36)), cx0 = Math.round((W - TW) / 2), cx1 = cx0 + TW;
      for (const d of ["inn", "out"]) {
        const gs = L.groups[d], left = d === "inn";
        gs.forEach((g, i) => {
          const y = 10 + (i + 0.5) * (72 / gs.length), ay = cy - 18 + (i + 0.5) * (36 / gs.length), x0 = left ? 16 : W - 16, x1 = left ? cx0 : cx1, mx = (x0 + x1) / 2;
          const p = sv(layer, "path", { class: "mm-line", d: `M${x0},${y} C${mx},${y} ${mx},${ay} ${x1},${ay}`, "stroke-width": g.plain ? Math.min(14, 2 + g.items.length * 0.25) : 1.4 + Math.min(5, g.items.length * 0.5), "stroke-opacity": g.plain ? 0.25 : 0.85 });
          p.style.stroke = g.color;
        });
      }
      sv(layer, "rect", { class: "sm-tile", x: cx0, y: cy - 34, width: TW, height: 68, rx: 10, stroke: `url(#${id})` });
      const shown = wrapT(pg.name, Math.floor((TW - 20) / 7.4), 2), top = cy - 8 - (shown.length - 1) * 8;
      shown.forEach((ln, i) => sv(layer, "text", { class: "sm-name", x: W / 2, y: top + i * 16, "text-anchor": "middle" }, ln));
      sv(layer, "text", { class: "sm-sub", x: W / 2, y: cy + 24, "text-anchor": "middle" }, `${L.nIn} in · ${L.nOut} out`);
    };
    requestAnimationFrame(draw); draw();
    const chips = [];
    for (const d of ["inn", "out"]) for (const g of L.groups[d]) if (!g.plain) chips.push(chip(`${g.label} ${g.items.length}`, g.color));
    return h("a", { class: "conn-card", href: "#/links/" + encodeURIComponent(pg.path), "aria-label": "Open the Connections map" }, h("span", { class: "conn-open" }, "Open map"), svg, chips.length ? h("div", { class: "conn-chips" }, chips) : "");
  }
  /** The full Connections map: the page in the middle, pages linking in on the left, the pages it links to on the right, each group of one link type under its heading. */
  function linkMap(path) {
    const pg = V.pages.get(path);
    if (!pg) return missing(path);
    drawBar(pg.name);
    const L = linksOf(path), hasPlain = [...L.groups.inn, ...L.groups.out].some((g) => g.plain);
    let all = sessionStorage.getItem("cm-plain") === "1";
    const host = h("div", { class: "mm-host" }), tg = hasPlain ? h("button", { class: "btn mm-toggle" }) : null;
    main.append(h("h1", { class: "grad" }, pg.name), h("p", { class: "lead" }, `${L.nIn} pages link here · it links to ${L.nOut}. Tap a page to open it.`), tg || "", host,
      h("div", { class: "mm-key" }, ["verified", "rereview", "draft"].map((s) => h("span", {}, h("span", { class: "rel-dot is-" + s }), STATE_LABELS[s].toLowerCase()))));
    const render = () => {
      host.replaceChildren();
      if (tg) tg.textContent = `Plain links: ${all ? "all" : "bundled"}`;
      const W = Math.max(320, host.clientWidth), CW = 92, GAP = 22, TW = Math.floor((W - CW - 2 * GAP) / 2), cx0 = Math.round((W - CW) / 2), cx1 = cx0 + CW, chars = Math.max(10, Math.floor((TW - 30) / 6.7));
      const sides = {};
      for (const d of ["inn", "out"]) {
        let y = 14; const rows = [];
        for (const g of L.groups[d]) {
          if (g.plain && !all) { rows.push({ g, bundle: true, y, h: 44 }); y += 56; continue; }
          rows.push({ g, head: true, y }); y += 18;
          const th = g.plain ? 26 : 38, gp = g.plain ? 4 : 6;
          for (const it of g.items) { rows.push({ g, it, y, h: th }); y += th + gp; }
          y += 12;
        }
        sides[d] = { rows, h: y };
      }
      const H = Math.max(sides.inn.h, sides.out.h, 160) + 10, cy = H / 2;
      const svg = sv(host, "svg", { class: "mm-svg", width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Links of ${pg.name}` });
      connGrad(svg, "mmg");
      const lineLayer = sv(svg, "g", {}), lines = [];
      for (const d of ["inn", "out"]) {
        const S = sides[d], left = d === "inn", off = (H - 10 - S.h) / 2, tx = left ? 0 : W - TW, items = S.rows.filter((r) => !r.head);
        items.forEach((r, k) => {
          r.y += off;
          const my = r.y + r.h / 2, x0 = left ? tx + TW : tx, x1 = left ? cx0 : cx1, mx = (x0 + x1) / 2, ay = cy - 30 + (k + 0.5) * (60 / items.length);
          const w = r.bundle ? Math.min(14, 4 + r.g.items.length * 0.3) : r.g.plain ? 1 : 1.9, o = r.bundle ? 0.32 : r.g.plain ? 0.28 : 0.85;
          const p = sv(lineLayer, "path", { class: "mm-line", d: `M${x0},${my} C${mx},${my} ${mx},${ay} ${x1},${ay}`, "stroke-width": w, "stroke-opacity": o });
          p.style.stroke = r.g.color; lines.push({ r, p, w, o });
        });
        S.rows.filter((r) => r.head).forEach((r) => { r.y += off; const t = sv(svg, "text", { class: "mm-head", x: left ? tx + TW : tx, y: r.y + 12, "text-anchor": left ? "end" : "start" }, clipT(`${r.g.label} · ${r.g.items.length}`, Math.floor(TW / 6.6))); t.style.fill = r.g.plain ? "#a99a85" : r.g.color; });
        items.forEach((r) => {
          const a = sv(svg, "a", { class: "mm-tile" + (r.bundle ? " bundle" : ""), href: r.bundle ? "#" : pageUrl(r.it.path) });
          const rect = sv(a, "rect", { x: tx, y: r.y, width: TW, height: r.h, rx: r.bundle ? 8 : 5 }); rect.style.stroke = r.g.color;
          if (!r.bundle) {
            sv(a, "rect", { x: left ? tx + TW - 4 : tx, y: r.y, width: 4, height: r.h, class: "mm-edge" }).style.fill = r.g.color;
            const st = dotState(r.it.path);
            sv(a, "circle", { cx: left ? tx + 11 : tx + 14, cy: r.y + r.h / 2, r: 3.2, class: "mm-dot" + (st ? " is-" + st : "") });
            const ls = r.g.plain ? [clipT(r.it.name, chars)] : wrapT(r.it.name, chars, 2), x = left ? tx + 20 : tx + 23;
            ls.forEach((ln, i) => sv(a, "text", { x, y: r.y + r.h / 2 + 4 + (i - (ls.length - 1) / 2) * 14, class: r.g.plain ? "small" : "" }, ln));
          } else {
            sv(a, "text", { x: tx + TW / 2, y: r.y + r.h / 2 - 3, "text-anchor": "middle" }, `${r.g.items.length} plain links`);
            sv(a, "text", { x: tx + TW / 2, y: r.y + r.h / 2 + 13, "text-anchor": "middle", class: "small" }, "Tap to show");
            a.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); all = true; try { sessionStorage.setItem("cm-plain", "1"); } catch (x) {} render(); });
          }
          const hot = (on) => lines.forEach((o) => { const me = o.r === r; o.p.setAttribute("stroke-opacity", on ? (me ? 1 : 0.07) : o.o); o.p.setAttribute("stroke-width", on && me ? o.w + 1.2 : o.w); });
          a.addEventListener("pointerdown", () => hot(true)); a.addEventListener("pointerup", () => setTimeout(() => hot(false), 250)); a.addEventListener("pointercancel", () => hot(false));
        });
      }
      const c = sv(svg, "g", { class: "mm-centre" });
      sv(c, "rect", { x: cx0, y: cy - 52, width: CW, height: 104, rx: 11, stroke: "url(#mmg)" });
      const shown = wrapT(pg.name, 12, 4);
      shown.forEach((ln, i) => sv(c, "text", { x: cx0 + CW / 2, y: cy - 22 - (shown.length - 1) * 6 + i * 15, "text-anchor": "middle" }, ln));
      sv(c, "text", { x: cx0 + CW / 2, y: cy + 40, "text-anchor": "middle", class: "small" }, `${L.nIn} in · ${L.nOut} out`);
    };
    if (tg) tg.addEventListener("click", () => { all = !all; try { sessionStorage.setItem("cm-plain", all ? "1" : "0"); } catch (x) {} render(); });
    requestAnimationFrame(render);
  }

  /* ---------- Tinmind ---------- */
  const semKey = (s) => { const m = /(Spring|Summer|Fall|Winter)\s+(\d+)/i.exec(s); return m ? +m[2] * 10 + ["spring", "summer", "fall", "winter"].indexOf(m[1].toLowerCase()) : 0; };
  const noteDate = (n) => { const m = /(\d\d)-(\d\d)-(\d\d)(?!\d)/.exec(n); return m ? new Date(2000 + +m[3], m[1] - 1, +m[2]) : null; };
  const under = (dir) => [...V.pages.values()].filter((p) => p.path.startsWith(dir + "/"));
  function tin() {
    bar.hidden = true;
    const cs = [...V.pages.values()].filter((p) => p.fm.type === "class-notes" && isTin(p.path));
    const sems = [...new Set(cs.map((c) => c.fm.semester))].filter(Boolean).sort((a, b) => semKey(b) - semKey(a));
    const cur = (cs.find((c) => c.fm.current === "true") || { fm: {} }).fm.semester;
    const on = memory.sem && sems.includes(memory.sem) ? memory.sem : cur || sems[0];
    const q = quote("The Tinmind/Tinmind Dashboard.md", "tinmind-hero");
    main.append(h("div", { class: "hero card-hero" + intro() }, sparks(), logo(), h("h1", { class: "grad" }, "The Tinmind"), q && h("p", { class: "q" }, q), stamp()),
      h("div", { class: "seg", role: "group", "aria-label": "Semester" }, sems.map((s) => h("button", { class: s === on ? "on" : "", "aria-pressed": String(s === on), onclick: () => { memory.sem = s; const y = scrollY; show(y); } }, s))));
    const list = cs.filter((c) => c.fm.semester === on).sort((a, b) => (+a.fm.order || 99) - (+b.fm.order || 99) || byTitle(a, b));
    main.append(h("div", { class: "rows" }, list.map((c) => {
      const ns = under(c.path.replace(/\.md$/, "")), last = ns.map((n) => noteDate(n.name)).filter(Boolean).sort((a, b) => b - a)[0];
      return row("#/course/" + encodeURIComponent(c.path), c.fm.course || c.name, last ? `Last class note ${last.toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "", { end: ns.length });
    })));
    const nb = under(TIN + "Notebook").sort(byTitle);
    if (nb.length) main.append(label("Notebook"), h("div", { class: "rows" }, nb.map((p) => pageRow(p, firstLine(p)))));
  }
  const firstLine = (p) => MD.plain((p.body.split("\n").find((l) => l.trim() && !/^\s*(#|```|\|?\s*-{3})/.test(l)) || "").replace(/^\s*([-*+]|\d+\.)\s+(\[.\]\s+)?/, "")).slice(0, 160);
  function course(path) {
    const c = V.pages.get(path);
    if (!c) return missing(path);
    const title = c.fm.course || c.name, dir = path.replace(/\.md$/, "");
    drawBar(title);
    main.append(h("h1", { class: "grad" }, title), h("p", { class: "lead" }, c.fm.semester || ""));
    const notes = under(dir), groups = new Map();
    for (const n of notes) { const g = n.path.slice(dir.length + 1).split("/").slice(0, -1).join(" › "); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(n); }
    main.append(h("button", { class: "btn main", onclick: () => newNote(c) }, "New class note"));
    if (c.body.trim()) main.append(h("details", { class: "fold" }, h("summary", {}, "Course page"), body(c)));
    const sort = (a, b) => { const x = noteDate(a.name), y = noteDate(b.name); return x && y ? y - x || byTitle(a, b) : x ? 1 : y ? -1 : byTitle(a, b); };
    for (const g of [...groups.keys()].sort(collate)) main.append(label(g || "Notes"), h("div", { class: "rows" }, groups.get(g).sort(sort).map((n) => {
      const d = noteDate(n.name);
      return row(pageUrl(n.path), d ? d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : n.name, firstHeading(n) || firstLine(n));
    })));
    if (!notes.length) main.append(h("p", { class: "none" }, "No notes in this course yet."));
  }
  const firstHeading = (p) => { const m = /^#{1,6}\s+(.+)$/m.exec(p.body); return m ? MD.plain(m[1]) : ""; };

  /* ---------- one page ---------- */
  let shown = { notes: [] };
  const TYPED = ["type_of", "part_of", "example_of", "causes", "counters", "threatens", "applies_to", "requires", "supports", "contradicts", "developed_by", "summarizes", "related"];
  function body(pg) {
    const r = MD.render(pg.body), box = h("div", { class: "md" });
    box.append(r.frag); shown.notes = r.notes;
    box.querySelectorAll(":scope > h1, :scope > h2").forEach((x) => { const w = h("div", { class: "hd hd-" + x.tagName[1] }); x.replaceWith(w); w.append(x); });
    wire(box, pg.path);
    return box;
  }
  function wire(box, from) {
    box.querySelectorAll("a.wl").forEach((a) => {
      const t = resolve(a.dataset.page, from);
      if (t) a.setAttribute("href", pageUrl(t, a.dataset.head)); else { a.classList.add("dead"); a.title = "Not in the vault"; }
    });
    box.querySelectorAll("a[href^='http']").forEach((a) => { a.target = "_blank"; a.rel = "noopener noreferrer"; });
    box.querySelectorAll("table").forEach((t) => { const w = h("div", { class: "tw" }); t.replaceWith(w); w.append(t); });
    box.querySelectorAll("li > input[type=checkbox]").forEach((i) => i.parentElement.classList.add("task"));
    box.querySelectorAll("img").forEach((i) => i.replaceWith(h("span", { class: "gone" }, i.alt || "Picture from the web (not loaded)")));
    box.querySelectorAll(".embed").forEach((s) => {
      const t = resolve(s.dataset.page, from), f = t && V.tree.find((x) => x.path === t);
      if (!f) { s.className = "gone"; s.textContent = `Missing: ${s.dataset.page}`; return; }
      if (!/\.(png|jpe?g|gif|webp|svg)$/i.test(t)) { s.className = "gone"; s.replaceChildren(/\.base$/i.test(t) ? "A table drawn by Obsidian on the desktop." : h("a", { href: pageUrl(t) }, base(t))); return; }
      s.className = "pic"; s.textContent = "Loading picture…";
      seen(s, async () => {
        try {
          const img = h("img", { alt: base(t) }); img.src = URL.createObjectURL(await GitHub.file(f));
          if (s.dataset.size) img.style.width = s.dataset.size + "px";
          await img.decode().catch(() => {}); s.replaceChildren(img);
        } catch (e) { s.className = "gone"; s.textContent = e.kind === "offline" ? "This picture hasn't been opened before, so it needs a connection." : "Couldn't load this picture."; }
      });
    });
  }
  function seen(el, fn) { const o = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); fn(); } }, { rootMargin: "600px" }); o.observe(el); }

  function page(path) {
    const pg = V.pages.get(path);
    if (!pg) return other(path);
    shown = { notes: [], path };
    const tinny = isTin(path), draft = pg.fm.status === "draft";
    drawBar(pg.name, h("span", { class: "ibs" }, editable(path) && h("button", { class: "ib", "aria-label": tinny ? "Edit this note" : "Edit this page", onclick: () => edit(path) }, icon("edit")), h("button", { class: "ib", "aria-label": "Page options", onclick: () => options(pg) }, icon("more"))));
    const d = tinny && noteDate(pg.name);
    const meta = tinny ? [pg.fm.course || "Notebook", d ? d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }) : pg.fm.semester]
      : [ONE[pg.kind] || pg.kind, draft ? "Draft" : pg.fm.status === "verified" ? `Verified ${day(pg.fm.verified_on)}` : ""];
    main.append(h("h1", { class: "grad" + (draft ? " dull" : "") }, pg.name), h("p", { class: "meta" + (draft ? " is-draft" : "") }, meta.filter(Boolean).join(" · ")));
    const ch = arr(pg.fm.changes_since_verified);
    if (draft && ch.length) { const box = h("div", { class: "co co-changes" }, h("div", { class: "co-t" }, "Changed since you verified it"), h("ul", {}, ch.map((c) => h("li", {}, MD.inline(c))))); wire(box, path); main.append(box); }
    if (edits[path] && edits[path].state !== "draft") main.append(h("div", { class: "co co-changes" }, h("div", { class: "co-t" }, edits[path].state === "conflict" ? "Your edit hasn't been saved" : "Waiting to send"), h("p", {}, edits[path].state === "conflict" ? "This note changed on GitHub too." : "Your edit is saved on this phone and goes to GitHub when it can."), h("button", { class: "btn", onclick: () => edit(path) }, edits[path].state === "conflict" ? "Review" : "Open your edit")));
    if (pg.fm.transcription === "draft") main.append(h("div", { class: "co co-changes" }, h("div", { class: "co-t" }, "Transcription not checked yet")));
    if (pg.kind === "Source Cards") main.append(h("p", { class: "meta" }, pg.fm.reliability && pg.fm.credibility ? `Rated ${pg.fm.reliability}-${pg.fm.credibility}` : "Not rated yet"));
    main.append(body(pg));
    if (pg.fm.file) { const t = resolve(pg.fm.file.replace(/^.*\[\[|\]\].*$/g, "")); if (t) main.append(h("a", { class: "btn", href: pageUrl(t) }, "Open the original")); }
    if (Atlas.inLinks(path)) main.append(connections(pg)); // wiki pages, perspectives and source cards: the desktop's Connections
    if (draft && Review.reviewable(path)) main.append(reviewCard(pg));
    const typed = TYPED.map((k) => [k, arr(pg.fm[k]).flatMap((x) => MD.links(x))]).filter(([, l]) => l.length), back = backlinks(path);
    const n = typed.reduce((a, [, l]) => a + l.length, 0) + back.length;
    if (n && !Atlas.inLinks(path)) {
      const box = h("details", { class: "fold" }, h("summary", {}, "Connections", h("span", { class: "row-n" }, n)));
      for (const [k, l] of typed) box.append(h("h3", {}, k.replace(/_/g, " ")), h("ul", { class: "links" }, l.map((x) => { const t = resolve(x.page, path); return h("li", {}, t ? h("a", { href: pageUrl(t, x.head) }, x.label) : h("span", { class: "dead" }, x.label)); })));
      if (back.length) box.append(h("h3", {}, "Linked from"), h("ul", { class: "links" }, back.map((b) => h("li", {}, h("a", { href: pageUrl(b.path) }, b.name)))));
      main.append(box);
    }
    if (tinny) neighbors(pg);
  }
  /** Earlier and later notes of the same course. */
  function neighbors(pg) {
    const dir = pg.path.split("/").slice(0, -1).join("/"), list = under(dir).filter((p) => noteDate(p.name)).sort((a, b) => noteDate(a.name) - noteDate(b.name));
    const i = list.indexOf(pg); if (i < 0) return;
    const b = (p, t) => (p ? h("a", { class: "btn", href: pageUrl(p.path) }, t) : h("span", {}));
    main.append(h("div", { class: "pair" }, b(list[i - 1], "Earlier note"), b(list[i + 1], "Later note")));
  }
  function missing(p) { drawBar("Not found"); main.append(h("h1", { class: "grad dull" }, "Not in the vault"), h("p", { class: "lead" }, `${p || "That page"} isn't in the copy on this phone. It may have been renamed or deleted.`)); }
  /** A file that isn't kept on the phone: a source, a text copy, a picture. */
  async function other(path) {
    const f = V.tree.find((x) => x.path === path);
    if (!f) return missing(path);
    drawBar(base(path));
    const here = location.hash, note = h("p", { class: "lead" }, "Getting this file from GitHub…");
    main.append(h("h1", { class: "grad" }, base(path)), h("p", { class: "meta" }, path.split("/").slice(0, -1).join(" › ")), note);
    let blob; try { blob = await GitHub.file(f); } catch (e) { note.textContent = e.kind === "offline" ? "This file isn't kept on the phone, so it needs a connection." : e.message; return; }
    if (location.hash !== here) return;
    if (/\.md$/i.test(path)) {
      const { body: b } = MD.split(await blob.text()); if (location.hash !== here) return;
      shown = { notes: [], path }; note.replaceWith(body({ path, body: b }));
      const hd = new URLSearchParams(here.split("?")[1] || "").get("h"); if (hd) jump(hd);
    } else if (/^image\//.test(blob.type)) { const i = h("img", { class: "full", alt: base(path) }); i.src = URL.createObjectURL(blob); note.replaceWith(i); }
    else {
      const name = path.split("/").pop(), file = new File([blob], name, { type: blob.type });
      note.textContent = `${name.split(".").pop().toUpperCase()} file, ${(blob.size / 1e6).toFixed(1)} MB. It opens outside this app.`;
      main.append(h("button", { class: "btn main", onclick: async () => {
        try { if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] }); else { const a = h("a", { href: URL.createObjectURL(blob), download: name }); a.click(); } }
        catch (e) { if (e.name !== "AbortError") toast("Couldn't open that file here."); }
      } }, "Open or save"));
    }
  }

  /* ---------- sheets ---------- */
  function openSheet(...kids) {
    const last = document.activeElement;
    if (Editor.isOpen() && last && last.blur) last.blur(); // lowers the keyboard so the sheet isn't hidden behind it
    sheet.replaceChildren(h("div", { class: "shade", onclick: closeSheet }), h("div", { class: "sheet", role: "dialog", "aria-modal": "true", tabindex: "-1" }, h("button", { class: "ib x", "aria-label": "Close", onclick: closeSheet }, icon("close")), ...kids));
    sheet.hidden = false; sheet.querySelector(".sheet").focus(); sheet._last = last;
  }
  function closeSheet() { if (sheet.hidden) return; sheet.hidden = true; sheet.replaceChildren(); if (sheet._last && sheet._last.isConnected) sheet._last.focus({ preventScroll: true }); }
  addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });
  function footnote(n) {
    const f = shown.notes[n - 1]; if (!f) return;
    const box = h("div", { class: "md" }); box.append(f.cloneNode(true)); wire(box, shown.path);
    openSheet(h("h2", { class: "lab" }, `Footnote ${n}`), box);
  }
  function options(pg) {
    const props = Object.entries(pg.fm).filter(([k, v]) => arr(v).length && !TYPED.includes(k));
    const ask = `Read _AGENTS.md first, then answer from the Coppermind. ${isTin(pg.path) ? "This is about the Tinmind: you may read the note" : "My question is about the page"} "${pg.path}". `;
    openSheet(h("h2", { class: "lab" }, "This page"), editable(pg.path) ? h("button", { class: "btn", onclick: () => { closeSheet(); edit(pg.path); } }, isTin(pg.path) ? "Edit this note" : "Edit this page") : "",
      pg.fm.status === "draft" && Review.reviewable(pg.path) ? [h("button", { class: "btn main", onclick: () => verifySheet(pg.path) }, "Verify this page"), h("button", { class: "btn bad", onclick: () => rejectSheet(pg.path) }, "Reject this page")] : "",
      Atlas.inAtlas(pg.path) && V.pages.has("_topics.md") ? h("a", { class: "btn", href: "#/map?p=" + encodeURIComponent(pg.path) }, "Show on the atlas") : "",
      h("a", { class: "btn main", target: "_blank", rel: "noopener", href: `https://claude.ai/code/new?repo=${encodeURIComponent(cfg.repo).replace("%2F", "/")}&mode=plan&q=${encodeURIComponent(ask)}` }, "Ask Claude about it"),
      h("p", { class: "lead" }, "Opens Claude with this page named and your repository picked. You finish the question."),
      props.length ? h("details", { class: "fold" }, h("summary", {}, "Properties"), h("dl", {}, props.map(([k, v]) => [h("dt", {}, k.replace(/_/g, " ")), h("dd", {}, arr(v).map(MD.plain).join(", "))]))) : "");
  }

  /* ---------- search ---------- */
  function find(q, scope) {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), whole = q.toLowerCase().trim(), out = [];
    if (!words.length) return out;
    for (const pg of V.pages.values()) {
      const t = isTin(pg.path);
      if (pg.path === "_dashboard.md" || pg.path === "_topics.md" || (scope === "Coppermind" && t) || (scope === "Tinmind" && !t)) continue;
      const name = pg.name.toLowerCase(), al = arr(pg.fm.aliases).join(" · ").toLowerCase(), text = pg.low || (pg.low = pg.body.toLowerCase());
      let s = name === whole || al.split(" · ").includes(whole) ? 100 : name.startsWith(whole) ? 60 : name.includes(whole) ? 40 : text.includes(whole) ? 8 : 0;
      if (!words.every((w) => { if (name.includes(w)) { s += 14; return true; } if (al.includes(w)) { s += 9; return true; } const i = text.indexOf(w); if (i < 0) return false; s += Math.min(6, 1 + text.split(w, 7).length - 1); return true; })) continue;
      if (pg.kind === "SCHEMAS") s -= 30;
      out.push([s, pg]);
    }
    return out.sort((a, b) => b[0] - a[0] || byTitle(a[1], b[1])).map((x) => x[1]);
  }
  function snippet(pg, q) {
    const w = q.toLowerCase().split(/\s+/).filter(Boolean), lines = pg.body.replace(/^\[\^[^\]]+\]:.*$/gm, "").split("\n");
    const l = lines.find((x) => x.toLowerCase().includes(q.toLowerCase().trim())) || lines.find((x) => w.some((y) => x.toLowerCase().includes(y)));
    if (!l) return summaryOf(pg) || firstLine(pg);
    const t = MD.plain(l.replace(/^[\s>#|*+-]+|^\s*\d+\.\s/g, "")), i = Math.max(0, ...w.map((y) => t.toLowerCase().indexOf(y)));
    return (i > 60 ? "…" : "") + t.slice(i > 60 ? t.indexOf(" ", i - 50) + 1 : 0).slice(0, 170);
  }
  function lit(text, q) {
    const w = q.split(/\s+/).filter(Boolean).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return w.length ? text.split(new RegExp(`(${w.join("|")})`, "gi")).map((p, i) => (i % 2 ? h("mark", {}, p) : p)) : [text];
  }
  function search() {
    bar.hidden = true;
    const input = h("input", { type: "search", class: "inp", value: memory.q, placeholder: "Search titles and text", "aria-label": "Search", autocomplete: "off", autocapitalize: "off", enterkeyhint: "search" });
    const box = h("div", { class: "rows" }), seg = h("div", { class: "seg", role: "group", "aria-label": "Where to search" });
    const draw = () => {
      seg.replaceChildren(...["All", "Coppermind", "Tinmind"].map((s) => h("button", { class: s === memory.scope ? "on" : "", "aria-pressed": String(s === memory.scope), onclick: () => { memory.scope = s; draw(); } }, s)));
      const q = memory.q.trim(), r = find(q, memory.scope);
      box.replaceChildren(...(!q ? [h("p", { class: "none" }, `Searches all ${V.pages.size} pages on this phone, offline too.`)] : !r.length ? [h("p", { class: "none" }, `Nothing contains “${q}”.`)]
        : [h("p", { class: "count" }, plural(r.length, "page") + (r.length > 60 ? ", first 60 shown" : "")), ...r.slice(0, 60).map((p) => h("a", { class: "row" + (p.fm.status === "draft" ? " draft" : ""), href: pageUrl(p.path) }, h("span", { class: "row-b" }, h("span", { class: "row-k" }, isTin(p.path) ? `Tinmind · ${p.fm.course || "Notebook"}` : ONE[p.kind] || p.kind), h("span", { class: "row-t" }, lit(p.name, q)), h("span", { class: "row-s" }, lit(snippet(p, q), q)))))]));
    };
    let t; input.addEventListener("input", () => { memory.q = input.value; clearTimeout(t); t = setTimeout(draw, 90); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
    draw(); main.append(h("div", { class: "stick" }, input, seg), box);
    if (!memory.q) input.focus({ preventScroll: true });
  }

  /* ---------- More ---------- */
  function more() {
    bar.hidden = true;
    const size = localStorage.getItem("cm-size") || "m";
    main.append(h("h1", { class: "grad" }, "More"), label("Syncing"),
      h("p", { class: "lead" }, V.head ? `The last push to GitHub was ${moment(V.head.when)}. Anything done on a desktop since then isn't here until that desktop pushes.` : "Nothing has been synced yet."), stamp(),
      queuedCount() ? h("div", { class: "co co-changes" }, h("div", { class: "co-t" }, `${plural(queuedCount(), "edit")} waiting to send`), h("button", { class: "btn", onclick: () => flush(true) }, "Send now")) : "",
      h("p", { class: "lead" }, "Reading needs a key with Contents set to Read-only. Editing, verifying and rejecting need Read and write."),
      label("Text size"), h("div", { class: "seg" }, [["s", "Small"], ["m", "Medium"], ["l", "Large"]].map(([k, t]) => h("button", { class: k === size ? "on" : "", "aria-pressed": String(k === size), onclick: () => { localStorage.setItem("cm-size", k); sizes(); show(scrollY); } }, t))),
      label("Rules"), h("div", { class: "rows" }, [...V.pages.values()].filter((p) => p.kind === "SCHEMAS").sort(byTitle).map((p) => pageRow(p, p.fm.version ? `Version ${p.fm.version}` : ""))),
      label("This phone"), h("p", { class: "lead" }, `${V.pages.size} pages from ${cfg.repo} are kept on this phone. App version ${VERSION}${PREVIEW ? " (preview on the desktop: edits stay in the preview)" : ""}.`),
      h("button", { class: "btn", onclick: () => setup(cfg.repo) }, "Change the key or repository"),
      h("button", { class: "btn bad", onclick: () => openSheet(h("h2", { class: "lab" }, "Remove everything?"), h("p", { class: "lead" }, "This erases the key and every page from this phone. Nothing on GitHub or your computers changes."), h("button", { class: "btn bad", onclick: wipe }, "Remove from this phone")) }, "Remove from this phone"));
  }
  async function wipe() { localStorage.removeItem("cm-cfg"); await Store.wipe(); closeSheet(); history.replaceState({ at: 0 }, "", "#/"); location.reload(); }
  const sizes = () => { document.documentElement.dataset.size = localStorage.getItem("cm-size") || "m"; };


  /* ---------- verify and reject ---------- */
  const halt = (m) => { const e = new Error(m); e.halt = true; return e; };
  /** The two buttons at the end of a draft. */
  function reviewCard(pg) {
    const re = changesOf(pg).length > 0, fl = flagsOf(pg), l = queue(), i = l.findIndex((p) => p.path === pg.path);
    return h("div", { class: "review-card" }, h("h2", { class: "lab" }, re ? "Review the changes" : "Review this draft"),
      h("p", { class: "lead" }, (i >= 0 ? `${i + 1} of ${l.length} in the queue. ` : "") + (re ? "The Coppermind changed this page after you verified it." : "Read it, then decide.")),
      fl.length ? h("ul", { class: "q-flags" }, fl.map((f) => h("li", { class: "q-f-" + f.kind }, Review.flagName(f)))) : h("p", { class: "q-ok" }, "No open flags."),
      h("div", { class: "trio" }, h("button", { class: "btn main", onclick: () => verifySheet(pg.path) }, "Verify"), h("button", { class: "btn", onclick: () => skip(pg.path) }, "Skip"), h("button", { class: "btn bad", onclick: () => rejectSheet(pg.path) }, "Reject")),
      h("a", { class: "q-back", href: "#/review" }, "Review queue"));
  }
  /** An edit not yet on GitHub blocks reviewing, because the review must be of what GitHub holds. */
  function pending(path) { if (edits[path]) { toast("This page has an edit that isn't on GitHub yet. Open it with the pencil and finish it first."); return true; } return false; }
  /** Where to go once this draft is dealt with: the next one in the list, or the list itself. */
  function nextAfter(path) { const l = queue(), i = l.findIndex((p) => p.path === path); const n = (i < 0 ? l : l.slice(i + 1).concat(l.slice(0, i))).find((p) => p.path !== path); return n ? pageUrl(n.path) : "#/review"; }
  /** Moves a draft to the end of the queue for now and opens the next one. */
  function skip(path) {
    const nxt = nextAfter(path); skipped = skipped.filter((p) => p !== path).concat(path);
    toast(`Skipped ${base(path)}. It's at the end of the queue until the app is closed.`);
    if (nxt === pageUrl(path)) return show(scrollY);
    history.replaceState({ at }, "", nxt); show(0);
  }
  function moveOn(url) { closeSheet(); history.replaceState({ at }, "", url); show(0); }
  /**
   * The verify animation, as on the desktop: the page is stamped with a check, bursts into copper and teal sparks and slides away,
   * then the next draft slides in with a "Next" pill. With "Open the next draft" off only the stamp and sparks play and the page stays.
   */
  function playVerify(name, url, slide) {
    closeSheet();
    const left = queue().length, last = !left;
    if (Q.fx === false || matchMedia("(prefers-reduced-motion: reduce)").matches) { toast(`${name} is verified`); return moveOn(url); }
    const ov = h("div", { class: "vf-ov", "aria-hidden": "true" }, h("div", { class: "vf-ring" }), h("div", { class: "vf-badge" }, icon("check")), h("div", { class: "vf-label" }, last ? "All drafts verified" : "Verified"));
    const cols = ["#d98a4a", "#86d2c1", "#e0a846", "#5fae9e"];
    for (let i = 0; i < 30; i++) {
      const ang = (i / 30) * Math.PI * 2 + (i % 3) * 0.21, d = 70 + ((i * 53) % 120), p = h("span", { class: "vf-p" });
      p.style.setProperty("--dx", Math.round(Math.cos(ang) * d) + "px"); p.style.setProperty("--dy", Math.round(Math.sin(ang) * d) + "px");
      p.style.setProperty("--s", 3 + (i % 4) + "px"); p.style.setProperty("--c", cols[i % 4]); p.style.animationDelay = (i % 5) * 22 + "ms";
      ov.append(p);
    }
    const sr = h("p", { class: "sr", role: "status" }, `${name} is verified`); // what a screen reader hears, in place of the stamp
    document.body.append(ov, sr);
    if (slide) main.classList.add("vf-out");
    setTimeout(() => {
      ov.remove(); main.classList.remove("vf-out");
      moveOn(url);
      if (slide) { main.classList.add("vf-in"); setTimeout(() => main.classList.remove("vf-in"), 650); }
      const nx = slide && url.startsWith("#/p/") ? V.pages.get(decodeURIComponent(url.slice(4).split("?")[0])) : null;
      if (nx) { const pill = h("div", { class: "vf-next", "aria-hidden": "true" }, h("span", { class: "vf-nm" }, `Next: ${nx.name}`), h("span", {}, ` · ${left} left`)); document.body.append(pill); setTimeout(() => pill.remove(), 2200); }
      setTimeout(() => sr.remove(), 3000);
    }, 700);
  }
  /** The page is in the phone's copy as GitHub now holds it. */
  async function adopt(path, raw, sha, gone) {
    V.back = null; V.atlas = null;
    if (gone) {
      V.pages.delete(path); V.tree = V.tree.filter((f) => f.path !== path);
      for (const [k, l] of V.byName) { const r = l.filter((x) => x !== path); if (r.length) V.byName.set(k, r); else V.byName.delete(k); }
      await Store.finish([path], { tree: V.tree });
    } else {
      const { fm, body } = MD.split(raw); V.pages.set(path, { path, sha, name: base(path), fm, body, kind: kindOf(path), raw });
      const f = V.tree.find((x) => x.path === path); if (f) f.sha = sha;
      await Store.put([{ path, sha, text: raw }]); await Store.setMeta("tree", V.tree);
    }
  }
  /** What went wrong, in words, for the person. */
  function whyNot(x) {
    if (x.halt) return x.message;
    if (x.kind === "offline") return "This needs a connection. Nothing was changed.";
    return x.kind ? x.message : "Couldn't finish: " + x.message;
  }
  const NO_LOG = (p) => `There is no log file for this month yet (${p}). Open Obsidian once so Nicrosil starts it, then try again. Nothing was changed.`;

  function verifySheet(path) {
    const pg = V.pages.get(path); if (!pg || pending(path)) return;
    const card = pg.kind === "Source Cards", fl = Review.flags(pg.raw || ""), ch = arr(pg.fm.changes_since_verified);
    const box = h("div", {}, h("h2", { class: "lab" }, `Verify ${pg.name}`));
    if (pg.fm.status !== "draft") return toast("This page is already verified.");
    let rel = "", cred = "";
    if (card) {
      const have = Review.rated(pg.fm), prop = Review.proposed(pg.raw);
      rel = have.rel || (prop && prop.rel) || ""; cred = have.cred || (prop && prop.cred) || "";
    }
    const go = h("button", { class: "btn main", onclick: () => run() }, "Verify");
    const note = h("textarea", { class: "inp note", rows: 2, placeholder: "What did you change while reading it? (optional)", "aria-label": "What you changed", maxlength: 400 });
    const pick = (title, list, get, set) => { const row = h("div", { class: "seg wrap" }); const draw = () => row.replaceChildren(...list.map(([k]) => h("button", { class: get() === k ? "on" : "", "aria-pressed": String(get() === k), onclick: () => { set(k); draw(); sync(); } }, k))); draw(); const d = h("p", { class: "lead sm" }); const sync2 = () => { const f = list.find(([k]) => k === get()); d.textContent = f ? f[1] : ""; }; row.addEventListener("click", sync2); sync2(); return h("div", {}, h("h3", {}, title), row, d); };
    const sync = () => { go.disabled = card && !(rel && cred); };
    if (card) box.append(h("p", { class: "lead" }, "A source card needs its rating before it can be verified."), pick("How reliable is the source?", Review.REL, () => rel, (k) => { rel = k; }), pick("How credible is this information?", Review.CRED, () => cred, (k) => { cred = k; }));
    if (ch.length) box.append(h("div", { class: "co co-changes" }, h("div", { class: "co-t" }, "Changed since you verified it"), h("ul", {}, ch.map((c) => h("li", {}, MD.inline(c))))));
    if (fl.length) box.append(h("div", { class: "co co-caution" }, h("div", { class: "co-t" }, plural(fl.length, "flag") + " still on this page"), h("ul", {}, fl.map((f) => h("li", {}, Review.flagName(f)))), h("p", { class: "lead sm" }, "Verifying keeps them and lists them in the log.")));
    const err = h("p", { class: "err" });
    box.append(note, err, go, h("p", { class: "lead sm" }, "Saves to GitHub as one commit with the log entry. Nicrosil updates the index next time it opens."));
    sync(); openSheet(box);
    async function run() {
      go.disabled = true; go.textContent = "Verifying…"; err.textContent = "";
      const date = Review.today(), logP = Review.logPath(date), name = pg.name, text = note.value.trim();
      try {
        const r = await GitHub.commit(`phone verify: ${name}`, async (read) => {
          const cur = await read(path); if (!cur) throw halt("This page was deleted on GitHub.");
          if (cur.sha !== pg.sha) throw halt("This page changed on GitHub since this copy. Tap the sync line on the Home screen, read it again, then verify.");
          if (MD.split(cur.text).fm.status !== "draft") throw halt("This page is already verified on GitHub.");
          const log = await read(logP); if (!log) throw halt(NO_LOG(logP));
          const page = Review.verified(cur.text, date, card ? { rel, cred } : null);
          return { set: { [path]: page, [logP]: Review.addToLog(log.text, Review.verifyEntry({ name, date, note: text, openFlags: Review.flags(cur.text) })) } };
        });
        const nxt = nextAfter(path);
        await adopt(path, Review.verified(pg.raw, date, card ? { rel, cred } : null), r.shas[path]);
        playVerify(name, Q.auto ? nxt : pageUrl(path), Q.auto);
      } catch (x) { err.textContent = whyNot(x); go.disabled = false; go.textContent = "Verify"; sync(); }
    }
  }

  function rejectSheet(path) {
    const pg = V.pages.get(path); if (!pg || pending(path)) return;
    if (pg.fm.status !== "draft") return toast("Only drafts can be rejected.");
    const dang = backlinks(path).map((b) => b.name).sort(collate);
    const why = h("textarea", { class: "inp note", rows: 3, placeholder: "Why is it being rejected?", "aria-label": "Reason", maxlength: 400 });
    const err = h("p", { class: "err" });
    const go = h("button", { class: "btn bad", disabled: true, onclick: () => run() }, "Reject and delete");
    why.addEventListener("input", () => { go.disabled = !why.value.trim(); });
    const box = h("div", {}, h("h2", { class: "lab" }, `Reject ${pg.name}?`), h("p", { class: "lead" }, "The page is deleted from GitHub, and the reason goes in the log. It can be brought back from GitHub's history."));
    if (dang.length) box.append(h("div", { class: "co co-warning" }, h("div", { class: "co-t" }, `${plural(dang.length, "page")} still link to it`), h("p", {}, dang.slice(0, 12).join(", ") + (dang.length > 12 ? `, and ${dang.length - 12} more` : "")), h("p", { class: "lead sm" }, "Those links stay as they are, and the log lists them.")));
    box.append(why, err, go); openSheet(box);
    async function run() {
      go.disabled = true; go.textContent = "Rejecting…"; err.textContent = "";
      const date = Review.today(), logP = Review.logPath(date), name = pg.name, reason = why.value.trim();
      try {
        await GitHub.commit(`phone reject: ${name}`, async (read) => {
          const cur = await read(path); if (!cur) throw halt("This page is already gone from GitHub.");
          if (cur.sha !== pg.sha) throw halt("This page changed on GitHub since this copy. Tap the sync line on the Home screen, read it again, then reject.");
          if (MD.split(cur.text).fm.status !== "draft") throw halt("This page is verified on GitHub, so it can't be rejected.");
          const log = await read(logP); if (!log) throw halt(NO_LOG(logP));
          return { set: { [logP]: Review.addToLog(log.text, Review.rejectEntry({ name, date, reason, dangling: dang })) }, del: [path] };
        });
        const nxt = nextAfter(path); delete edits[path]; keepEdits();
        await adopt(path, null, null, true);
        toast(`${name} was rejected`); moveOn(Q.auto ? nxt : "#/review");
      } catch (x) { err.textContent = whyNot(x); go.disabled = !why.value.trim(); go.textContent = "Reject and delete"; }
    }
  }

  /* ---------- editing (any page, but never the status) ---------- */
  // edits[path] = { base: sha it was started from (null for a new note), text: the note body, head: its property block, eol, state: "draft" | "queued" | "conflict", at }
  let edits = {};
  try { edits = JSON.parse(localStorage.getItem("cm-edits") || "{}"); } catch (e) { edits = {}; }
  const keepEdits = () => { try { localStorage.setItem("cm-edits", JSON.stringify(edits)); } catch (e) { toast("This phone is out of room to keep your edit."); } };
  const queuedCount = () => Object.values(edits).filter((e) => e.state !== "draft").length;
  const eolOf = (raw) => (/\r\n/.test(raw) && !/(?<!\r)\n/.test(raw) ? "\r\n" : "\n");
  const rawOf = (path, e) => e.head.replace(/\r?\n/g, e.eol) + e.text.replace(/\r?\n/g, e.eol);
  const today = () => { const d = new Date(); return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getFullYear()).slice(2)}`; };
  let sending = false;

  /** The open editor, if any: { path, push }. Its note is saved by the editor itself, so flush() leaves it alone. */
  let live = null;
  const flight = {}; // path -> the send in progress, so two sends of one note never race each other
  const IDLE = 8000, GAP = 45000; // autosave: after 8 s without typing, and at most about once a minute

  /** Opens the editor on a note, carrying on from any unsaved edit. It saves to GitHub by itself while you write. */
  function edit(path, fresh) {
    const pg = V.pages.get(path);
    let e = edits[path];
    if (e && e.state === "conflict") return conflict(path);
    if (!e) {
      if (!pg && !fresh) return missing(path);
      const raw = pg ? pg.raw : null, pt = raw != null ? MD.parts(raw) : { head: fresh.head, body: "" };
      e = edits[path] = { base: pg ? pg.sha : null, text: pt.body, head: pt.head, eol: raw != null ? eolOf(raw) : "\n", state: "draft", at: Date.now(), orig: pt.body };
      if (fresh) keepEdits();
    }
    const startText = e.text, name = base(path);
    const dirty = () => e.text !== (e.orig != null ? e.orig : startText); // changed since the last save to GitHub
    let ui, busyNow = false, off = false, failed = null, pushed = false, lastTry = 0, lastPush = 0, lastKey = Date.now(), timer = 0, tick = 0;
    const paint = () => { if (!ui) return;
      if (busyNow) ui.status("Saving…", "");
      else if (e.state === "conflict") ui.status("Changed on GitHub", "warn");
      else if (failed) ui.status("Not saved", "warn");
      else if (off && dirty()) ui.status("Offline", "warn");
      else ui.status(dirty() ? "Save" : "Saved", dirty() ? "" : "ok"); };
    const plan = () => { clearTimeout(timer); if (!dirty() || e.state === "conflict") return; timer = setTimeout(() => push(false), Math.max(IDLE, lastPush + GAP - Date.now())); };
    const stash = (t) => { e.text = t; e.at = Date.now(); lastKey = e.at; if (e.state === "queued") e.state = "draft"; clearTimeout(stash.t); stash.t = setTimeout(keepEdits, 400); paint(); plan(); };
    const stop = () => { clearTimeout(timer); clearInterval(tick); clearTimeout(stash.t); };
    /** Sends what is written now. Returns "done", "offline", "conflict" or a message. Nothing is closed or shown here. */
    const push = async (user) => {
      if (!ui) return "done";
      clearTimeout(timer);
      if (!dirty()) { paint(); return "done"; }
      if (e.state === "conflict") { paint(); return "conflict"; }
      busyNow = true; lastTry = Date.now(); e.state = "queued"; keepEdits(); paint();
      const r = await send(path);
      busyNow = false;
      if (r === "done") { off = false; failed = null; pushed = true; lastPush = Date.now(); }
      else if (r === "offline") off = true;
      else if (r !== "conflict") { failed = r; if (user) toast(r); }
      paint(); if (r === "done") plan();
      return r;
    };
    const resolve = () => { stop(); live = null; Editor.hide(); show(scrollY); conflict(path); };
    const finish = () => {
      stop(); live = null; Editor.hide();
      if (!dirty()) delete edits[path];
      keepEdits();
      if (pushed) toast("Saved to GitHub");
      if (pushed && V.pages.has(path) && !location.hash.startsWith(pageUrl(path))) go(pageUrl(path)); else show(scrollY);
    };
    const done = async () => {
      if (!dirty() && e.state !== "conflict") return finish();
      const r = await push(true);
      if (r === "done") finish();
      else if (r === "offline") { toast("Saved on this phone. It will send when you're online."); finish(); }
      else if (r === "conflict") resolve();
      else openSheet(h("h2", { class: "lab" }, "Couldn't save"), h("p", { class: "lead" }, r + " Your words are still kept on this phone."),
        h("button", { class: "btn", onclick: () => closeSheet() }, "Keep editing"),
        h("button", { class: "btn", onclick: () => { closeSheet(); finish(); } }, "Leave, keep my changes"),
        h("button", { class: "btn bad", onclick: () => { closeSheet(); delete edits[path]; finish(); } }, "Throw away what isn't saved"));
    };
    ui = Editor.show({ title: name, text: e.text, onChange: stash, onClose: done, onSave: async () => { if ((await push(true)) === "conflict") resolve(); } });
    live = { path, push: () => push(false) };
    // a quiet check every 10 s: sends a long stretch of typing that never paused, and retries after being offline or failing
    tick = setInterval(() => { if (!dirty() || busyNow || e.state === "conflict" || Date.now() - lastKey < 2000) return; if (Date.now() - lastTry >= (off || failed ? 30000 : 90000)) push(false); }, 10000);
    paint(); plan();
  }

  /** Sends one saved edit to GitHub. Returns "done", "offline", "conflict", or a message to show. */
  async function send(path) {
    while (flight[path]) await flight[path].catch(() => {});
    if (!edits[path]) return "done";
    const p = sendNow(path); flight[path] = p;
    try { return await p; } finally { delete flight[path]; }
  }
  async function sendNow(path) {
    const e = edits[path]; if (!e) return "done";
    const message = `${e.base ? "phone edit" : "phone note"}: ${base(path)}`;
    const sent = e.text, raw = rawOf(path, e);
    try {
      const sha = await GitHub.put(path, raw, e.base, message);
      const { fm, body } = MD.split(raw);
      V.pages.set(path, { path, sha, name: base(path), fm, body, kind: kindOf(path), raw });
      if (!V.tree.some((f) => f.path === path)) V.tree.push({ path, sha });
      else V.tree.find((f) => f.path === path).sha = sha;
      const k = path.split("/").pop(), key = k.replace(/\.md$/i, "").toLowerCase();
      for (const n of new Set([key, k.toLowerCase()])) { const l = V.byName.get(n) || []; if (!l.includes(path)) { l.push(path); V.byName.set(n, l); } }
      V.back = null; V.atlas = null;
      await Store.put([{ path, sha, text: raw }]);
      await Store.setMeta("tree", V.tree);
      if (live && live.path === path) { e.base = sha; e.orig = sent; e.state = "draft"; } // still being written: carry on from this save
      else delete edits[path];
      keepEdits(); return "done";
    } catch (x) {
      if (x.kind === "offline") { e.state = "queued"; keepEdits(); return "offline"; }
      if (x.kind === "conflict") { e.state = "conflict"; keepEdits(); return "conflict"; }
      e.state = "draft"; keepEdits();
      return x.kind ? x.message : "Couldn't save: " + x.message;
    }
  }
  /** Sends every edit that was saved while offline. */
  async function flush(asked) {
    if (sending || !cfg) return;
    const todo = Object.keys(edits).filter((p) => edits[p].state === "queued" && !(live && live.path === p)); // the open editor saves its own note
    if (!todo.length) return;
    sending = true; let done = 0, bad = null;
    for (const p of todo) { const r = await send(p); if (r === "done") done++; else if (r === "conflict") bad = bad || p; else if (r !== "offline") { if (asked) toast(r); } }
    sending = false;
    if (done) { toast(`${plural(done, "edit")} sent to GitHub`); if (sheet.hidden && !Editor.isOpen()) show(scrollY); }
    if (bad && !Editor.isOpen()) conflict(bad);
  }
  /** The note changed on GitHub while you were editing. Nothing is overwritten without asking. */
  async function conflict(path) {
    const e = edits[path]; if (!e) return;
    let theirs; try { theirs = await GitHub.current(path); } catch (x) { return toast(x.kind ? x.message : "Couldn't read the note from GitHub."); }
    const mine = rawOf(path, e);
    const box = h("div", {}, h("h2", { class: "lab" }, `${base(path)} changed on GitHub`),
      h("p", { class: "lead" }, theirs ? "It was changed from another device while you were editing here. Pick which version to keep." : "It was deleted on GitHub while you were editing here."));
    const done = async (fn) => { closeSheet(); await fn(); show(scrollY); };
    if (theirs) box.append(h("button", { class: "btn", onclick: () => done(async () => {
        const { fm, body } = MD.split(theirs.text); V.pages.set(path, { path, sha: theirs.sha, name: base(path), fm, body, kind: kindOf(path), raw: theirs.text }); await Store.put([{ path, sha: theirs.sha, text: theirs.text }]);
        const f = V.tree.find((x) => x.path === path); if (f) f.sha = theirs.sha; await Store.setMeta("tree", V.tree); delete edits[path]; keepEdits(); toast("Using the GitHub version");
      }) }, "Use the GitHub version (drop mine)"),
      h("button", { class: "btn bad", onclick: () => done(async () => { e.base = theirs.sha; e.state = "queued"; keepEdits(); const r = await send(path); toast(r === "done" ? "Saved. Your version replaced the one on GitHub." : r === "offline" ? "Saved on this phone. It will send when you're online." : r); }) }, "Keep mine (replaces the GitHub version)"));
    else box.append(h("button", { class: "btn", onclick: () => done(async () => { e.base = null; e.state = "queued"; keepEdits(); await send(path); }) }, "Save mine as a new note"));
    box.append(h("button", { class: "btn", onclick: async () => { try { await navigator.clipboard.writeText(e.text); toast("Your text is copied"); } catch (x) { toast("Couldn't copy. Open your edit and copy it from there."); } } }, "Copy my text"),
      h("button", { class: "btn", onclick: () => { closeSheet(); e.state = "draft"; keepEdits(); edit(path); } }, "Keep editing"));
    openSheet(box);
  }
  /** Starts a note for today in a course, named like the course's other notes. */
  function newNote(c) {
    const dir = c.path.replace(/\.md$/, ""), mine = under(dir).map((n) => /^(.*?) \d\d-\d\d-\d\d\b/.exec(n.name)).filter(Boolean).map((m) => m[1]);
    const prefix = c.fm.code || (mine.length && [...new Set(mine)].sort((a, b) => mine.filter((x) => x === b).length - mine.filter((x) => x === a).length)[0]) || c.fm.course || c.name;
    const path = `${dir}/${prefix} ${today()}.md`;
    if (edits[path]) return edit(path);
    if (V.pages.has(path)) return go(pageUrl(path));
    const q = (v) => `"${String(v).replace(/"/g, '\\"')}"`;
    edit(path, { head: `---\ntype: course-note\ncourse: ${q(c.fm.course || c.name)}\nsemester: ${q(c.fm.semester || "")}\n---\n` });
  }

  /* ---------- setup and syncing ---------- */
  let cfg = null, syncing = null;
  function setup(repo) {
    document.body.classList.remove("tin"); bar.hidden = true; tabs.hidden = true;
    const installed = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    const r = h("input", { class: "inp", id: "f-repo", value: repo || "", placeholder: "owner/name", autocapitalize: "off", autocorrect: "off", spellcheck: "false", autocomplete: "off" });
    const k = h("input", { class: "inp", id: "f-key", type: "password", placeholder: "github_pat_…", autocapitalize: "off", autocorrect: "off", spellcheck: "false", autocomplete: "off" });
    const msg = h("p", { class: "err", role: "alert" }), b = h("button", { class: "btn main" }, "Connect");
    b.onclick = async () => {
      const name = r.value.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/(\.git)?\/?$/, ""), key = k.value.trim();
      if (!/^[\w.-]+\/[\w.-]+$/.test(name)) { msg.textContent = "Write the repository as owner/name, the two parts after github.com in its address."; return; }
      if (!key) { msg.textContent = "Paste the key GitHub gave you."; return; }
      b.disabled = true; msg.textContent = ""; b.textContent = "Connecting…";
      const old = cfg; GitHub.use({ repo: name, key });
      try {
        if (old && old.repo !== name) await Store.wipe();
        const have = new Map((await Store.all()).map((p) => [p.path, p.sha]));
        await GitHub.sync(have, (d, t) => { b.textContent = t ? `Getting pages… ${d} of ${t}` : "Connecting…"; });
        cfg = { repo: name, key }; localStorage.setItem("cm-cfg", JSON.stringify(cfg));
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        await load(); history.replaceState({ at: (at = 0) }, "", "#/"); show();
      } catch (e) { if (old) GitHub.use(old); msg.textContent = e.kind ? e.message : "Something went wrong while saving the pages: " + e.message; b.disabled = false; b.textContent = "Connect"; }
    };
    main.replaceChildren(h("div", { class: "hero" }, logo(), h("h1", { class: "grad" }, "The Coppermind")),
      installed ? "" : h("div", { class: "co co-changes" }, h("div", { class: "co-t" }, "Add it to your Home Screen first"), h("p", {}, "In Safari, tap Share, then Add to Home Screen, and open it from the new icon. The Home Screen app keeps its own storage, so a key entered here won't carry over.")),
      h("label", { class: "fl", for: "f-repo" }, "Repository"), r, h("label", { class: "fl", for: "f-key" }, "GitHub key"), k,
      h("p", { class: "lead" }, "The key stays on this phone and is sent only to GitHub. It needs one permission: Contents, read-only, on this one repository."), msg, b,
      cfg ? h("button", { class: "btn", onclick: () => show() }, "Cancel") : "");
    scrollTo(0, 0);
  }
  async function update(asked) {
    if (syncing || !cfg) return;
    syncing = (async () => {
      try {
        const r = await GitHub.sync(new Map([...V.pages.values()].map((p) => [p.path, p.sha])));
        const y = scrollY; syncing = null;
        if (r) {
          await load();
          const typing = document.activeElement && document.activeElement.matches("input");
          if (sheet.hidden && !typing && !Editor.isOpen() && $("f-key") === null) show(y); // redraw in place, without losing the spot
          toast(r.changed ? `${plural(r.changed, "page")} updated` : "Up to date");
        } else { V.checked = Date.now(); if (asked) toast("Already up to date with GitHub"); }
      } catch (e) {
        syncing = null;
        if (asked || (e.kind && e.kind !== "offline")) toast(e.kind ? e.message : "Couldn't save the update on this phone.");
      }
      restamp();
    })();
    restamp();
  }
  let listening = false;
  /** Page-wide listeners, set up once, before the first screen, so they work in the session where the key was first entered too. */
  function listen() {
    if (listening) return; listening = true;
    document.addEventListener("visibilitychange", () => { if (!cfg) return; if (document.hidden) { keepEdits(); if (live) live.push(); } else { if (Date.now() - V.checked > 60000) update(false); else restamp(); flush(false); } });
    addEventListener("online", () => { if (!cfg) return; flush(false); if (live) live.push(); });
  }
  async function start() {
    sizes();
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    try { cfg = JSON.parse(localStorage.getItem("cm-cfg")); } catch (e) { cfg = null; }
    listen();
    if (!cfg && PREVIEW) { cfg = { repo: "edgedancr/The-Coppermind", key: "preview" }; localStorage.setItem("cm-cfg", JSON.stringify(cfg)); }
    if ("serviceWorker" in navigator && !PREVIEW) navigator.serviceWorker.register("sw.js").catch(() => {}); // the preview always loads fresh files
    if (!cfg) return setup();
    GitHub.use(cfg);
    await load();
    history.replaceState({ at: 0 }, "", location.hash || "#/");
    show(); update(false); flush(false);
  }
  start().catch((e) => { main.replaceChildren(h("p", { class: "err" }, "The app couldn't open its storage: " + e.message)); });
})();
