import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { requireSession } from "@/lib/auth";

const branchNames: Record<string, string> = {
  "village-kitchen-1": "Village Kitchen 1",
  "village-kitchen-2": "Village Kitchen 2",
};

export async function POST(request: Request) {
  const client = await db.connect();
  try {
    await ensureSchema();
    const user = await requireSession(["Manager", "Waiter"]);
    if (!user.branchId || !branchNames[user.branchId]) {
      return NextResponse.json({ error: "No valid branch assigned." }, { status: 403 });
    }
    const body = await request.json();
    const id = String(body.id || "").trim();
    if (!id || id.length > 80 || !Array.isArray(body.lines) || body.lines.length < 1 || body.lines.length > 100) {
      return NextResponse.json({ error: "A valid order ID and 1–100 order lines are required." }, { status: 400 });
    }
    const lines = body.lines.map((line: any) => {
      const qty = Number(line.qty ?? line.quantity);
      const price = Number(line.price);
      const station = line.station === "bar" ? "bar" : "kitchen";
      return {
        itemId: String(line.itemId || "").slice(0, 100),
        name: String(line.name || "").trim().slice(0, 120),
        qty,
        price,
        guest: line.guest == null ? undefined : Number(line.guest),
        station,
      };
    });
    if (lines.some((line: any) => !line.itemId || !line.name || !Number.isInteger(line.qty) || line.qty < 1 || !Number.isFinite(line.price) || line.price < 0)) {
      return NextResponse.json({ error: "One or more order lines are invalid." }, { status: 400 });
    }
    let amount = lines.reduce((sum: number, line: any) => sum + line.qty * line.price, 0);
    if (!Number.isSafeInteger(Math.round(amount * 100))) {
      return NextResponse.json({ error: "Order total is outside the supported range." }, { status: 400 });
    }
    const order = {
      id,
      branch: branchNames[user.branchId],
      table: String(body.table || body.type || "Takeaway").slice(0, 60),
      type: ["Dine-in", "Takeaway", "Delivery"].includes(body.type) ? body.type : "Dine-in",
      lines,
      amount,
      status: "New",
      payment: "Unpaid",
      method: "Unspecified",
      createdAt: new Date().toISOString(),
      note: String(body.note || "").slice(0, 500),
      createdBy: user.id,
    };

    await client.query("BEGIN");
    const current = await client.query("SELECT data FROM vk_workspaces WHERE branch_id=$1 FOR UPDATE", [user.branchId]);
    const data = (current.rows[0]?.data || {}) as Record<string, any>;
    const orders = Array.isArray(data.orders) ? data.orders : [];
    const existing = orders.find((item: any) => String(item.id) === id);
    if (existing) {
      await client.query("COMMIT");
      return NextResponse.json({ ok: true, duplicate: true, order: existing });
    }
    const menu = Array.isArray(data.menu) ? data.menu : [];
    for (const line of lines) {
      const item = menu.find((entry: any) => String(entry.id) === line.itemId);
      if (!item) throw new Error(`Menu item ${line.itemId} does not exist in this branch.`);
      if (item.available === false) throw new Error(`${item.name} is currently unavailable.`);
      // Never trust prices, names or printer stations supplied by a staff device.
      line.name = String(item.name);
      line.price = Number(item.price);
      line.station = item.station === "bar" ? "bar" : "kitchen";
      if (!Number.isFinite(line.price) || line.price < 0) throw new Error(`Invalid configured price for ${item.name}.`);
      if (item?.trackStock) {
        const available = Number(item.stockQty ?? 0);
        if (available < line.qty) throw new Error(`Insufficient stock for ${item.name}. Only ${available} remaining.`);
        item.stockQty = available - line.qty;
      }
    }
    amount = lines.reduce((sum: number, line: any) => sum + line.qty * line.price, 0);
    if (!Number.isSafeInteger(Math.round(amount * 100))) throw new Error("Order total is outside the supported range.");
    order.lines = lines;
    order.amount = amount;
    data.menu = menu;
    data.orders = [order, ...orders];
    await client.query(
      "UPDATE vk_workspaces SET data=$1::jsonb,updated_at=NOW(),updated_by=$2 WHERE branch_id=$3",
      [JSON.stringify(data), user.id, user.branchId],
    );
    await client.query(
      "INSERT INTO vk_audit_logs(actor_id,action,branch_id,details) VALUES($1,'order.created',$2,$3::jsonb)",
      [user.id, user.branchId, JSON.stringify({ orderId: id, amount, lineCount: lines.length })],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, order }, { status: 201 });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save order." },
      { status: error instanceof Error && error.message.includes("Insufficient stock") ? 409 : error instanceof Error && (error.message.includes("does not exist") || error.message.includes("Invalid configured price")) ? 400 : error instanceof Error && error.message.includes("sign in") ? 401 : error instanceof Error && error.message.includes("permission") ? 403 : 500 },
    );
  } finally {
    client.release();
  }
}
