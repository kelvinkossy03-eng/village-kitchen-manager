import { NextResponse } from "next/server";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

const scrypt = promisify(scryptCallback);

export async function POST(request: Request) {
  try {
    const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!bearer) return NextResponse.json({ error: "Sign in again." }, { status: 401 });

    const decoded = await adminAuth().verifyIdToken(bearer, true);
    const { currentPin, newPin } = await request.json();
    const nextPin = String(newPin || "");
    if (!/^\d{6}$/.test(nextPin)) {
      return NextResponse.json({ error: "Your new PIN must contain six digits." }, { status: 400 });
    }

    const ref = adminDb().doc("users/" + decoded.uid);
    const secretRef = adminDb().doc("staffPinSecrets/" + decoded.uid);
    const [snap, secretSnap] = await Promise.all([ref.get(), secretRef.get()]);
    const data = snap.data();
    const secret = secretSnap.data();

    if (
      !data ||
      !["Manager", "Waiter"].includes(data.role) ||
      data.active !== true ||
      !["village-kitchen-1", "village-kitchen-2"].includes(data.branchId)
    ) {
      return NextResponse.json({ error: "Active staff account required." }, { status: 403 });
    }

    if (data.mustChangePin !== true) {
      if (!/^\d{6}$/.test(String(currentPin || "")) || !secret?.pinSalt || !secret?.pinHash) {
        return NextResponse.json({ error: "Enter your current six-digit PIN." }, { status: 400 });
      }
      const oldHash = (await scrypt(String(currentPin), secret.pinSalt, 64)) as Buffer;
      const expected = Buffer.from(secret.pinHash, "hex");
      if (oldHash.length !== expected.length || !timingSafeEqual(oldHash, expected)) {
        return NextResponse.json({ error: "Current PIN is incorrect." }, { status: 401 });
      }
      if (String(currentPin) === nextPin) {
        return NextResponse.json({ error: "Choose a different PIN from your current PIN." }, { status: 400 });
      }
    }

    const salt = randomBytes(16).toString("hex");
    const hash = (await scrypt(nextPin, salt, 64)) as Buffer;
    const batch = adminDb().batch();
    batch.set(secretRef, { pinSalt: salt, pinHash: hash.toString("hex") });
    batch.update(ref, { mustChangePin: false, pinChangedAt: new Date().toISOString() });
    await batch.commit();

    return NextResponse.json({ message: "PIN changed successfully." });
  } catch {
    return NextResponse.json({ error: "Could not change PIN." }, { status: 400 });
  }
}
