import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { db, query } from "@/lib/db";
import { hashSecret } from "@/lib/postgres-auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const setupSecret = process.env.MIGRATION_SETUP_SECRET;
  const supplied = request.headers.get("x-migration-setup-secret") || "";
  if (!setupSecret || supplied.length !== setupSecret.length ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(setupSecret))) {
    return NextResponse.json({ error: "Setup is not authorised." }, { status: 403 });
  }

  try {
    const existing = await query<{ count: string }>("SELECT count(*)::text AS count FROM app_users");
    if (Number(existing.rows[0]?.count || 0) > 0) {
      return NextResponse.json({ error: "Initial setup has already been completed." }, { status: 409 });
    }

    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const displayName = String(body.displayName || "Director").trim();
    const password = String(body.password || "");
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 128) {
      return NextResponse.json({ error: "Provide a valid email and a password of at least 12 characters." }, { status: 400 });
    }

    const passwordData = await hashSecret(password);
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO branches (id,name,active) VALUES ('village-kitchen-1','Village Kitchen 1',true),('village-kitchen-2','Village Kitchen 2',true) ON CONFLICT (id) DO NOTHING",
      );
      await client.query(
        "INSERT INTO app_users (id,email,display_name,role,branch_id,active,password_hash,password_salt) VALUES ($1,$2,$3,'Director',NULL,true,$4,$5)",
        ["director_" + crypto.randomUUID(), email, displayName, passwordData.hash, passwordData.salt],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    return NextResponse.json({ success: true, message: "Initial Director account and branches created. Remove MIGRATION_SETUP_SECRET after use." });
  } catch {
    return NextResponse.json({ error: "Initial setup failed. Confirm the PostgreSQL schema has been applied." }, { status: 503 });
  }
}
