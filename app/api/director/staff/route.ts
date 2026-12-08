import { NextResponse } from "next/server";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "crypto";
import { promisify } from "util";
import { adminAuth, adminDb, directorFromRequest } from "@/lib/firebase-admin";
const scrypt = promisify(scryptCallback);
const branches = ["village-kitchen-1", "village-kitchen-2"];
async function hashPin(pin: string, salt = randomBytes(16).toString("hex")) {
  const key = await scrypt(pin, salt, 64) as Buffer;
  return { salt, hash: key.toString("hex") };
}
function fail(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed.";
  return NextResponse.json({ error: message }, { status: message.includes("Director") ? 403 : 400 });
}
export async function GET(request: Request) {
  try {
    await directorFromRequest(request);
    const branchId = new URL(request.url).searchParams.get("branchId");
    if (branchId && !branches.includes(branchId)) throw new Error("Invalid restaurant.");
    const snap = await adminDb().collection("users").where("role", "in", ["Manager", "Waiter"]).get();
    return NextResponse.json({ staff: snap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(x => !branchId || x.branchId === branchId).map(({ pinHash, pinSalt, ...safe }: any) => safe) });
  } catch (e) { return fail(e); }
}
export async function POST(request: Request) {
  try {
    await directorFromRequest(request);
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const displayName = String(body.displayName || "").trim();
    const role = body.role;
    const branchId = body.branchId;
    const pin = String(body.temporaryPin || "");
    if (!/^\S+@\S+\.\S+$/.test(email) || !displayName || !["Manager", "Waiter"].includes(role) || !branches.includes(branchId) || !/^\d{6}$/.test(pin)) {
      throw new Error("Enter a valid name, email, restaurant, role and six-digit temporary PIN.");
    }
    const existing = await adminAuth().getUserByEmail(email).catch(() => null);
    if (existing) throw new Error("An account already exists for this email.");
    const authUser = await adminAuth().createUser({ email, displayName, password: randomBytes(32).toString("base64url"), disabled: false });
    const pinData = await hashPin(pin);
    await adminDb().doc("users/" + authUser.uid).set({
      email, displayName, role, branchId, active: true,
      mustChangePin: true,
      createdAt: new Date().toISOString()
    });
    await adminDb().doc("staffPinSecrets/" + authUser.uid).set({ pinHash: pinData.hash, pinSalt: pinData.salt });
    return NextResponse.json({ uid: authUser.uid, message: "Staff account created. Give the temporary PIN to the staff member privately." });
  } catch (e) { return fail(e); }
}
export async function PATCH(request: Request) {
  try {
    await directorFromRequest(request);
    const body = await request.json();
    const uid = String(body.uid || "");
    const action = body.action;
    const ref = adminDb().doc("users/" + uid);
    const snap = await ref.get();
    if (!snap.exists || !["Manager", "Waiter"].includes(snap.data()?.role)) throw new Error("Staff account not found.");
    if (action === "deactivate" || action === "activate") {
      await ref.update({ active: action === "activate" });
      await adminAuth().updateUser(uid, { disabled: action === "deactivate" });
      return NextResponse.json({ message: action === "activate" ? "Staff account activated." : "Staff account deactivated." });
    }
    if (action === "reset-pin") {
      const pin = String(body.temporaryPin || "");
      if (!/^\d{6}$/.test(pin)) throw new Error("Enter a six-digit temporary PIN.");
      const pinData = await hashPin(pin);
      await adminDb().doc("staffPinSecrets/" + uid).set({ pinHash: pinData.hash, pinSalt: pinData.salt });
      await ref.update({ mustChangePin: true });
      return NextResponse.json({ message: "Temporary PIN reset. Staff must change it at next sign-in." });
    }
    throw new Error("Unsupported staff action.");
  } catch (e) { return fail(e); }
}
