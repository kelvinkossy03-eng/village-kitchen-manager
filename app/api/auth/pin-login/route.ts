import { NextResponse } from "next/server";
import { scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
const scrypt = promisify(scryptCallback);
export async function POST(request: Request) {
  try {
    const { email, pin } = await request.json();
    if (!/^\S+@\S+\.\S+$/.test(String(email || "")) || !/^\d{6}$/.test(String(pin || ""))) {
      return NextResponse.json({ error: "Enter your registered email and six-digit PIN." }, { status: 400 });
    }
    const user = await adminAuth().getUserByEmail(String(email).trim().toLowerCase());
    if (user.disabled) return NextResponse.json({ error: "This staff account is disabled. Contact the Director." }, { status: 403 });
    const snap = await adminDb().doc("users/" + user.uid).get();
    const data = snap.data();
    const secretSnap = await adminDb().doc("staffPinSecrets/" + user.uid).get();
    const secret = secretSnap.data();
    if (!data || data.active !== true || !["Manager", "Waiter"].includes(data.role)) {
      return NextResponse.json({ error: "Active staff account not found." }, { status: 403 });
    }
    if (!secret?.pinSalt || !secret?.pinHash) return NextResponse.json({ error: "Staff PIN has not been configured. Contact the Director." }, { status: 403 });
    const derived = await scrypt(String(pin), secret.pinSalt, 64) as Buffer;
    const expected = Buffer.from(secret.pinHash, "hex");
    if (derived.length !== expected.length || !timingSafeEqual(derived, expected)) {
      return NextResponse.json({ error: "Incorrect email or PIN." }, { status: 401 });
    }
    const token = await adminAuth().createCustomToken(user.uid);
    return NextResponse.json({ token, mustChangePin: data.mustChangePin === true });
  } catch {
    return NextResponse.json({ error: "Could not sign in. Check the details and try again." }, { status: 401 });
  }
}
