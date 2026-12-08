import { NextResponse } from "next/server";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
const scrypt = promisify(scryptCallback);
export async function POST(request: Request) {
  try {
    const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!bearer) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
    const decoded = await adminAuth().verifyIdToken(bearer);
    const { currentPin, newPin } = await request.json();
    if (!/^\d{6}$/.test(String(newPin || ""))) return NextResponse.json({ error: "Your new PIN must contain six digits." }, { status: 400 });
    const ref = adminDb().doc("users/" + decoded.uid);
    const snap = await ref.get();
    const data = snap.data();
    const secretRef = adminDb().doc("staffPinSecrets/" + decoded.uid);
    const secretSnap = await secretRef.get();
    const secret = secretSnap.data();
    if (!data || !["Manager", "Waiter"].includes(data.role) || data.active !== true) return NextResponse.json({ error: "Active staff account required." }, { status: 403 });
    if (data.mustChangePin !== true) {
      if (!secret?.pinSalt || !secret?.pinHash) return NextResponse.json({ error: "PIN record missing. Contact the Director." }, { status: 403 });
      const oldHash = await scrypt(String(currentPin || ""), secret.pinSalt, 64) as Buffer;
      const expected = Buffer.from(secret.pinHash, "hex");
      if (oldHash.length !== expected.length || !timingSafeEqual(oldHash, expected)) return NextResponse.json({ error: "Current PIN is incorrect." }, { status: 401 });
    }
    const salt = randomBytes(16).toString("hex");
    const hash = await scrypt(String(newPin), salt, 64) as Buffer;
    await secretRef.set({ pinSalt: salt, pinHash: hash.toString("hex") });
    await ref.update({ mustChangePin: false, pinChangedAt: new Date().toISOString() });
    return NextResponse.json({ message: "PIN changed successfully." });
  } catch { return NextResponse.json({ error: "Could not change PIN." }, { status: 400 }); }
}
