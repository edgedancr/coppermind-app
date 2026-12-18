// Talks to GitHub and keeps the vault's pages on the phone. Version 0.1 only ever reads.
"use strict";
const Store = (() => {
  let opening;
  const open = () => opening || (opening = new Promise((ok, no) => {
    const r = indexedDB.open("coppermind", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("pages", { keyPath: "path" }); r.result.createObjectStore("blobs"); r.result.createObjectStore("meta"); };
    r.onsuccess = () => ok(r.result); r.onerror = () => { opening = null; no(r.error); };
  }));
  const run = async (stores, mode, fn) => {
    const db = await open();
    return new Promise((ok, no) => {
      const tx = db.transaction(stores, mode); let out;
      const r = fn(tx); if (r) r.onsuccess = () => { out = r.result; };
      tx.oncomplete = () => ok(out); tx.onerror = tx.onabort = () => no(tx.error);
    });
  };
  return {
    all: () => run(["pages"], "readonly", (t) => t.objectStore("pages").getAll()),
    put: (pages) => run(["pages"], "readwrite", (t) => { pages.forEach((p) => t.objectStore("pages").put(p)); }),
    finish: (gone, meta) => run(["pages", "meta"], "readwrite", (t) => { gone.forEach((p) => t.objectStore("pages").delete(p)); for (const k in meta) t.objectStore("meta").put(meta[k], k); }),
    meta: (k) => run(["meta"], "readonly", (t) => t.objectStore("meta").get(k)),
    setMeta: (k, v) => run(["meta"], "readwrite", (t) => { t.objectStore("meta").put(v, k); }),
    blob: (sha) => run(["blobs"], "readonly", (t) => t.objectStore("blobs").get(sha)),
    putBlob: (sha, b) => run(["blobs"], "readwrite", (t) => { t.objectStore("blobs").put(b, sha); }),
    wipe: () => run(["pages", "blobs", "meta"], "readwrite", (t) => { ["pages", "blobs", "meta"].forEach((s) => t.objectStore(s).clear()); }),
  };
})();

const GitHub = (() => {
  // In Nicrosil's mobile preview the page carries <meta name="cm-preview">, and "GitHub" is a stand-in on this computer that reads the vault.
  const API = document.querySelector('meta[name="cm-preview"]') ? location.origin + "/gh" : "https://api.github.com";
  // What is kept on the phone. Everything else in the vault is fetched when a link to it is opened.
  const KEEP = [/^Wiki\//, /^Perspectives\//, /^Sources\/Source Cards\//, /^The Tinmind\//, /^SCHEMAS\//, /^_dashboard\.md$/, /^_topics\.md$/];
  const HIDE = [/^Ingestion\/Raw\//, /^Ingestion\/\.selected\//, /(^|\/)\.[^/]+/]; // never listed, linked or fetched
  let cfg = null; // { repo: "owner/name", key }

  class Trouble extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }

  async function call(path, opts = {}) {
    let r;
    try {
      r = await fetch(API + path, { method: opts.method || (opts.body ? "POST" : "GET"), cache: "no-store", body: opts.body && JSON.stringify(opts.body),
        headers: { ...(opts.body ? { "Content-Type": "application/json" } : {}), Authorization: "Bearer " + cfg.key, Accept: opts.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" } });
    } catch (e) { throw new Trouble("offline", "Can't reach GitHub. Pages already on this phone still work."); }
    if (r.ok) return opts.raw ? r.arrayBuffer() : r.json();
    if (r.status === 401) throw new Trouble("key", "GitHub didn't accept the key. It may have expired, or been copied incompletely.");
    if (opts.write && (r.status === 403 || r.status === 404)) throw new Trouble("readonly", "This key can only read. Make a new key with Contents set to Read and write, then enter it under More.");
    if (opts.write && (r.status === 409 || r.status === 422)) throw new Trouble("conflict", "This note changed on GitHub after you opened it.");
    if (r.status === 403 || r.status === 429) {
      if (r.headers.get("x-ratelimit-remaining") === "0" || r.status === 429) throw new Trouble("limit", "GitHub's hourly limit was reached. Try again later.");
      throw new Trouble("key", "This key isn't allowed to read that repository's contents.");
    }
    if (r.status === 404) throw new Trouble("repo", "GitHub can't find that repository with this key. Check the name, and that the key covers this repository.");
    if (r.status === 409) throw new Trouble("repo", "That repository is empty.");
    throw new Trouble("other", `GitHub answered with an error (${r.status}).`);
  }
  const repoPath = () => "/repos/" + cfg.repo.split("/").map(encodeURIComponent).join("/");
  const bytes = (sha) => call(`${repoPath()}/git/blobs/${sha}`, { raw: true });

  async function pool(items, n, fn) {
    const q = items.slice();
    await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); }));
  }

  /** Gets many pages in one request. Anything it can't return whole is fetched singly by the caller. */
  async function many(files) {
    const [owner, name] = cfg.repo.split("/");
    const q = `query($o:String!,$n:String!){repository(owner:$o,name:$n){${files.map((f, i) => `f${i}:object(oid:"${f.sha}"){...on Blob{text isTruncated}}`).join(" ")}}}`;
    const r = await call("/graphql", { body: { query: q, variables: { o: owner, n: name } } });
    const repo = r.data && r.data.repository;
    const got = [], left = [];
    files.forEach((f, i) => { const b = repo && repo[`f${i}`]; if (b && typeof b.text === "string" && !b.isTruncated) got.push({ path: f.path, sha: f.sha, text: b.text }); else left.push(f); });
    return { got, left };
  }

  /** Brings the phone's copy up to date. `have` maps path -> sha. Returns null when nothing changed. */
  async function sync(have, onProgress) {
    let branch = await Store.meta("branch");
    if (!branch) { branch = (await call(repoPath())).default_branch; await Store.setMeta("branch", branch); }
    const head = await call(`${repoPath()}/commits/${encodeURIComponent(branch)}`);
    const pushed = { sha: head.sha, when: head.commit.committer.date };
    const before = await Store.meta("head");
    if (before && before.sha === head.sha) { await Store.setMeta("checked", Date.now()); return null; }
    const t = await call(`${repoPath()}/git/trees/${head.commit.tree.sha}?recursive=1`);
    if (t.truncated) throw new Trouble("other", "The repository is too large for GitHub to list in one go.");
    const tree = t.tree.filter((f) => f.type === "blob" && !HIDE.some((h) => h.test(f.path))).map((f) => ({ path: f.path, sha: f.sha, size: f.size }));
    const keep = tree.filter((f) => /\.md$/i.test(f.path) && KEEP.some((k) => k.test(f.path)));
    const need = keep.filter((f) => have.get(f.path) !== f.sha);
    let done = 0;
    const save = async (pages) => { await Store.put(pages); done += pages.length; onProgress && onProgress(done, need.length); };
    onProgress && onProgress(0, need.length);
    const groups = [];
    for (let i = 0; i < need.length; i += 60) groups.push(need.slice(i, i + 60));
    const single = [];
    await pool(groups, 3, async (g) => {
      let r;
      try { r = await many(g); } catch (e) { if (e.kind !== "other" && e.kind !== "key") throw e; r = { got: [], left: g }; }
      if (r.got.length) await save(r.got);
      single.push(...r.left);
    });
    await pool(single, 6, async (f) => save([{ path: f.path, sha: f.sha, text: new TextDecoder().decode(await bytes(f.sha)) }]));
    const now = new Set(keep.map((f) => f.path));
    await Store.finish([...have.keys()].filter((p) => !now.has(p)), { tree, head: pushed, checked: Date.now() });
    return { changed: need.length };
  }

  const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", pdf: "application/pdf",
    md: "text/plain", txt: "text/plain", html: "text/html", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    doc: "application/msword", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", ppt: "application/vnd.ms-powerpoint" };
  const mime = (p) => MIME[p.split(".").pop().toLowerCase()] || "application/octet-stream";
  /** Any other file, from the phone if it was opened before. */
  async function file(f) {
    let b = await Store.blob(f.sha).catch(() => null);
    if (!b) { b = await bytes(f.sha); await Store.putBlob(f.sha, b).catch(() => {}); }
    return new Blob([b], { type: mime(f.path) });
  }
  const enc = new TextEncoder(), dec = new TextDecoder("utf-8", { ignoreBOM: true }); // a byte-order mark is kept, so a file written back is the same file
  const b64 = (text) => { const u = enc.encode(text); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const unb64 = (b) => { const s = atob(b.replace(/\s/g, "")), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return dec.decode(u); };
  const route = (path) => `${repoPath()}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  /** Saves one note as a commit. `sha` is the version being replaced; leave it out to create a new note. */
  async function put(path, text, sha, message) {
    const branch = await Store.meta("branch");
    const r = await call(route(path), { method: "PUT", write: true, body: { message, content: b64(text), ...(sha ? { sha } : {}), ...(branch ? { branch } : {}) } });
    return r.content.sha;
  }
  /** The note as it is on GitHub right now. */
  async function current(path) {
    const branch = await Store.meta("branch");
    try { const r = await call(route(path) + (branch ? "?ref=" + encodeURIComponent(branch) : "")); return { sha: r.sha, text: unb64(r.content || "") }; }
    catch (e) { if (e.kind === "repo") return null; throw e; }
  }
  /** The git id GitHub gives a text file, worked out here so the phone's copy matches it without asking. */
  async function blobSha(text) {
    const u = enc.encode(text), head = enc.encode("blob " + u.length + "\0"), all = new Uint8Array(head.length + u.length);
    all.set(head); all.set(u, head.length);
    return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  /**
   * Changes several files in ONE commit (a page and the log, or a log and a deleted page).
   * build(read) is called with read(path) -> { sha, text } | null (the file as it is on GitHub right now) and returns
   * { set: { path: newText }, del: [paths] }; it may throw to stop. If GitHub's branch moved in the meantime the whole thing
   * is read and built again (up to 3 times), so a file changed by another device is never overwritten.
   * Returns { sha, shas: { path: new git id } }.
   */
  async function commit(message, build) {
    const branch = (await Store.meta("branch")) || (await call(repoPath())).default_branch;
    const refPath = `${repoPath()}/git/refs/heads/${branch.split("/").map(encodeURIComponent).join("/")}`;
    for (let attempt = 0; ; attempt++) {
      const head = (await call(refPath.replace("/git/refs/", "/git/ref/"))).object.sha;
      const base = (await call(`${repoPath()}/git/commits/${head}`)).tree.sha;
      const read = async (path) => {
        try { const r = await call(route(path) + "?ref=" + head); if (!r.content && r.size) throw new Trouble("other", "That file is too large to change from the phone."); return { sha: r.sha, text: unb64(r.content || "") }; }
        catch (e) { if (e.kind === "repo") return null; throw e; }
      };
      const { set = {}, del = [] } = await build(read);
      const entries = [...Object.entries(set).map(([path, content]) => ({ path, mode: "100644", type: "blob", content })), ...del.map((path) => ({ path, mode: "100644", type: "blob", sha: null }))];
      const step = async (fn) => { try { return await fn(); } catch (e) { if (e.kind === "conflict") throw new Trouble("other", "GitHub refused the change, so nothing was saved."); throw e; } };
      const tree = await step(() => call(`${repoPath()}/git/trees`, { write: true, body: { base_tree: base, tree: entries } }));
      const made = await step(() => call(`${repoPath()}/git/commits`, { write: true, body: { message, tree: tree.sha, parents: [head] } }));
      try { await call(refPath, { method: "PATCH", write: true, body: { sha: made.sha, force: false } }); }
      catch (e) { if (e.kind === "conflict") { if (attempt < 2) continue; throw new Trouble("other", "GitHub kept changing while saving, so nothing was saved. Try again."); } throw e; }
      const shas = {}; for (const [p, t] of Object.entries(set)) shas[p] = await blobSha(t);
      return { sha: made.sha, shas };
    }
  }
  return { use: (c) => { cfg = c; }, sync, file, put, current, commit, blobSha };
})();
