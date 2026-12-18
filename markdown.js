// Turns one vault page (Obsidian Markdown) into safe HTML. No network, no storage.
"use strict";
const MD = (() => {
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const unquote = (s) => {
    s = s.trim();
    if (s.length > 1 && s[0] === '"' && s.endsWith('"')) { try { return JSON.parse(s); } catch (e) { return s.slice(1, -1); } }
    if (s.length > 1 && s[0] === "'" && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
    return s;
  };

  /** Splits a page into its properties and its body. Handles the plain YAML Obsidian writes. */
  function split(text) {
    text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const m = /^---\n([\s\S]*?)\n?---[ \t]*(?:\n|$)/.exec(text);
    if (!m) return { fm: {}, body: text };
    const fm = {};
    let key = null;
    for (const line of m[1].split("\n")) {
      const item = /^\s*-\s+(.*)$/.exec(line);
      const kv = /^([A-Za-z_][\w -]*):(?:\s+(.*))?$/.exec(line);
      if (item && key) { if (!Array.isArray(fm[key])) fm[key] = []; fm[key].push(unquote(item[1])); }
      else if (kv) {
        key = kv[1];
        const v = (kv[2] || "").trim();
        if (/^\[(?!\[).*\]$/.test(v) || /^\[\s*"/.test(v)) {
          fm[key] = (v.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|'[^']*'|[^,]+/g) || []).map(unquote).filter(Boolean);
        } else fm[key] = unquote(v);
      } else if (key && /^\s+\S/.test(line)) { // a long value wrapped onto the next line
        const add = " " + line.trim();
        if (Array.isArray(fm[key]) && fm[key].length) fm[key][fm[key].length - 1] += add;
        else if (typeof fm[key] === "string") fm[key] = (fm[key] + add).trim();
      }
    }
    return { fm, body: text.slice(m[0].length) };
  }

  /** The raw property block (kept untouched when a note is edited) and the raw body after it. */
  function parts(raw) {
    const m = /^(\uFEFF?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$))/.exec(raw);
    return m ? { head: m[1], body: raw.slice(m[1].length) } : { head: "", body: raw };
  }

  /** "Page#Heading|shown" -> its parts. */
  function link(raw) {
    const bar = raw.indexOf("|");
    const target = (bar < 0 ? raw : raw.slice(0, bar)).replace(/\\$/, "").trim();
    const shown = bar < 0 ? "" : raw.slice(bar + 1).trim();
    const hash = target.indexOf("#");
    const page = (hash < 0 ? target : target.slice(0, hash)).trim();
    const head = hash < 0 ? "" : target.slice(hash + 1).split("#").pop().trim();
    return { page, head, shown, label: shown || (page && head ? `${page} › ${head}` : page || head) };
  }
  const links = (text) => [...text.matchAll(/\[\[([^\]\n]+)\]\]/g)].map((m) => link(m[1]));

  const key = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); // compares headings loosely
  const plain = (s) => s.replace(/!?\[\[([^\]\n]+)\]\]/g, (_, r) => link(r).label).replace(/\[\^[^\]]+\]/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "").replace(/(\*\*|__|==|~~|`)/g, "").replace(/(^|[\s(])[*_](?=\S)|(\S)[*_](?=[\s.,;:!?)]|$)/g, "$1$2").replace(/\s+/g, " ").trim();

  /** Runs fn on the parts of a page that are not code. */
  function outsideCode(text, fn) {
    return text.split(/(^[ \t]*(?:```|~~~)[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$)/m).map((p, i) => (i % 2 ? p : fn(p))).join("");
  }

  let notes = null; // the footnotes of the page being rendered
  const callout = {
    name: "callout", level: "block",
    start: (src) => { const i = src.search(/^ {0,3}>[ \t]?\[!/m); return i < 0 ? undefined : i; },
    tokenizer(src) {
      const m = /^ {0,3}>[ \t]?\[!([\w-]+)\]([+-]?)[ \t]*([^\n]*)(?:\n|$)((?: {0,3}>[^\n]*(?:\n|$))*)/.exec(src);
      if (!m) return undefined;
      const body = m[4].replace(/^ {0,3}>[ \t]?/gm, "");
      const t = { type: "callout", raw: m[0], kind: m[1].toLowerCase(), fold: m[2], titleTokens: [], tokens: [] };
      this.lexer.inline(m[3] || m[1][0].toUpperCase() + m[1].slice(1).replace(/-/g, " "), t.titleTokens);
      this.lexer.blockTokens(body, t.tokens);
      return t;
    },
    childTokens: ["titleTokens", "tokens"],
    renderer(t) {
      const title = this.parser.parseInline(t.titleTokens), body = this.parser.parse(t.tokens);
      if (t.fold) return `<details class="co co-${esc(t.kind)}"${t.fold === "+" ? " open" : ""}><summary class="co-t">${title}</summary>${body}</details>`;
      return `<div class="co co-${esc(t.kind)}"><div class="co-t">${title}</div>${body}</div>`;
    },
  };
  const wiki = {
    name: "wiki", level: "inline",
    start: (src) => { const i = src.search(/!?\[\[/); return i < 0 ? undefined : i; },
    tokenizer(src) {
      const m = /^(!?)\[\[([^\]\n]+)\]\]/.exec(src);
      return m ? { type: "wiki", raw: m[0], embed: !!m[1], inner: m[2] } : undefined;
    },
    renderer(t) {
      const l = link(t.inner);
      return t.embed ? `<span class="embed" data-page="${esc(l.page)}" data-size="${esc(/^\d+/.exec(l.shown)?.[0] || "")}"></span>`
        : `<a class="wl" data-page="${esc(l.page)}" data-head="${esc(l.head)}">${esc(l.label)}</a>`;
    },
  };
  const mark = {
    name: "mark", level: "inline",
    start: (src) => { const i = src.indexOf("=="); return i < 0 ? undefined : i; },
    tokenizer(src) {
      const m = /^==(?=\S)([\s\S]*?\S)==/.exec(src);
      return m ? { type: "mark", raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined;
    },
    renderer(t) { return `<mark>${this.parser.parseInline(t.tokens)}</mark>`; },
  };
  const fnref = {
    name: "fnref", level: "inline",
    start: (src) => { const i = src.indexOf("[^"); return i < 0 ? undefined : i; },
    tokenizer(src) { const m = /^\[\^([^\]\s]+)\]/.exec(src); return m ? { type: "fnref", raw: m[0], id: m[1] } : undefined; },
    renderer(t) {
      if (!notes || !notes.defs.has(t.id)) return esc(t.raw);
      let n = notes.order.indexOf(t.id);
      if (n < 0) n = notes.order.push(t.id) - 1;
      return `<sup><button class="fn" data-fn="${n + 1}" aria-label="Footnote ${n + 1}">${n + 1}</button></sup>`;
    },
  };
  const md = new marked.Marked({ gfm: true, breaks: true, extensions: undefined });
  md.use({ extensions: [callout, wiki, mark, fnref] });
  md.use({ renderer: {
    code({ text, lang }) {
      if (/^(coppermind|tinmind)-/.test(lang || "")) return `<p class="only-desk">This block is drawn by Nicrosil on the desktop.</p>`;
      return `<pre><code>${esc(text)}</code></pre>`;
    },
  } });

  const clean = (html) => DOMPurify.sanitize(html, {
    FORBID_TAGS: ["style", "form", "iframe", "object", "embed", "video", "audio", "svg", "math"], FORBID_ATTR: ["style", "id", "name"],
    ADD_ATTR: ["target"], ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i, RETURN_DOM_FRAGMENT: true,
  });

  /** Body -> { frag, notes: [html fragments] }. Footnotes are pulled out so the app can show them in a sheet. */
  function render(body) {
    const defs = new Map();
    let text = outsideCode(body, (p) => p.replace(/%%[\s\S]*?%%/g, "")
      .replace(/^\[\^([^\]\s]+)\]:[ \t]*(.*(?:\n(?:[ \t]{2,}|\t)\S.*)*)\n?/gm, (_, id, t) => { defs.set(id, t.replace(/\n\s+/g, " ")); return ""; }));
    if (defs.size) text = text.replace(/\n#{1,6}[ \t]+Footnotes[ \t]*\s*$/i, "\n");
    notes = { defs, order: [] };
    const frag = clean(md.parse(text));
    const list = [];
    for (let i = 0; i < notes.order.length; i++) list.push(clean(md.parseInline(defs.get(notes.order[i])))); // a note may cite another note
    notes = null;
    return { frag, notes: list };
  }
  const inline = (s) => { notes = null; return clean(md.parseInline(s)); };
  return { split, parts, link, links, key, plain, render, inline, esc };
})();
