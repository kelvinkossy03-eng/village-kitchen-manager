import { NextResponse } from "next/server";
import { db, query } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { requireSession } from "@/lib/auth";
const branches = ["village-kitchen-1", "village-kitchen-2"];

export async function GET() {
  try {
    await ensureSchema();
    const user = await requireSession(["Manager", "Waiter"]);
    if (!user.branchId || !branches.includes(user.branchId)) return NextResponse.json({ error: "No valid branch assigned." }, { status: 403 });
    const result = await query("SELECT data,updated_at FROM vk_workspaces WHERE branch_id=$1", [user.branchId]);
    const data = result.rows[0]?.data || { orders: [], menu: [], stock: [], staff: [], expenses: [], shifts: [], categoryPrices: { Soup: 3500 } };
    return NextResponse.json({ data, updatedAt: result.rows[0]?.updated_at || null });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load workspace." }, { status: 401 });
  }
}

export async function PUT(request: Request) {
  const client = await db.connect();
  try {
    await ensureSchema();
    const user = await requireSession(["Manager"]);
    if (!user.branchId || !branches.includes(user.branchId)) return NextResponse.json({ error: "No valid branch assigned." }, { status: 403 });
    const incoming = await request.json();
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return NextResponse.json({ error: "Invalid workspace data." }, { status: 400 });
    await client.query("BEGIN");
    const current = await client.query("SELECT data FROM vk_workspaces WHERE branch_id=$1 FOR UPDATE", [user.branchId]);
    const prior = (current.rows[0]?.data || {}) as Record<string, any>;
    const incomingOrders = Array.isArray(incoming.orders) ? incoming.orders : [];
    const currentOrders = Array.isArray(prior.orders) ? prior.orders : [];
    const currentMenu = Array.isArray(prior.menu) ? prior.menu : [];
    const nextMenu = Array.isArray(incoming.menu) ? incoming.menu : currentMenu;
    const byId = (items:any[]) => new Map(items.filter(x=>x?.id).map(x=>[String(x.id),x]));
    const beforeMenu = byId(currentMenu), afterMenu = byId(nextMenu);
    const permission = user.permissions || {};
    for (const [id, oldItem] of beforeMenu) {
      const nextItem:any = afterMenu.get(id);
      if (!nextItem) { if (!permission.menuRemove) throw new Error("Director permission required to remove menu items."); continue; }
      if (Number(oldItem.price)!==Number(nextItem.price) && !permission.menuPrice) throw new Error("Director permission required to change menu prices.");
      if (Boolean(oldItem.available)!==Boolean(nextItem.available) && !permission.menuAvailability) throw new Error("Director permission required to change item availability.");
      const oldOther={...oldItem,price:undefined,available:undefined};
      const nextOther={...nextItem,price:undefined,available:undefined};
      if (JSON.stringify(oldOther)!==JSON.stringify(nextOther) && !permission.menuEdit) throw new Error("Director permission required to edit menu items.");
    }
    for (const [id] of afterMenu) if (!beforeMenu.has(id) && !permission.menuAdd) throw new Error("Director permission required to add menu items.");
    const oldStock = Array.isArray(prior.stock) ? prior.stock : [];
    const nextStock = Array.isArray(incoming.stock) ? incoming.stock : oldStock;
    if (JSON.stringify(oldStock)!==JSON.stringify(nextStock) && !permission.inventoryAdjust) throw new Error("Director permission required to adjust inventory.");
    if (JSON.stringify(prior.categoryPrices||{})!==JSON.stringify(incoming.categoryPrices||{}) && !permission.menuPrice) throw new Error("Director permission required to change category prices.");
    const merged = new Map<string, any>();
    for (const order of currentOrders) if (order?.id) merged.set(String(order.id), order);
    for (const order of incomingOrders) if (order?.id) merged.set(String(order.id), order);
    const data = { ...prior, ...incoming, menu: currentMenu.length===0 && !permission.menuAdd ? currentMenu : nextMenu, orders: Array.from(merged.values()) };
    const result = await client.query(
      "UPDATE vk_workspaces SET data=$1::jsonb,updated_at=NOW(),updated_by=$2 WHERE branch_id=$3 RETURNING updated_at",
      [JSON.stringify(data), user.id, user.branchId],
    );
    await client.query(
      "INSERT INTO vk_audit_logs(actor_id,action,branch_id,details) VALUES($1,'workspace.saved',$2,$3::jsonb)",
      [user.id, user.branchId, JSON.stringify({ role: user.role })],
    );
    await client.query("COMMIT");
    return NextResponse.json({ ok: true, updatedAt: result.rows[0]?.updated_at || null });
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch {}
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save workspace." }, { status: 401 });
  } finally {
    client.release();
  }
}
