// Click-to-edit panel, added to pages only by edit.mjs (never part of the published site).
// It finds which spreadsheet cell a piece of text came from by matching the text
// against every cell for this page's language.
(async () => {
  const lang = document.documentElement.lang === "ja" ? "ja" : "en";
  const LANG_NAME = { en: "English", ja: "Japanese" };
  const data = await fetch("/__content").then((r) => r.json());

  // ---------- index: visible text -> cells ----------
  const strip = (s) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  const norm = (s) => s.replace(/\s+/g, " ").trim();
  const index = new Map();
  const add = (text, ref) => {
    const k = norm(text);
    if (!k) return;
    if (!index.has(k)) index.set(k, []);
    const list = index.get(k);
    if (!list.some((r) => r.tab === ref.tab && r.index === ref.index && r.column === ref.column)) list.push(ref);
  };
  for (const [tab, { header, rows }] of Object.entries(data)) {
    const cols = header.filter((c) => (tab === "strings" ? c === "en" || c === "ja" : /_(en|ja)$/.test(c)));
    rows.forEach((row, i) => {
      for (const col of cols) {
        const colLang = /(^|_)ja$/.test(col) ? "ja" : "en";
        if (colLang !== lang) continue;
        const enCol = tab === "strings" ? "en" : col.replace(/_ja$/, "_en");
        // An empty Japanese cell shows the English text, so index that too.
        const shown = row[col] || (lang === "ja" ? row[enCol] : "");
        if (!shown || /^(assets\/|https?:)/.test(shown)) continue;
        const label = tab === "strings" ? row.key : `${tab} row ${i + 1}, ${col.replace(/_(en|ja)$/, "")}`;
        const ref = { tab, index: i, column: col, raw: row[col] || "", label, other: row[colLang === "ja" ? enCol : col.replace(/_en$/, "_ja").replace(/^en$/, "ja")] || "" };
        const text = strip(shown);
        add(text, ref);
        text.split(/\n\s*\n/).forEach((p) => add(p, ref));
      }
    });
  }

  const findTarget = (el) => {
    for (; el && el !== document.body; el = el.parentElement) {
      if (el.closest(".ed-ui")) return null;
      const refs = index.get(norm(el.textContent || ""));
      if (refs) return { el, refs };
    }
    return null;
  };

  // ---------- UI ----------
  const style = document.createElement("style");
  style.textContent = `
    .ed-ui { font: 14px/1.4 system-ui, sans-serif; color: #16181d; }
    .ed-bar { position: fixed; left: 16px; bottom: 16px; z-index: 1000; display: flex; gap: 10px; align-items: center;
      background: #16181d; color: #fff; padding: 8px 10px 8px 14px; }
    .ed-bar button { font: inherit; padding: 6px 12px; border: 0; background: #b0281f; color: #fff; cursor: pointer; }
    .ed-bar button[aria-pressed="false"] { background: #fff; color: #16181d; }
    body.ed-on .ed-hover { outline: 2px dashed #b0281f; outline-offset: 2px; cursor: text; }
    .ed-panel { position: fixed; right: 16px; bottom: 16px; z-index: 1001; width: min(440px, calc(100vw - 32px));
      background: #fdfcfa; border: 1px solid #16181d; padding: 18px; box-shadow: 0 8px 24px rgba(0,0,0,.18); }
    .ed-panel h2 { font: 600 15px/1.3 system-ui, sans-serif; margin: 0 0 8px; letter-spacing: 0; }
    .ed-panel label { display: block; font-size: 12px; color: #5d6169; margin: 10px 0 4px; }
    .ed-panel select, .ed-panel textarea { width: 100%; font: 15px/1.5 system-ui, sans-serif; padding: 8px; border: 1px solid #8a8d93; background: #fff; }
    .ed-panel textarea { min-height: 140px; resize: vertical; }
    .ed-panel .ed-other { font-size: 13px; color: #5d6169; background: #f0eee8; padding: 8px; margin: 0; white-space: pre-wrap; max-height: 120px; overflow: auto; }
    .ed-panel .ed-hint { font-size: 12px; color: #5d6169; margin: 6px 0 0; }
    .ed-panel .ed-row { display: flex; gap: 8px; justify-content: flex-end; margin-top: 14px; }
    .ed-panel button { font: inherit; padding: 8px 14px; border: 1px solid #16181d; background: #fff; cursor: pointer; }
    .ed-panel button.ed-save { background: #b0281f; border-color: #b0281f; color: #fff; }
    .ed-panel .ed-msg { margin: 10px 0 0; font-size: 13px; }
    .ed-panel .ed-msg.ed-error { color: #b0281f; white-space: pre-wrap; }
  `;
  document.head.append(style);

  const bar = document.createElement("div");
  bar.className = "ed-ui ed-bar";
  bar.innerHTML = `<span>Edit mode</span><button type="button" aria-pressed="false">Edit text: off</button>`;
  document.body.append(bar);
  const toggle = bar.querySelector("button");
  let on = sessionStorage.getItem("ed-on") === "1";
  const setOn = (v) => {
    on = v;
    sessionStorage.setItem("ed-on", v ? "1" : "0");
    document.body.classList.toggle("ed-on", v);
    toggle.setAttribute("aria-pressed", String(v));
    toggle.textContent = v ? "Edit text: on" : "Edit text: off";
    if (!v) clearHover();
  };
  toggle.addEventListener("click", () => setOn(!on));

  let hovered = null;
  const clearHover = () => { hovered?.classList.remove("ed-hover"); hovered = null; };
  document.addEventListener("mouseover", (e) => {
    if (!on) return;
    const hit = findTarget(e.target);
    if (hit?.el === hovered) return;
    clearHover();
    if (hit) { hovered = hit.el; hovered.classList.add("ed-hover"); }
  });

  let panel = null;
  const close = () => { panel?.remove(); panel = null; };

  function open({ refs }) {
    close();
    panel = document.createElement("div");
    panel.className = "ed-ui ed-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "Edit text");
    const choose = refs.length > 1
      ? `<label for="ed-which">This text appears in ${refs.length} places. Which one?</label>
         <select id="ed-which">${refs.map((r, i) => `<option value="${i}">${r.label}</option>`).join("")}</select>`
      : "";
    panel.innerHTML = `
      <h2>Edit ${LANG_NAME[lang]} text</h2>
      ${choose}
      <label for="ed-text"></label>
      <textarea id="ed-text"></textarea>
      <p class="ed-hint">**bold**, [link text](https://...), a blank line starts a new paragraph.</p>
      <label>${lang === "en" ? "Japanese" : "English"} text now (will be flagged for updating)</label>
      <p class="ed-other"></p>
      <div class="ed-row"><button type="button" class="ed-cancel">Cancel</button><button type="button" class="ed-save">Save</button></div>
      <p class="ed-msg" role="status"></p>`;
    document.body.append(panel);
    const textarea = panel.querySelector("#ed-text");
    const label = panel.querySelector('label[for="ed-text"]');
    const other = panel.querySelector(".ed-other");
    const msg = panel.querySelector(".ed-msg");
    const which = panel.querySelector("#ed-which");
    let ref = refs[0];
    const fill = () => {
      label.textContent = `${ref.label} (${LANG_NAME[lang]})`;
      textarea.value = ref.raw;
      other.textContent = ref.other || "(empty)";
    };
    fill();
    which?.addEventListener("change", () => { ref = refs[+which.value]; fill(); });
    textarea.focus();
    panel.querySelector(".ed-cancel").addEventListener("click", close);
    panel.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
    panel.querySelector(".ed-save").addEventListener("click", async () => {
      msg.className = "ed-msg";
      msg.textContent = "Saving and rebuilding…";
      try {
        const res = await fetch("/__save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tab: ref.tab, index: ref.index, column: ref.column, value: textarea.value }),
        });
        const out = await res.json();
        if (!res.ok) throw new Error(out.error || "Save failed");
        sessionStorage.setItem("ed-scroll", String(window.scrollY));
        location.reload();
      } catch (err) {
        msg.className = "ed-msg ed-error";
        msg.textContent = err.message;
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (!on || e.target.closest(".ed-ui")) return;
    const hit = findTarget(e.target);
    if (!hit) return;
    e.preventDefault();
    e.stopPropagation();
    open(hit);
  }, true);

  const y = sessionStorage.getItem("ed-scroll");
  if (y) { sessionStorage.removeItem("ed-scroll"); window.scrollTo(0, +y); }
  setOn(on);
})();
