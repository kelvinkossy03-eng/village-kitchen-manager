import { NextResponse } from "next/server";
import { createHash, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

const scrypt = promisify(scryptCallback);
const MAX_ATTEMPTS = 8;
const WINDOW_MS = 10 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

function failureKey(email: string, request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  return createHash("sha256").update(email + "|" + forwarded).digest("hex");
}

async function isLocked(key: string) {
  const ref = adminDb().doc("staffLoginGuards/" + key);
  const snap = await ref.get();
  const data = snap.data();
  return Number(data?.blockedUntil || 0) > Date.now();
}

async function recordFailure(key: string) {
  const ref = adminDb().doc("staffLoginGuards/" + key);
  await adminDb().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    const now = Date.now();
    const recent = Number(data?.windowStartedAt || 0) + WINDOW_MS > now;
    const attempts = recent ? Number(data?.attempts || 0) + 1 : 1;
    tx.set(ref, {
      attempts,
      windowStartedAt: recent ? data!.windowStartedAt : now,
      blockedUntil: attempts >= MAX_ATTEMPTS ? now + LOCK_MS : 0,
      updatedAt: now,
    });
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const pin = String(body.pin || "");
    if (!/^\S+@\S+\.\S+$/.test(email) || !/^\d{6}$/.test(pin)) {
      return NextResponse.json({ error: "Enter your registered email and six-digit PIN." }, { status: 400 });
    }

    const key = failureKey(email, request);
    if (await isLocked(key)) {
      return NextResponse.json({ error: "Too many sign-in attempts. Wait 15 minutes and try again." }, { status: 429 });
    }

    const user = await adminAuth().getUserByEmail(email);
    if (user.disabled) {
      await recordFailure(key);
      return NextResponse.json({ error: "Incorrect email or PIN, or account unavailable." }, { status: 401 });
    }

    const snap = await adminDb().doc("users/" + user.uid).get();
    const data = snap.data();
    const secretSnap = await adminDb().doc("staffPinSecrets/" + user.uid).get();
    const secret = secretSnap.data();

    if (
      !data ||
      data.active !== true ||
      !["Manager", "Waiter"].includes(data.role) ||
      !["village-kitchen-1", "village-kitchen-2"].includes(data.branchId)
    ) {
      await recordFailure(key);
      return NextResponse.json({ error: "Incorrect email or PIN, or account unavailable." }, { status: 401 });
    }

    if (!secret?.pinSalt || !secret?.pinHash) {
      return NextResponse.json({ error: "Staff PIN has not been configured. Contact the Director." }, { status: 403 });
    }

    const derived = (await scrypt(pin, secret.pinSalt, 64)) as Buffer;
    const expected = Buffer.from(secret.pinHash, "hex");
    if (derived.length !== expected.length || !timingSafeEqual(derived, expected)) {
      await recordFailure(key);
      return NextResponse.json({ error: "Incorrect email or PIN." }, { status: 401 });
    }

    await adminDb().doc("staffLoginGuards/" + key).delete().catch(() => undefined);
    const token = await adminAuth().createCustomToken(user.uid);
    return NextResponse.json({ token, mustChangePin: data.mustChangePin === true });
  } catch {
    return NextResponse.json({ error: "Could not sign in. Check the details and try again." }, { status: 401 });
  }
}
