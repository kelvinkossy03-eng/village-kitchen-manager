import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { query } from "@/lib/db";
import { clearSessionCookie, createAppSession, hashSecret, requireAppSession, sessionCookie, verifySecret } from "@/lib/postgres-auth";

export const runtime = "nodejs";
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 10 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

function requestKey(email: string, request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return email + "|" + ip;
}

async function recordFailedLogin(key: string) {
  const now = Date.now();
  await query(
    `INSERT INTO staff_login_guards (guard_key,attempts,window_started_at,blocked_until)
     VALUES ($1,1,now(),NULL)
     ON CONFLICT (guard_key) DO UPDATE SET
       attempts=CASE WHEN staff_login_guards.window_started_at + interval '10 minutes' > now()
                     THEN staff_login_guards.attempts + 1 ELSE 1 END,
       window_started_at=CASE WHEN staff_login_guards.window_started_at + interval '10 minutes' > now()
                              THEN staff_login_guards.window_started_at ELSE now() END,
       blocked_until=CASE WHEN
         (CASE WHEN staff_login_guards.window_started_at + interval '10 minutes' > now()
               THEN staff_login_guards.attempts + 1 ELSE 1 END) >= $2
         THEN now() + interval '15 minutes' ELSE NULL END,
       updated_at=now()`,
    [key, MAX_ATTEMPTS],
  );
  const state = await query<{ blocked_until: Date | null }>(
    "SELECT blocked_until FROM staff_login_guards WHERE guard_key=$1",
    [key],
  );
  return state.rows[0]?.blocked_until && new Date(state.rows[0].blocked_until).getTime() > now;
}

export async function GET(request: Request) {
  try {
    const session = await requireAppSession(request);
    if (!session) return NextResponse.json({ authenticated: false }, { status: 401 });
    return NextResponse.json({ authenticated: true, user: session });
  } catch {
    return NextResponse.json({ error: "Database is not configured or unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const secret = String(body.secret || body.pin || body.password || "");
    if (!/^\S+@\S+\.\S+$/.test(email) || !secret || secret.length > 128) {
      return NextResponse.json({ error: "Enter your registered email and login secret." }, { status: 400 });
    }
    const key = requestKey(email, request);
    const guard = await query<{ blocked_until: Date | null }>(
      "SELECT blocked_until FROM staff_login_guards WHERE guard_key=$1",
      [key],
    );
    if (guard.rows[0]?.blocked_until && new Date(guard.rows[0].blocked_until).getTime() > Date.now()) {
      return NextResponse.json({ error: "Too many sign-in attempts. Wait 15 minutes and try again." }, { status: 429 });
    }

    const found = await query<{
      id: string; email: string; display_name: string; role: "Director" | "Manager" | "Waiter";
      branch_id: string | null; active: boolean; must_change_pin: boolean;
      password_hash: string | null; password_salt: string | null;
      pin_hash: string | null; pin_salt: string | null;
    }>(
      "SELECT * FROM app_users WHERE email=$1 LIMIT 1",
      [email],
    );
    const user = found.rows[0];
    const isDirector = user?.role === "Director";
    const hash = isDirector ? user?.password_hash : user?.pin_hash;
    const salt = isDirector ? user?.password_salt : user?.pin_salt;
    const validFormat = isDirector ? secret.length >= 10 : /^\d{6}$/.test(secret);
    const valid = Boolean(user && user.active && hash && salt && validFormat && await verifySecret(secret, salt, hash));

    if (!valid) {
      const locked = await recordFailedLogin(key);
      return NextResponse.json(
        { error: locked ? "Too many sign-in attempts. Wait 15 minutes and try again." : "Incorrect email or login details." },
        { status: locked ? 429 : 401 },
      );
    }

    await query("DELETE FROM staff_login_guards WHERE guard_key=$1", [key]);
    const session = await createAppSession(user!.id);
    const response = NextResponse.json({
      authenticated: true,
      user: {
        id: user!.id, email: user!.email, displayName: user!.display_name,
        role: user!.role, branchId: user!.branch_id, active: user!.active,
        mustChangePin: user!.must_change_pin,
      },
    });
    response.headers.append("Set-Cookie", sessionCookie(session.token, session.expiresAt));
    return response;
  } catch {
    return NextResponse.json({ error: "Database is not configured or unavailable." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireAppSession(request);
    if (session) {
      const token = (request.headers.get("cookie") || "").split(";").map(v => v.trim()).find(v => v.startsWith("vk_session="))?.slice("vk_session=".length);
      if (token) {
        const { hashToken } = await import("@/lib/postgres-auth");
        await query("DELETE FROM app_sessions WHERE token_hash=$1", [hashToken(decodeURIComponent(token))]);
      }
    }
  } catch {
    // Always clear the browser cookie even if the database is temporarily unavailable.
  }
  const response = NextResponse.json({ success: true });
  response.headers.append("Set-Cookie", clearSessionCookie());
  return response;
}
