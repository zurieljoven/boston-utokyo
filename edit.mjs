// Local edit mode: serves the built site with a click-to-edit panel.
//
//   node edit.mjs        then open http://localhost:4322/en/ (or /ja/)
//
// Click "Edit text" in the bar at the bottom, then click any text on the page.
// Saving writes the change into content/*.csv, marks that row "edited-en" or "edited-ja"
// (so the other language can be updated), and rebuilds the site.
// Only for working on your own computer: it listens on 127.0.0.1 and has no login.
// Once the site reads from the Google Sheet, edit the Sheet instead.

import http from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join, normalize, extname } from "node:path";

const PORT = 4322;
const TABS = ["strings", "schedule", "people", "gallery", "logos", "partners"];
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
};

// ---------- CSV (same rules as build.mjs: empty rows are skipped) ----------

function parseCSV(text) {
  text = text.replace(/^﻿/, "");
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n") { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  const keys = header.map((h) => h.trim());
  return {
    header: keys,
    rows: body.filter((r) => r.some((v) => v.trim()))
      .map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()]))),
  };
}

const cell = (v) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const toCSV = ({ header, rows }) => [header, ...rows.map((r) => header.map((k) => r[k] ?? ""))]
  .map((r) => r.map(cell).join(",")).join("\n") + "\n";

const tabFile = (tab) => join("content", `${tab}.csv`);
const loadTab = async (tab) => parseCSV(await readFile(tabFile(tab), "utf8"));

// ---------- rebuild ----------

function rebuild() {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, ["build.mjs"], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("close", (code) => resolve({ ok: code === 0, log: out }));
  });
}

// ---------- requests ----------

async function readBody(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 200_000) throw new Error("Too large");
  }
  return JSON.parse(body);
}

const send = (res, status, type, body) => {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(body);
};

async function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === "/__content" && req.method === "GET") {
    const data = {};
    for (const tab of TABS) data[tab] = await loadTab(tab);
    return send(res, 200, "application/json", JSON.stringify(data));
  }

  if (url.pathname === "/__save" && req.method === "POST") {
    const { tab, index, column, value } = await readBody(req);
    if (!TABS.includes(tab)) return send(res, 400, "application/json", JSON.stringify({ error: "Unknown tab" }));
    const table = await loadTab(tab);
    const row = table.rows[index];
    if (!row || !table.header.includes(column) || typeof value !== "string") {
      return send(res, 400, "application/json", JSON.stringify({ error: "That text was not found. Reload and try again." }));
    }
    row[column] = value.replace(/\r\n?/g, "\n").trim();
    const lang = /(^|_)ja$/.test(column) ? "ja" : "en";
    if (table.header.includes("status")) row.status = `edited-${lang}`;
    await writeFile(tabFile(tab), toCSV(table));
    const result = await rebuild();
    console.log(`Saved ${tab} ${row.key || `row ${index + 1}`} (${column})${result.ok ? "" : ": BUILD FAILED"}`);
    return send(res, result.ok ? 200 : 500, "application/json", JSON.stringify(result.ok ? { ok: true } : { error: result.log }));
  }

  if (url.pathname === "/__edit.js") {
    return send(res, 200, TYPES[".js"], await readFile(join("tools", "edit-panel.js")));
  }

  // Static files from dist/, with the edit panel added to every page.
  let path = normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, "");
  if (path.endsWith("/")) path += "index.html";
  const file = join("dist", path);
  if (!file.startsWith("dist")) return send(res, 403, "text/plain", "Forbidden");
  try {
    let body = await readFile(file);
    const type = TYPES[extname(file)] || "application/octet-stream";
    if (type.startsWith("text/html")) {
      body = body.toString("utf8").replace("</body>", '<script src="/__edit.js" defer></script>\n</body>');
    }
    send(res, 200, type, body);
  } catch {
    // A folder without a trailing slash
    try {
      await readFile(join(file, "index.html"));
      res.writeHead(301, { Location: url.pathname + "/" });
      res.end();
    } catch {
      send(res, 404, "text/plain", "Not found");
    }
  }
}

const first = await rebuild();
if (!first.ok) { console.error(first.log); process.exit(1); }
http.createServer((req, res) => handle(req, res).catch((e) => send(res, 500, "application/json", JSON.stringify({ error: String(e.message || e) }))))
  .listen(PORT, "127.0.0.1", () => console.log(`Edit mode: http://localhost:${PORT}/en/  (Ctrl+C to stop)`));
