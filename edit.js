// The note editor: a plain text box with a few buttons for the things a phone keyboard lacks.
// Nothing here talks to GitHub; app.js decides what happens to the text.
"use strict";
const Editor = (() => {
  const el = document.getElementById("editor");
  let ta, onChange, open = false;

  /** Replaces a range through the browser's own editing path, so the phone's undo still works. */
  function put(a, b, text, selA, selB) {
    ta.focus({ preventScroll: true }); ta.setSelectionRange(a, b);
    if (!document.execCommand || !document.execCommand("insertText", false, text)) ta.setRangeText(text, a, b, "end");
    ta.setSelectionRange(selA, selB == null ? selA : selB);
    changed();
  }
  const changed = () => onChange && onChange(ta.value);
  /** The lines touched by the selection: [start of first line, end of last line]. */
  function lines() {
    const v = ta.value, a = v.lastIndexOf("\n", ta.selectionStart - 1) + 1;
    let b = v.indexOf("\n", ta.selectionEnd > ta.selectionStart && v[ta.selectionEnd - 1] === "\n" ? ta.selectionEnd - 1 : ta.selectionEnd);
    return [a, b < 0 ? v.length : b];
  }
  function reline(fn) {
    const [a, b] = lines(), s0 = ta.selectionStart, e0 = ta.selectionEnd, old = ta.value.slice(a, b), out = old.split("\n").map(fn).join("\n");
    const d1 = fn(ta.value.slice(a, s0).split("\n")[0] + "").length - ta.value.slice(a, s0).split("\n")[0].length;
    put(a, b, out, Math.max(a, s0 + d1), Math.max(a, e0 + (out.length - old.length)));
  }
  const indent = () => reline((l) => "\t" + l);
  const outdent = () => reline((l) => l.replace(/^(\t| {1,4})/, ""));
  const bullet = () => reline((l) => (/^\s*[-*+] /.test(l) ? l.replace(/^(\s*)[-*+] /, "$1") : l.replace(/^(\s*)/, "$1- ")));
  const wrap = (m) => {
    const a = ta.selectionStart, b = ta.selectionEnd, t = ta.value.slice(a, b);
    if (t.startsWith(m) && t.endsWith(m) && t.length >= 2 * m.length) put(a, b, t.slice(m.length, -m.length), a, b - 2 * m.length);
    else put(a, b, m + t + m, a + m.length, b + m.length);
  };
  /** Enter on a list line starts the next item at the same depth; Enter on an empty item ends the list. */
  function enter(e) {
    if (e.key !== "Enter" || e.shiftKey || e.isComposing || ta.selectionStart !== ta.selectionEnd) return;
    const v = ta.value, p = ta.selectionStart, a = v.lastIndexOf("\n", p - 1) + 1, line = v.slice(a, p);
    const m = /^(\s*)([-*+]|\d+[.)])(\s+(?:\[[ xX]\]\s+)?)/.exec(line);
    if (!m) return;
    e.preventDefault();
    if (line.length === m[0].length) return put(a, p, m[1], a + m[1].length); // empty item: drop the marker
    const n = /^\d/.test(m[2]) ? `${parseInt(m[2], 10) + 1}${m[2].slice(-1)}` : m[2];
    put(p, p, "\n" + m[1] + n + m[3].replace(/\[[xX]\]/, "[ ]"), p + 1 + m[1].length + n.length + m[3].replace(/\[[xX]\]/, "[ ]").length);
  }
  /** Keeps the box and its buttons above the on-screen keyboard. */
  function fit() {
    const v = window.visualViewport; if (!v || !open) return;
    el.style.height = v.height + "px"; el.style.top = v.offsetTop + "px";
  }

  /** o: { title, text, onChange(text), onSave(text) (the status button), onClose() (Done) } */
  function show(o) {
    const h = (t, a, ...k) => { const x = document.createElement(t); for (const n in a || {}) { if (n.startsWith("on")) x.addEventListener(n.slice(2), a[n]); else if (a[n] != null) x.setAttribute(n, a[n]); } x.append(...k.flat()); return x; };
    ta = h("textarea", { id: "ed-text", spellcheck: "true", autocapitalize: "sentences", autocorrect: "on", "aria-label": "Note text" });
    ta.value = o.text; onChange = o.onChange;
    ta.addEventListener("input", changed); ta.addEventListener("keydown", enter);
    const btn = (label, fn, cls) => h("button", { type: "button", class: cls || "tb", "aria-label": label, onpointerdown: (e) => e.preventDefault(), onclick: fn }, label === "Indent" ? "→" : label === "Outdent" ? "←" : label === "List" ? "•" : label === "Bold" ? "B" : label === "Highlight" ? "==" : label);
    const save = h("button", { type: "button", class: "ed-save is-ok", onclick: () => o.onSave(ta.value) }, o.saveLabel || "Saved");
    const body = h("div", { class: "ed-in" },
      h("div", { class: "ed-top" }, h("button", { type: "button", class: "ed-x", onclick: () => o.onClose(ta.value) }, "Done"), h("div", { class: "ed-t" }, o.title), save),
      ta,
      h("div", { class: "ed-tools", role: "toolbar", "aria-label": "Formatting" }, btn("Outdent", outdent), btn("Indent", indent), btn("List", bullet), btn("Bold", () => wrap("**")), btn("Highlight", () => wrap("=="))));
    el.replaceChildren(body); el.hidden = false; open = true; document.body.classList.add("editing");
    fit(); if (window.visualViewport) { visualViewport.addEventListener("resize", fit); visualViewport.addEventListener("scroll", fit); }
    ta.focus({ preventScroll: true }); const end = ta.value.length; ta.setSelectionRange(end, end); ta.scrollTop = ta.scrollHeight; // notes are mostly added at the end
    return { save, text: () => ta.value, /** The button at the top right doubles as the save status: label, and "ok" | "warn" | "" for its look. */ status(label, cls) { save.textContent = label; save.className = "ed-save " + (cls ? "is-" + cls : ""); } };
  }
  function hide() {
    if (!open) return; open = false; el.hidden = true; el.replaceChildren(); el.style.height = el.style.top = ""; document.body.classList.remove("editing");
    if (window.visualViewport) { visualViewport.removeEventListener("resize", fit); visualViewport.removeEventListener("scroll", fit); }
    ta = null; onChange = null;
  }
  return { show, hide, isOpen: () => open };
})();
