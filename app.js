// The screens. Reading only: nothing here writes to GitHub.
"use strict";
(() => {
  const VERSION = "0.2.1";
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
  const V = { pages: new Map(), byName: new Map(), tree: [], head: null, checked: 0, back: null };
  const TIN = "The Tinmind/";
  const isTin = (p) => p.startsWith(TIN);
  const base = (p) => p.split("/").pop().replace(/\.md$/i, "");
  const collate = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }).compare;
  const byTitle = (a, b) => collate(a.name, b.name);

  async function load() {
    const [rows, tree, head, checked] = await Promise.all([Store.all(), Store.meta("tree"), Store.meta("head"), Store.meta("checked")]);
    V.pages = new Map(); V.byName = new Map(); V.back = null;
    V.tree = tree || rows.map((r) => ({ path: r.path, sha: r.sha })); V.head = head; V.checked = checked || 0;
    for (const r of rows) {
      const { fm, body } = MD.split(r.text);
      V.pages.set(r.path, { path: r.path, sha: r.sha, name: base(r.path), fm, body, kind: kindOf(r.path), raw: isTin(r.path) ? r.text : null });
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
  const drafts = () => [...V.pages.values()].filter((p) => p.fm.status === "draft").sort((a, b) => (arr(b.fm.changes_since_verified).length ? 1 : 0) - (arr(a.fm.changes_since_verified).length ? 1 : 0) || byTitle(a, b));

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
    main.replaceChildren();
    const routes = { "": home, tin, course, p: page, browse, review, search, more };
    document.body.classList.toggle("tin", part[0] === "tin" || part[0] === "course" || (part[0] === "p" && isTin(part[1] || "")));
    (routes[part[0]] || home)(part[1], opt);
    drawTabs(part[0] === "p" ? (isTin(part[1]) ? "tin" : "") : { course: "tin", browse: "", review: "" }[part[0]] ?? part[0]);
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
    main.append(h("div", { class: "hero" }, logo(), h("h1", { class: "grad" }, "The Coppermind"), q && h("p", { class: "q" }, q), stamp()),
      h("a", { class: "find", href: "#/search" }, icon("search"), "Search the Coppermind"));
    if (d.length) main.append(h("a", { class: "panel review", href: "#/review" }, h("span", { class: "big" }, d.length), h("span", {}, h("b", {}, "Waiting for review"), h("small", {}, "Read them here; verify on the desktop for now")), icon("right")));
    main.append(label("Browse"), h("div", { class: "grid" }, Object.keys(counts).sort((a, b) => counts[b] - counts[a]).map((k) => h("a", { class: "tile", href: "#/browse/" + encodeURIComponent(k) }, h("span", {}, k), h("b", {}, counts[k])))));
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
    drawBar("Review");
    const d = drafts(), re = d.filter((p) => arr(p.fm.changes_since_verified).length), nu = d.filter((p) => !arr(p.fm.changes_since_verified).length);
    main.append(h("h1", { class: "grad" }, "Waiting for review"), h("p", { class: "lead" }, "This version only reads. Verify these with Nicrosil on the desktop."));
    if (re.length) main.append(label(`Changed since verified · ${re.length}`), h("div", { class: "rows drafts" }, re.map((p) => pageRow(p, MD.plain(arr(p.fm.changes_since_verified).slice(-1)[0])))));
    if (nu.length) main.append(label(`New drafts · ${nu.length}`), h("div", { class: "rows drafts" }, nu.map((p) => pageRow(p))));
    if (!d.length) main.append(h("p", { class: "none" }, "Nothing is waiting."));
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
    main.append(h("div", { class: "hero" }, logo(), h("h1", { class: "grad" }, "The Tinmind"), q && h("p", { class: "q" }, q), stamp()),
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
    drawBar(pg.name, h("span", { class: "ibs" }, tinny && h("button", { class: "ib", "aria-label": "Edit this note", onclick: () => edit(path) }, icon("edit")), h("button", { class: "ib", "aria-label": "Page options", onclick: () => options(pg) }, icon("more"))));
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
    const typed = TYPED.map((k) => [k, arr(pg.fm[k]).flatMap((x) => MD.links(x))]).filter(([, l]) => l.length), back = backlinks(path);
    const n = typed.reduce((a, [, l]) => a + l.length, 0) + back.length;
    if (n) {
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
    openSheet(h("h2", { class: "lab" }, "This page"), isTin(pg.path) ? h("button", { class: "btn", onclick: () => { closeSheet(); edit(pg.path); } }, "Edit this note") : "",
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
      if (pg.path === "_dashboard.md" || (scope === "Coppermind" && t) || (scope === "Tinmind" && !t)) continue;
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
      h("p", { class: "lead" }, "Reading needs a key with Contents set to Read-only. Editing Tinmind notes needs Read and write."),
      label("Text size"), h("div", { class: "seg" }, [["s", "Small"], ["m", "Medium"], ["l", "Large"]].map(([k, t]) => h("button", { class: k === size ? "on" : "", "aria-pressed": String(k === size), onclick: () => { localStorage.setItem("cm-size", k); sizes(); show(scrollY); } }, t))),
      label("Rules"), h("div", { class: "rows" }, [...V.pages.values()].filter((p) => p.kind === "SCHEMAS").sort(byTitle).map((p) => pageRow(p, p.fm.version ? `Version ${p.fm.version}` : ""))),
      label("This phone"), h("p", { class: "lead" }, `${V.pages.size} pages from ${cfg.repo} are kept on this phone. App version ${VERSION}${PREVIEW ? " (preview on the desktop: edits stay in the preview)" : ""}.`),
      h("button", { class: "btn", onclick: () => setup(cfg.repo) }, "Change the key or repository"),
      h("button", { class: "btn bad", onclick: () => openSheet(h("h2", { class: "lab" }, "Remove everything?"), h("p", { class: "lead" }, "This erases the key and every page from this phone. Nothing on GitHub or your computers changes."), h("button", { class: "btn bad", onclick: wipe }, "Remove from this phone")) }, "Remove from this phone"));
  }
  async function wipe() { localStorage.removeItem("cm-cfg"); await Store.wipe(); closeSheet(); history.replaceState({ at: 0 }, "", "#/"); location.reload(); }
  const sizes = () => { document.documentElement.dataset.size = localStorage.getItem("cm-size") || "m"; };

  /* ---------- editing (Tinmind notes only) ---------- */
  // edits[path] = { base: sha it was started from (null for a new note), text: the note body, head: its property block, eol, state: "draft" | "queued" | "conflict", at }
  let edits = {};
  try { edits = JSON.parse(localStorage.getItem("cm-edits") || "{}"); } catch (e) { edits = {}; }
  const keepEdits = () => { try { localStorage.setItem("cm-edits", JSON.stringify(edits)); } catch (e) { toast("This phone is out of room to keep your edit."); } };
  const queuedCount = () => Object.values(edits).filter((e) => e.state !== "draft").length;
  const eolOf = (raw) => (/\r\n/.test(raw) && !/(?<!\r)\n/.test(raw) ? "\r\n" : "\n");
  const rawOf = (path, e) => e.head.replace(/\r?\n/g, e.eol) + e.text.replace(/\r?\n/g, e.eol);
  const today = () => { const d = new Date(); return `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-${String(d.getFullYear()).slice(2)}`; };
  let sending = false;

  /** Opens the editor on a note, carrying on from any unsaved edit. */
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
    let cur = e.text, ui;
    const stash = (t) => { cur = t; e.text = t; e.at = Date.now(); if (e.state === "queued") e.state = "draft"; clearTimeout(stash.t); stash.t = setTimeout(keepEdits, 400); };
    const leave = () => { clearTimeout(stash.t); Editor.hide(); keepEdits(); show(scrollY); };
    const close = (t) => {
      cur = t; e.text = t;
      if (e.state === "draft" && t === (e.orig != null ? e.orig : startText)) { delete edits[path]; keepEdits(); return leave(); }
      if (e.state !== "draft" && t === startText) return leave();
      openSheet(h("h2", { class: "lab" }, "Leave without saving?"), h("p", { class: "lead" }, "Your changes stay on this phone, so you can come back to them."),
        h("button", { class: "btn", onclick: () => { closeSheet(); leave(); } }, "Leave, keep my changes"),
        h("button", { class: "btn bad", onclick: () => { closeSheet(); delete edits[path]; leave(); } }, "Throw my changes away"));
    };
    const save = async (t) => {
      stash(t); clearTimeout(stash.t);
      if (t === (e.orig != null ? e.orig : startText) && e.state === "draft") { delete edits[path]; keepEdits(); return leave(); }
      e.state = "queued"; keepEdits(); ui.busy(true);
      const r = await send(path);
      ui.busy(false);
      if (r === "done") { Editor.hide(); toast("Saved to GitHub"); if (location.hash.startsWith(pageUrl(path))) show(scrollY); else go(pageUrl(path)); }
      else if (r === "conflict") { Editor.hide(); show(scrollY); conflict(path); }
      else if (r === "offline") { Editor.hide(); toast("Saved on this phone. It will send when you're online."); if (location.hash.startsWith(pageUrl(path))) show(scrollY); else go(pageUrl(path)); }
      else { toast(r); }
    };
    ui = Editor.show({ title: name, text: e.text, onChange: stash, onSave: save, onClose: close });
  }

  /** Sends one saved edit to GitHub. Returns "done", "offline", "conflict", or a message to show. */
  async function send(path) {
    const e = edits[path]; if (!e) return "done";
    const message = `${e.base ? "phone edit" : "phone note"}: ${base(path)}`;
    try {
      const sha = await GitHub.put(path, rawOf(path, e), e.base, message);
      const raw = rawOf(path, e), { fm, body } = MD.split(raw);
      V.pages.set(path, { path, sha, name: base(path), fm, body, kind: kindOf(path), raw });
      if (!V.tree.some((f) => f.path === path)) V.tree.push({ path, sha });
      else V.tree.find((f) => f.path === path).sha = sha;
      const k = path.split("/").pop(), key = k.replace(/\.md$/i, "").toLowerCase();
      for (const n of new Set([key, k.toLowerCase()])) { const l = V.byName.get(n) || []; if (!l.includes(path)) { l.push(path); V.byName.set(n, l); } }
      V.back = null;
      await Store.put([{ path, sha, text: raw }]);
      await Store.setMeta("tree", V.tree);
      delete edits[path]; keepEdits(); return "done";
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
    const todo = Object.keys(edits).filter((p) => edits[p].state === "queued");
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
  async function start() {
    sizes();
    if ("scrollRestoration" in history) history.scrollRestoration = "manual";
    try { cfg = JSON.parse(localStorage.getItem("cm-cfg")); } catch (e) { cfg = null; }
    if (!cfg && PREVIEW) { cfg = { repo: "edgedancr/The-Coppermind", key: "preview" }; localStorage.setItem("cm-cfg", JSON.stringify(cfg)); }
    if ("serviceWorker" in navigator && !PREVIEW) navigator.serviceWorker.register("sw.js").catch(() => {}); // the preview always loads fresh files
    if (!cfg) return setup();
    GitHub.use(cfg);
    await load();
    history.replaceState({ at: 0 }, "", location.hash || "#/");
    show(); update(false); flush(false);
    document.addEventListener("visibilitychange", () => { if (document.hidden) keepEdits(); else { if (Date.now() - V.checked > 60000) update(false); else restamp(); flush(false); } });
    addEventListener("online", () => flush(false));
  }
  start().catch((e) => { main.replaceChildren(h("p", { class: "err" }, "The app couldn't open its storage: " + e.message)); });
})();
