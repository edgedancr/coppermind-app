// Reviewing a draft from the phone: verify it, or reject it, the way Nicrosil does on the desktop.
// Only text in, text out here (the properties, the flags, the log entry); app.js asks GitHub and draws the screens.
// The wording of the log entries and the change to the properties are the same as Nicrosil's (verifyLogEntry, rejectLogEntry, addToLog).
"use strict";
const Review = (() => {
  const FLAG_LABELS = { caution: "Accuracy check", todo: "Gap", question: "Question", warning: "Warning" };
  const REL = [["A", "Completely reliable"], ["B", "Usually reliable"], ["C", "Fairly reliable"], ["D", "Not usually reliable"], ["E", "Unreliable"], ["F", "Cannot be judged"]];
  const CRED = [["1", "Confirmed by other sources"], ["2", "Probably true"], ["3", "Possibly true"], ["4", "Doubtful"], ["5", "Improbable"], ["6", "Cannot be judged"]];
  /** What can be reviewed here: Wiki/, Perspectives/ and Source Cards (not the rules, and not root files). */
  const reviewable = (path) => /^(Wiki\/|Perspectives\/|Sources\/Source Cards\/)/.test(path) && /\.md$/i.test(path);
  const eolOf = (s) => (s.includes("\r\n") ? "\r\n" : "\n");
  const lineList = (s) => s.match(/[^\n]*\n|[^\n]+$/g) || [];
  const topKey = (line) => { const m = /^([A-Za-z_][\w-]*):/.exec(line); return m ? m[1] : null; };

  /**
   * Changes properties in the raw property block, leaving every other line exactly as it is.
   * set: { key: "text after the colon" }; a value of null removes the key and any list under it.
   * A key that isn't there is added at the end of the block. Line endings are kept.
   */
  function setProps(head, set) {
    const lines = lineList(head);
    if (lines.length < 2) throw new Error("This page has no properties.");
    let close = -1;
    for (let i = 1; i < lines.length; i++) if (/^---[ \t]*\r?\n?$/.test(lines[i])) { close = i; break; }
    if (close < 0) throw new Error("The page's properties aren't closed.");
    const nl = (l) => (l.endsWith("\r\n") ? "\r\n" : l.endsWith("\n") ? "\n" : "");
    const eol = nl(lines[1]) || eolOf(head);
    const out = [lines[0]], done = new Set();
    let owned = false;
    for (let i = 1; i < close; i++) {
      const l = lines[i], k = topKey(l);
      if (k) {
        owned = Object.prototype.hasOwnProperty.call(set, k);
        if (owned && !done.has(k)) { done.add(k); if (set[k] !== null) out.push(`${k}: ${set[k]}${nl(l) || eol}`); }
        if (owned) continue;
      } else if (owned) continue; // a list or continuation under a key being replaced
      out.push(l);
    }
    for (const k of Object.keys(set)) if (!done.has(k) && set[k] !== null) out.push(`${k}: ${set[k]}${eol}`);
    return out.concat(lines.slice(close)).join("");
  }

  /** The page as it will be once verified: status, verified_on, the rating (source cards), and no changes_since_verified. */
  function verified(raw, date, rating) {
    const { head, body } = MD.parts(raw);
    if (!head) throw new Error("This page has no properties.");
    const set = { status: "verified", verified_on: date, changes_since_verified: null };
    if (rating) { set.reliability = rating.rel; set.credibility = `"${rating.cred}"`; }
    return setProps(head, set) + body;
  }

  /** Flag callouts on the page that are still open: { kind, label, title }. Same rule as Nicrosil's parseFlags. */
  function flags(raw) {
    const lines = MD.parts(raw).body.split(/\r?\n/), out = [];
    for (let i = 0; i < lines.length; i++) {
      const m = lines[i].match(/^>\s*\[!(caution|todo|question|warning)\][+-]?\s*(.*)$/i);
      if (!m) continue;
      const kind = m[1].toLowerCase(), label = FLAG_LABELS[kind];
      let title = m[2].trim();
      if (title.toLowerCase() === label.toLowerCase()) title = "";
      while (i + 1 < lines.length && /^>/.test(lines[i + 1])) i++;
      out.push({ kind, label, title });
    }
    return out;
  }
  const flagName = (f) => `${f.label}${f.title ? " (" + f.title + ")" : ""}`;

  /** The "**Proposed B-2**" line the agent writes on a source card, as { rel, cred }, or null. */
  function proposed(raw) { const m = /\*\*Proposed ([A-F])-([1-6])\*\*/.exec(raw || ""); return m ? { rel: m[1], cred: m[2] } : null; }
  /** A card's rating from its properties; anything else counts as blank. */
  function rated(fm) {
    const rel = String((fm && fm.reliability) || "").trim().toUpperCase(), cred = String((fm && fm.credibility) || "").trim();
    return { rel: /^[A-F]$/.test(rel) ? rel : "", cred: /^[1-6]$/.test(cred) ? cred : "" };
  }

  const oneLine = (s) => String(s).replace(/\s*\n\s*/g, " ").trim();
  function verifyEntry({ name, date, note, openFlags }) {
    const lines = [`### [${date}] verify | ${name}`, "", "- **Verify:**", `  - Approved: [[${name}]]`];
    if (note) lines.push(`  - Revised: [[${name}]] — ${oneLine(note)}`);
    if (openFlags.length) lines.push(`  - Flags still on the page when I approved it (${openFlags.length}): ${openFlags.map(flagName).join("; ")}`);
    return lines.join("\n");
  }
  function rejectEntry({ name, date, reason, dangling }) {
    const lines = [`### [${date}] verify | ${name} (rejected)`, "", "- **Verify:**", `  - Rejected: "${name}" — ${oneLine(reason)} (not saved)`];
    if (dangling.length) lines.push(`  - Pages that still link to it: ${dangling.map((n) => `[[${n}]]`).join(", ")}`);
    return lines.join("\n");
  }
  /** Puts an entry at the top of the log, under its header (the log is newest first). */
  function addToLog(text, entry) {
    const eol = eolOf(text), lines = text.split(/\r?\n/);
    const at = lines.findIndex((l) => /^#{2,4} \[\d{4}-\d{2}-\d{2}\] /.test(l)), added = entry.split(/\r?\n/);
    if (at === -1) return text.replace(/\s*$/, "") + eol + eol + added.join(eol) + eol;
    lines.splice(at, 0, ...added, "");
    return lines.join(eol);
  }
  /** The log file for a date "YYYY-MM-DD": _logs/_log 12-26.md for December 2026. */
  const logPath = (date) => { const [y, m] = date.split("-"); return `_logs/_log ${m}-${y.slice(2)}.md`; };
  const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

  return { REL, CRED, reviewable, setProps, verified, flags, flagName, proposed, rated, verifyEntry, rejectEntry, addToLog, logPath, today };
})();
if (typeof module !== "undefined") module.exports = Review;
