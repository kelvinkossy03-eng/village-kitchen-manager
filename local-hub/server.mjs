import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import Database from "better-sqlite3";

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const TOKEN = process.env.HUB_API_TOKEN || "";
const DB_PATH = resolve(process.env.HUB_DB_PATH || "./data/village-kitchen.sqlite");
const KITCHEN_PRINTER = process.env.KITCHEN_PRINTER || "";
const BAR_PRINTER = process.env.BAR_PRINTER || "";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
const HTTPS_KEY_PATH = process.env.HTTPS_KEY_PATH || "";
const HTTPS_CERT_PATH = process.env.HTTPS_CERT_PATH || "";

if (Boolean(HTTPS_KEY_PATH) !== Boolean(HTTPS_CERT_PATH)) {\n  console.error("Set both HTTPS_KEY_PATH and HTTPS_CERT_PATH, or leave both empty.");\n  process.exit(1);\n}\nif (TOKEN.length < 32) {
  console.error("HUB_API_TOKEN must be a random secret of at least 32 characters.");
  process.exit(1);
}
mkdirSync(dirname(DB_PATH), { recursive: true });
const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.exec(`
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, branch_id TEXT NOT NULL, order_number TEXT NOT NULL,
  table_name TEXT NOT NULL, order_type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New',
  payment_status TEXT NOT NULL DEFAULT 'Unpaid', total_minor INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '', payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS order_lines (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL, item_name TEXT NOT NULL, category TEXT NOT NULL,
  station TEXT NOT NULL, quantity INTEGER NOT NULL, unit_price_minor INTEGER NOT NULL,
  line_total_minor INTEGER NOT NULL, guest_number INTEGER
);
CREATE TABLE IF NOT EXISTS print_jobs (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
  station TEXT NOT NULL, printer_name TEXT NOT NULL, ticket_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT, created_at TEXT NOT NULL, printed_at TEXT,
  UNIQUE(order_id, station)
);
CREATE TABLE IF NOT EXISTS sync_outbox (
  id TEXT PRIMARY KEY, event_type TEXT NOT NULL, aggregate_id TEXT NOT NULL,
  payload_json TEXT NOT NULL, created_at TEXT NOT NULL, synced_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_branch_created ON orders(branch_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_print_jobs_status ON print_jobs(status, created_at);
CREATE INDEX IF NOT EXISTS idx_sync_outbox_pending ON sync_outbox(synced_at, created_at);
`);

const now = () => new Date().toISOString();
const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};
const readBody = req => new Promise((resolveBody, reject) => {
  let raw = ""; req.on("data", chunk => { raw += chunk; if (raw.length > 1_000_000) reject(new Error("Request body too large.")); });
  req.on("end", () => { try { resolveBody(JSON.parse(raw || "{}")); } catch { reject(new Error("Invalid JSON body.")); } });
  req.on("error", reject);
});
function ticketText(order, station, lines) {
  const divider = "--------------------------------";
  const output = ["VILLAGE KITCHEN", station.toUpperCase() + " TICKET", divider,
    "ORDER: " + order.order_number, "TABLE: " + order.table_name,
    "TYPE: " + order.order_type, "TIME: " + order.created_at, divider];
  for (const line of lines) output.push(line.quantity + " x " + line.item_name, ...(line.guest_number ? ["   Guest " + line.guest_number] : []));
  if (order.note) output.push(divider, "NOTE: " + order.note);
  output.push(divider, "Ticket " + order.id.slice(0, 8), "");
  return output.join("\n");
}
const getPrinter = station => station === "bar" ? BAR_PRINTER : KITCHEN_PRINTER;
async function printJob(jobId) {
  const job = db.prepare("SELECT * FROM print_jobs WHERE id=?").get(jobId);
  if (!job || job.status === "printed") return job;
  if (!job.printer_name) {
    db.prepare("UPDATE print_jobs SET status='needs_printer',last_error=? WHERE id=?").run("No printer is configured for " + job.station + ".", jobId);
    return db.prepare("SELECT * FROM print_jobs WHERE id=?").get(jobId);
  }
  db.prepare("UPDATE print_jobs SET status='printing',attempts=attempts+1,last_error=NULL WHERE id=?").run(jobId);
  try {
    // Pair the thermal printer to the hub operating system and expose it as a CUPS printer.
    // The app sends jobs only through this central device; phones never print directly.
    const tempDir = await mkdtemp(resolve(tmpdir(), "vk-print-"));
    const tempFile = resolve(tempDir, "ticket.txt");
    try {
      await writeFile(tempFile, job.ticket_text, "utf8");
      await execFileAsync("lp", ["-d", job.printer_name, "-o", "raw", tempFile], { timeout: 15000 });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }
    db.prepare("UPDATE print_jobs SET status='printed',printed_at=?,last_error=NULL WHERE id=?").run(now(), jobId);
  } catch (error) {
    db.prepare("UPDATE print_jobs SET status='failed',last_error=? WHERE id=?").run(String(error?.message || error).slice(0, 500), jobId);
  }
  return db.prepare("SELECT * FROM print_jobs WHERE id=?").get(jobId);
}
const createOrder = db.transaction(order => {
  const createdAt = now();
  const total = order.lines.reduce((sum, line) => sum + line.quantity * line.unitPriceMinor, 0);
  const orderRow = { ...order, totalMinor: total, createdAt };
  db.prepare(`INSERT INTO orders(id,branch_id,order_number,table_name,order_type,total_minor,note,payload_json,created_at,updated_at)
    VALUES(@id,@branchId,@orderNumber,@tableName,@orderType,@totalMinor,@note,@payloadJson,@createdAt,@createdAt)`).run({
      id: order.id, branchId: order.branchId, orderNumber: order.orderNumber, tableName: order.tableName,
      orderType: order.orderType, totalMinor: total, note: order.note || "",
      payloadJson: JSON.stringify(orderRow), createdAt
    });
  const insertLine = db.prepare(`INSERT INTO order_lines(id,order_id,item_id,item_name,category,station,quantity,unit_price_minor,line_total_minor,guest_number)
    VALUES(?,?,?,?,?,?,?,?,?,?)`);
  const groups = new Map();
  for (const line of order.lines) {
    insertLine.run(randomUUID(), order.id, line.itemId, line.name, line.category, line.station, line.quantity, line.unitPriceMinor, line.quantity * line.unitPriceMinor, line.guestNumber ?? null);
    groups.set(line.station, [...(groups.get(line.station) || []), line]);
  }
  const insertJob = db.prepare(`INSERT INTO print_jobs(id,order_id,station,printer_name,ticket_text,created_at)
    VALUES(?,?,?,?,?,?)`);
  for (const [station, lines] of groups) {
    insertJob.run(randomUUID(), order.id, station, getPrinter(station), ticketText({ ...order, created_at: createdAt }, station, lines), createdAt);
  }
  db.prepare("INSERT INTO sync_outbox(id,event_type,aggregate_id,payload_json,created_at) VALUES(?,?,?,?,?)")
    .run(randomUUID(), "order.created", order.id, JSON.stringify(orderRow), createdAt);
  return { ...orderRow, status: "New", paymentStatus: "Unpaid" };
});
const validStation = value => value === "bar" ? "bar" : "kitchen";

const requestHandler = async (req, res) => {
  res.setHeader("access-control-allow-origin", ALLOWED_ORIGIN);
  res.setHeader("access-control-allow-methods", "GET,POST,PATCH,OPTIONS");
  res.setHeader("access-control-allow-headers", "content-type,authorization,x-idempotency-key");
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const url = new URL(req.url || "/", "http://localhost");
  if (url.pathname === "/health" && req.method === "GET") return json(res, 200, { ok: true, service: "village-kitchen-local-hub", time: now() });
  if (req.headers.authorization !== "Bearer " + TOKEN) return json(res, 401, { error: "Local hub authentication required." });
  try {
    if (url.pathname === "/api/orders" && req.method === "GET") {
      const branchId = url.searchParams.get("branchId");
      if (!branchId) return json(res, 400, { error: "branchId is required." });
      const rows = db.prepare("SELECT payload_json,status,payment_status,total_minor,created_at FROM orders WHERE branch_id=? ORDER BY created_at DESC LIMIT 500").all(branchId);
      return json(res, 200, { orders: rows.map(row => ({ ...JSON.parse(row.payload_json), status: row.status, paymentStatus: row.payment_status, totalMinor: row.total_minor, createdAt: row.created_at })) });
    }
    if (url.pathname === "/api/orders" && req.method === "POST") {
      const body = await readBody(req);
      const id = String(body.id || req.headers["x-idempotency-key"] || randomUUID());
      const existing = db.prepare("SELECT payload_json,status,payment_status,total_minor,created_at FROM orders WHERE id=?").get(id);
      if (existing) return json(res, 200, { order: { ...JSON.parse(existing.payload_json), status: existing.status, paymentStatus: existing.payment_status, totalMinor: existing.total_minor, createdAt: existing.created_at }, printJobs: db.prepare("SELECT id,station,status,last_error FROM print_jobs WHERE order_id=?").all(id), duplicate: true });
      if (!["village-kitchen-1","village-kitchen-2"].includes(body.branchId)) return json(res, 400, { error: "Unknown branch." });
      if (!Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 100) return json(res, 400, { error: "An order must contain 1 to 100 lines." });
      const lines = body.lines.map(line => ({
        itemId: String(line.itemId || ""), name: String(line.name || "").slice(0, 120),
        category: String(line.category || "Other").slice(0, 60), station: validStation(line.station),
        quantity: Number(line.quantity ?? line.qty), unitPriceMinor: Math.round(Number(line.unitPriceMinor ?? Number(line.price) * 100)),
        guestNumber: line.guestNumber == null && line.guest == null ? null : Number(line.guestNumber ?? line.guest)
      }));
      if (lines.some(line => !line.itemId || !line.name || !Number.isInteger(line.quantity) || line.quantity < 1 || !Number.isSafeInteger(line.unitPriceMinor) || line.unitPriceMinor < 0)) return json(res, 400, { error: "One or more order lines are invalid." });
      const order = { id, branchId: body.branchId, orderNumber: String(body.orderNumber || id.slice(-6)), tableName: String(body.tableName || body.table || "Takeaway").slice(0, 60), orderType: String(body.orderType || body.type || "Dine-in"), note: String(body.note || "").slice(0, 500), lines };
      const saved = createOrder(order);
      const jobs = db.prepare("SELECT id FROM print_jobs WHERE order_id=?").all(id);
      await Promise.all(jobs.map(job => printJob(job.id)));
      return json(res, 201, { order: saved, printJobs: db.prepare("SELECT id,station,status,last_error FROM print_jobs WHERE order_id=?").all(id) });
    }
    if (url.pathname === "/api/print-jobs" && req.method === "GET") {
      const branchId = url.searchParams.get("branchId");
      const jobs = db.prepare(`SELECT p.* FROM print_jobs p JOIN orders o ON o.id=p.order_id WHERE (? IS NULL OR o.branch_id=?) ORDER BY p.created_at DESC LIMIT 200`).all(branchId, branchId);
      return json(res, 200, { jobs });
    }
    const retryMatch = url.pathname.match(/^\/api\/print-jobs\/([a-f0-9-]+)\/retry$/i);
    if (retryMatch && req.method === "POST") {
      const job = await printJob(retryMatch[1]);
      if (!job) return json(res, 404, { error: "Print job not found." });
      return json(res, 200, { job });
    }
    if (url.pathname === "/api/sync/outbox" && req.method === "GET") {
      const rows = db.prepare("SELECT id,event_type,aggregate_id,payload_json,created_at FROM sync_outbox WHERE synced_at IS NULL ORDER BY created_at LIMIT 100").all();
      return json(res, 200, { events: rows.map(row => ({ ...row, payload: JSON.parse(row.payload_json) })) });
    }
    if (url.pathname === "/api/sync/ack" && req.method === "POST") {
      const body = await readBody(req);
      if (!Array.isArray(body.ids) || body.ids.length > 100) return json(res, 400, { error: "Provide up to 100 event IDs." });
      const update = db.prepare("UPDATE sync_outbox SET synced_at=? WHERE id=?");
      const tx = db.transaction(ids => ids.forEach(id => update.run(now(), String(id))));
      tx(body.ids);
      return json(res, 200, { ok: true, acknowledged: body.ids.length });
    }
    if (url.pathname.startsWith("/api/orders/") && req.method === "PATCH") {
      const id = decodeURIComponent(url.pathname.split("/")[3] || "");
      const body = await readBody(req);
      if (!["New","Preparing","Ready","Served","Cancelled"].includes(body.status)) return json(res, 400, { error: "Invalid order status." });
      const changed = db.prepare("UPDATE orders SET status=?,updated_at=? WHERE id=?").run(body.status, now(), id);
      if (!changed.changes) return json(res, 404, { error: "Order not found." });
      db.prepare("INSERT INTO sync_outbox(id,event_type,aggregate_id,payload_json,created_at) VALUES(?,?,?,?,?)")
        .run(randomUUID(), "order.status_changed", id, JSON.stringify({ id, status: body.status }), now());
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: "Route not found." });
  } catch (error) {
    console.error(error);
    return json(res, 500, { error: error instanceof Error ? error.message : "Local hub error." });
  }
};
const server = HTTPS_KEY_PATH && HTTPS_CERT_PATH
  ? https.createServer({ key: readFileSync(HTTPS_KEY_PATH), cert: readFileSync(HTTPS_CERT_PATH) }, requestHandler)
  : http.createServer(requestHandler);
server.listen(PORT, HOST, () => console.log("Village Kitchen local hub listening on " + (HTTPS_KEY_PATH ? "https://" : "http://") + HOST + ":" + PORT));
process.on("SIGINT", () => { db.close(); process.exit(0); });
process.on("SIGTERM", () => { db.close(); process.exit(0); });
