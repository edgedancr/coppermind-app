// The note editor, with a live preview like Obsidian's: the same editor Obsidian is built on (CodeMirror, vendor/cm.js).
// It edits the note's own text: headings, bold, highlights, lists, checkboxes and links are drawn as they will look,
// and a line's Markdown marks show again while the cursor is on it. Nothing here talks to GitHub; app.js decides what happens to the text.
"use strict";
const Editor = (() => {
  const el = document.getElementById("editor");
  const { EditorState, EditorSelection, EditorView, ViewPlugin, Decoration, WidgetType, keymap, drawSelection, history, historyKeymap, defaultKeymap, undo, redo,
    syntaxTree, Language, defineLanguageFacet, mdParser, GFM, Prec } = CM;
  let view = null, onChange = null, open = false;

  /* ---------- Markdown, as Obsidian reads it (GitHub's tables, task lists and strikethrough) ---------- */
  const md = new Language(defineLanguageFacet(), mdParser.configure([GFM]), [], "markdown");

  /* ---------- the live preview ---------- */
  class Bullet extends WidgetType {
    toDOM() { const s = document.createElement("span"); s.className = "lp-bullet"; s.textContent = "•"; return s; }
    eq() { return true; }
  }
  class Check extends WidgetType {
    constructor(on, at) { super(); this.on = on; this.at = at; }
    eq(o) { return o.on === this.on && o.at === this.at; }
    toDOM(v) {
      const b = document.createElement("input"); b.type = "checkbox"; b.className = "lp-check"; b.checked = this.on; b.setAttribute("aria-label", this.on ? "Done" : "Not done");
      b.addEventListener("mousedown", (e) => e.preventDefault()); // keep the keyboard where it is
      b.addEventListener("click", (e) => { e.preventDefault(); v.dispatch({ changes: { from: this.at + 1, to: this.at + 2, insert: this.on ? " " : "x" } }); });
      return b;
    }
    ignoreEvent() { return true; }
  }
  class Gap extends WidgetType { // a list item's indentation, drawn a fixed width so wrapped lines can line up
    constructor(d) { super(); this.d = d; }
    eq(o) { return o.d === this.d; }
    toDOM() { const s = document.createElement("span"); s.className = "lp-gap lp-g" + this.d; return s; }
  }
  class Rule extends WidgetType { toDOM() { const s = document.createElement("span"); s.className = "lp-hr"; return s; } eq() { return true; } }
  const HIDE = Decoration.replace({}), mark = (c) => Decoration.mark({ class: c }), line = (c) => Decoration.line({ class: c });
  const CALLOUT = /^>\s*\[!(\w+)\][+-]?\s*/i;

  /** The decorations for what is on screen. Lines the cursor is on keep their marks visible, as in Obsidian. */
  function build(view) {
    const out = [], st = view.state, doc = st.doc, tree = syntaxTree(st), focused = view.hasFocus;
    const active = new Set();
    if (focused) for (const r of st.selection.ranges) { const a = doc.lineAt(r.from).number, b = doc.lineAt(r.to).number; for (let n = a; n <= b; n++) active.add(n); }
    const on = (pos) => active.has(doc.lineAt(pos).number);
    const touches = (a, b) => focused && st.selection.ranges.some((r) => r.from <= b && r.to >= a);
    const code = []; // where regex-drawn marks must not reach
    let lastItemLine = -1;
    for (const { from, to } of view.visibleRanges) {
      tree.iterate({ from, to, enter: (n) => {
        const t = n.name;
        if (/^ATXHeading(\d)$/.test(t)) {
          const lv = t.slice(-1), ln = doc.lineAt(n.from);
          out.push(line("lp-hl lp-hl" + lv).range(ln.from));
          const m = n.node.getChild("HeaderMark");
          const start = m ? Math.min(n.to, m.to + (doc.sliceString(m.to, m.to + 1) === " " ? 1 : 0)) : n.from;
          if (m && !on(n.from)) out.push(HIDE.range(m.from, start));
          if (n.to > start) out.push(mark("lp-h lp-h" + lv).range(start, n.to));
          return;
        }
        if (t === "StrongEmphasis") out.push(mark("lp-strong").range(n.from, n.to));
        else if (t === "Emphasis") out.push(mark("lp-em").range(n.from, n.to));
        else if (t === "Strikethrough") out.push(mark("lp-strike").range(n.from, n.to));
        else if (t === "InlineCode") { out.push(mark("lp-code").range(n.from, n.to)); code.push([n.from, n.to]); }
        else if (t === "EmphasisMark" || t === "CodeMark" || t === "StrikethroughMark") {
          const p = n.node.parent;
          if (p && p.name === "FencedCode") return;
          if (!on(n.from)) out.push(HIDE.range(n.from, n.to)); else out.push(mark("lp-mark").range(n.from, n.to));
        }
        else if (t === "FencedCode") {
          code.push([n.from, n.to]);
          for (let l = doc.lineAt(n.from).number, e = doc.lineAt(n.to).number; l <= e; l++) out.push(line("lp-fence").range(doc.line(l).from));
          return false;
        }
        else if (t === "Link" && doc.sliceString(n.from, n.from + 2) === "[^") { // a footnote, [^1]: a small raised number
          const close = doc.sliceString(n.from, n.to).indexOf("]");
          if (close > 2 && !on(n.from)) out.push(HIDE.range(n.from, n.from + 2), mark("lp-fn").range(n.from + 2, n.from + close), HIDE.range(n.from + close, n.from + close + 1));
          else out.push(mark("lp-fn-raw").range(n.from, n.to));
          code.push([n.from, n.to]);
          return false;
        }
        else if (t === "Link") {
          const marks = n.node.getChildren("LinkMark");
          if (marks.length >= 2 && !on(n.from)) {
            out.push(HIDE.range(marks[0].from, marks[0].to), HIDE.range(marks[1].from, n.to));
            if (marks[1].from > marks[0].to) out.push(mark("lp-link").range(marks[0].to, marks[1].from));
          } else out.push(mark("lp-link").range(n.from, n.to));
          return false;
        }
        else if (t === "ListItem") {
          const L = doc.lineAt(n.from);
          if (L.from === lastItemLine) return; lastItemLine = L.from;
          const ws = /^[ \t]*/.exec(L.text)[0], depth = Math.min(8, (ws.match(/\t/g) || []).length + Math.floor(ws.replace(/\t/g, "").length / 4));
          const ordered = /^[ \t]*\d/.test(L.text);
          out.push(line(`lp-li lp-d${depth}${ordered ? " lp-ol" : ""}`).range(L.from));
          if (ws.length) out.push(Decoration.replace({ widget: new Gap(depth) }).range(L.from, L.from + ws.length));
        }
        else if (t === "ListMark") {
          const ch = doc.sliceString(n.from, n.to);
          if (/^[-*+]$/.test(ch) && !touches(n.from, n.to + 1)) out.push(Decoration.replace({ widget: new Bullet() }).range(n.from, n.to));
          else out.push(mark("lp-listmark").range(n.from, n.to));
        }
        else if (t === "TaskMarker") {
          const done = /x/i.test(doc.sliceString(n.from, n.to));
          if (!touches(n.from, n.to)) out.push(Decoration.replace({ widget: new Check(done, n.from) }).range(n.from, n.to));
          const ln = doc.lineAt(n.from); if (done && n.to < ln.to) out.push(mark("lp-done").range(n.to, ln.to));
        }
        else if (t === "Blockquote") {
          const first = doc.lineAt(n.from), m = CALLOUT.exec(first.text.replace(/^\s+/, "")), kind = m ? m[1].toLowerCase() : "";
          for (let l = first.number, e = doc.lineAt(n.to).number; l <= e; l++) {
            const L = doc.line(l);
            out.push(line((m ? "lp-co lp-co-" + kind : "lp-quote") + (l === first.number ? " lp-first" : "")).range(L.from));
            if (m && l === first.number) continue;
            const q = /^\s*>\s?/.exec(L.text);
            if (q && !active.has(l)) out.push(HIDE.range(L.from, L.from + q[0].length));
          }
          if (m) { // the callout's first line: "> [!caution] Title" shows as its title
            const lead = /^\s*/.exec(first.text)[0].length, end = first.from + lead + m[0].length;
            if (active.has(first.number)) out.push(mark("lp-co-title").range(first.from, first.to));
            else { out.push(HIDE.range(first.from, end)); if (first.to > end) out.push(mark("lp-co-title").range(end, first.to)); }
          }
          return;
        }
        else if (t === "HorizontalRule" && !on(n.from)) out.push(Decoration.replace({ widget: new Rule() }).range(n.from, n.to));
      } });
      // what Markdown itself doesn't know: ==highlights==, [[links]] and [^footnotes]
      for (let l = doc.lineAt(from).number, e = doc.lineAt(to).number; l <= e; l++) {
        const L = doc.line(l), act = active.has(l), inCode = (p) => code.some(([a, b]) => p >= a && p < b);
        for (const m of L.text.matchAll(/==(?=\S)(.+?)(?<=\S)==/g)) {
          const a = L.from + m.index, b = a + m[0].length; if (inCode(a)) continue;
          out.push(mark("lp-hl-text").range(a + 2, b - 2));
          if (!act) out.push(HIDE.range(a, a + 2), HIDE.range(b - 2, b)); else out.push(mark("lp-mark").range(a, a + 2), mark("lp-mark").range(b - 2, b));
        }
        for (const m of L.text.matchAll(/(!?)\[\[([^\]|]*?)(?:\|([^\]]*))?\]\]/g)) {
          const a = L.from + m.index, b = a + m[0].length; if (inCode(a) || m[1]) continue;
          if (act) { out.push(mark("lp-link").range(a, b)); continue; }
          if (m[3] !== undefined) { const s = b - 2 - m[3].length; out.push(HIDE.range(a, s), mark("lp-link").range(s, b - 2), HIDE.range(b - 2, b)); }
          else { out.push(HIDE.range(a, a + 2), mark("lp-link").range(a + 2, b - 2), HIDE.range(b - 2, b)); }
        }
        
      }
    }
    return Decoration.set(out, true);
  }
  const preview = ViewPlugin.fromClass(class {
    constructor(v) { this.decorations = safe(v); }
    update(u) { if (u.docChanged || u.selectionSet || u.viewportChanged || u.focusChanged) this.decorations = safe(u.view); }
  }, { decorations: (p) => p.decorations });
  /** A drawing mistake must never stop the typing: then the text is shown plain. */
  function safe(v) { try { return build(v); } catch (e) { console.error("live preview:", e); return Decoration.none; } }

  /* ---------- editing helpers (the buttons, and Return in a list) ---------- */
  const put = (changes, sel) => { view.dispatch({ changes, selection: sel, scrollIntoView: true, userEvent: "input" }); view.focus(); };
  /** Runs fn on every line the selection touches, keeping the cursor on the same text. */
  function reline(fn) {
    const st = view.state, r = st.selection.main, a = st.doc.lineAt(r.from), b = st.doc.lineAt(r.to), ch = [];
    for (let n = a.number; n <= b.number; n++) { const L = st.doc.line(n), t = fn(L.text); if (t !== L.text) ch.push({ from: L.from, to: L.to, insert: t }); }
    if (!ch.length) return view.focus();
    const set = st.changes(ch);
    put(set, EditorSelection.range(set.mapPos(r.anchor, 1), set.mapPos(r.head, 1)));
  }
  const indent = () => reline((l) => "\t" + l);
  const outdent = () => reline((l) => l.replace(/^(\t| {1,4})/, ""));
  const bullet = () => reline((l) => (/^\s*[-*+] /.test(l) ? l.replace(/^(\s*)[-*+] /, "$1") : l.replace(/^(\s*)/, "$1- ")));
  function wrap(m) {
    const st = view.state, r = st.selection.main, t = st.sliceDoc(r.from, r.to), n = m.length;
    if (t.length >= 2 * n && t.startsWith(m) && t.endsWith(m)) return put({ from: r.from, to: r.to, insert: t.slice(n, -n) }, EditorSelection.range(r.from, r.to - 2 * n));
    if (st.sliceDoc(r.from - n, r.from) === m && st.sliceDoc(r.to, r.to + n) === m) return put([{ from: r.from - n, to: r.from }, { from: r.to, to: r.to + n }], EditorSelection.range(r.from - n, r.to - n));
    put([{ from: r.from, insert: m }, { from: r.to, insert: m }], EditorSelection.range(r.from + n, r.to + n));
  }
  /** Return on a list line starts the next item at the same depth; Return on an empty item ends the list. */
  function enter(v) {
    const st = v.state, r = st.selection.main;
    if (!r.empty) return false;
    const L = st.doc.lineAt(r.head), before = st.sliceDoc(L.from, r.head);
    const m = /^(\s*)([-*+]|\d+[.)])(\s+(?:\[[ xX]\]\s+)?)/.exec(before) || /^(\s*>\s?)()()/.exec(before);
    if (!m || (!m[2] && !/^\s*>/.test(before))) return false;
    if (before.length === m[0].length && r.head === L.to) { v.dispatch({ changes: { from: L.from, to: r.head, insert: m[2] ? m[1] : "" }, userEvent: "input" }); return true; } // an empty item: the list ends
    const num = /^\d/.test(m[2]) ? `${parseInt(m[2], 10) + 1}${m[2].slice(-1)}` : m[2], ins = "\n" + m[1] + num + m[3].replace(/\[[xX]\]/, "[ ]");
    v.dispatch({ changes: { from: r.head, insert: ins }, selection: { anchor: r.head + ins.length }, scrollIntoView: true, userEvent: "input" });
    return true;
  }

  /** Keeps the text and its buttons above the on-screen keyboard. */
  function fit() {
    const v = window.visualViewport; if (!v || !open) return;
    el.style.height = v.height + "px"; el.style.top = v.offsetTop + "px";
  }

  /** o: { title, text, onChange(text), onSave(text) (the status button), onClose() (Done) } */
  function show(o) {
    const h = (t, a, ...k) => { const x = document.createElement(t); for (const n in a || {}) { if (n.startsWith("on")) x.addEventListener(n.slice(2), a[n]); else if (a[n] != null) x.setAttribute(n, a[n]); } x.append(...k.flat()); return x; };
    onChange = o.onChange;
    const host = h("div", { class: "ed-cm" });
    const btn = (label, fn, sym) => h("button", { type: "button", class: "tb", "aria-label": label, onpointerdown: (e) => e.preventDefault(), onclick: fn }, sym);
    const save = h("button", { type: "button", class: "ed-save is-ok", onclick: () => o.onSave(text()) }, o.saveLabel || "Saved");
    const body = h("div", { class: "ed-in" },
      h("div", { class: "ed-top" }, h("button", { type: "button", class: "ed-x", onclick: () => o.onClose(text()) }, "Done"), h("div", { class: "ed-t" }, o.title), save),
      host,
      h("div", { class: "ed-tools", role: "toolbar", "aria-label": "Formatting" }, btn("Undo", () => { undo(view); view.focus(); }, "↶"), btn("Outdent", outdent, "←"), btn("Indent", indent, "→"), btn("List", bullet, "•"), btn("Bold", () => wrap("**"), "B"), btn("Highlight", () => wrap("=="), "H")));
    el.replaceChildren(body); el.hidden = false; open = true; document.body.classList.add("editing");
    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: o.text,
        extensions: [
          history(), drawSelection(), EditorView.lineWrapping, md, preview, EditorState.tabSize.of(4),
          Prec.high(keymap.of([{ key: "Enter", run: enter }, { key: "Tab", run: () => (indent(), true) }, { key: "Shift-Tab", run: () => (outdent(), true) }])),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.contentAttributes.of({ id: "ed-text", spellcheck: "true", autocorrect: "on", autocapitalize: "sentences", "aria-label": "Note text" }),
          EditorView.updateListener.of((u) => { if (u.docChanged && onChange) onChange(text()); }),
        ],
      }),
    });
    fit(); if (window.visualViewport) { visualViewport.addEventListener("resize", fit); visualViewport.addEventListener("scroll", fit); }
    const len = view.state.doc.length; // after line breaks are made plain, so not o.text.length
    view.focus(); view.dispatch({ selection: { anchor: len }, effects: EditorView.scrollIntoView(len, { y: "end" }) }); // notes are mostly added at the end
    return { save, text, /** The button at the top right doubles as the save status: label, and "ok" | "warn" | "" for its look. */ status(label, cls) { save.textContent = label; save.className = "ed-save " + (cls ? "is-" + cls : ""); } };
  }
  const text = () => (view ? view.state.doc.toString() : "");
  function hide() {
    if (!open) return; open = false;
    if (view) { view.destroy(); view = null; }
    el.hidden = true; el.replaceChildren(); el.style.height = el.style.top = ""; document.body.classList.remove("editing");
    if (window.visualViewport) { visualViewport.removeEventListener("resize", fit); visualViewport.removeEventListener("scroll", fit); }
    onChange = null;
  }
  return { show, hide, isOpen: () => open, text, /** For the tests: the editor itself. */ view: () => view };
})();
