import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { query } from "@/lib/db";

const scrypt = promisify(scryptCallback);
export const SESSION_COOKIE = "vk_session";
const SESSION_DAYS = 14;

export type AppRole = "Director" | "Manager" | "Waiter";
export type AppSession = {
  id: string;
  email: string;
  displayName: string;
  role: AppRole;
  branchId: string | null;
  active: boolean;
  mustChangePin: boolean;
};

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function verifySecret(secret: string, salt: string, expectedHex: string) {
  const actual = (await scrypt(secret, salt, 64)) as Buffer;
  const expected = Buffer.from(expectedHex, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function hashSecret(secret: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = ((await scrypt(secret, salt, 64)) as Buffer).toString("hex");
  return { salt, hash };
}

export async function createAppSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const id = randomBytes(18).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await query(
    "INSERT INTO app_sessions (id,user_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)",
    [id, userId, hashToken(token), expiresAt],
  );
  return { token, expiresAt };
}

function cookieValue(request: Request, name: string) {
  const raw = request.headers.get("cookie") || "";
  const item = raw.split(";").map((v) => v.trim()).find((v) => v.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : null;
}

export async function requireAppSession(request: Request): Promise<AppSession | null> {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token || token.length < 30) return null;
  const result = await query<AppSession & { sessionId: string }>(
    `SELECT s.id AS "sessionId", u.id, u.email, u.display_name AS "displayName",
            u.role, u.branch_id AS "branchId", u.active, u.must_change_pin AS "mustChangePin"
       FROM app_sessions s JOIN app_users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.expires_at>now() AND u.active=true
      LIMIT 1`,
    [hashToken(token)],
  );
  const row = result.rows[0];
  if (!row) return null;
  await query("UPDATE app_sessions SET last_seen_at=now() WHERE id=$1", [row.sessionId]);
  const { sessionId: _sessionId, ...session } = row;
  return session;
}

export function sessionCookie(token: string, expiresAt: Date) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Expires=${expiresAt.toUTCString()}${secure}`;
}

export function clearSessionCookie() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}
