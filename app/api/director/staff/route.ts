import { NextResponse } from "next/server";
import { randomBytes, scrypt as scryptCallback } from "crypto";
import { promisify } from "util";
import { adminAuth, adminDb, directorFromRequest } from "@/lib/firebase-admin";

const scrypt = promisify(scryptCallback);
const branches = ["village-kitchen-1", "village-kitchen-2"];

async function hashPin(pin: string, salt = randomBytes(16).toString("hex")) {
  const key = (await scrypt(pin, salt, 64)) as Buffer;
  return { salt, hash: key.toString("hex") };
}

function fail(error: unknown) {
  const message = error instanceof Error ? error.message : "Request failed.";
  return NextResponse.json(
    { error: message },
    { status: message.includes("Director") ? 403 : 400 }
  );
}

export async function GET(request: Request) {
  try {
    await directorFromRequest(request);
    const branchId = new URL(request.url).searchParams.get("branchId");
    if (branchId && !branches.includes(branchId)) throw new Error("Invalid restaurant.");

    const snap = await adminDb()
      .collection("users")
      .where("role", "in", ["Manager", "Waiter"])
      .get();

    const staff = snap.docs
      .map((doc) => {
        const data = doc.data();
        const { pinHash: _pinHash, pinSalt: _pinSalt, ...safe } = data;
        return { uid: doc.id, ...safe } as Record<string, unknown>;
      })
      .filter((person) => !branchId || person.branchId === branchId);

    return NextResponse.json({ staff });
  } catch (error) {
    return fail(error);
  }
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

    if (
      !/^\\S+@\\S+\\.\\S+$/.test(email) ||
      !displayName ||
      !["Manager", "Waiter"].includes(role) ||
      !branches.includes(branchId) ||
      !/^\\d{6}$/.test(pin)
    ) {
      throw new Error("Enter a valid name, email, restaurant, role and six-digit temporary PIN.");
    }

    const existing = await adminAuth().getUserByEmail(email).catch(() => null);
    if (existing) throw new Error("An account already exists for this email.");

    const authUser = await adminAuth().createUser({
      email,
      displayName,
      password: randomBytes(32).toString("base64url"),
      disabled: false,
    });

    try {
      const pinData = await hashPin(pin);
      const batch = adminDb().batch();
      batch.set(adminDb().doc("users/" + authUser.uid), {
        email,
        displayName,
        role,
        branchId,
        active: true,
        mustChangePin: true,
        createdAt: new Date().toISOString(),
      });
      batch.set(adminDb().doc("staffPinSecrets/" + authUser.uid), {
        pinHash: pinData.hash,
        pinSalt: pinData.salt,
      });
      await batch.commit();
    } catch (error) {
      await adminAuth().deleteUser(authUser.uid).catch(() => undefined);
      throw error;
    }

    return NextResponse.json({
      uid: authUser.uid,
      message: "Staff account created. Give the temporary PIN to the staff member privately.",
    });
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await directorFromRequest(request);
    const body = await request.json();
    const uid = String(body.uid || "");
    if (!uid) throw new Error("Staff account not found.");

    const action = body.action;
    const ref = adminDb().doc("users/" + uid);
    const snap = await ref.get();

    if (!snap.exists || !["Manager", "Waiter"].includes(snap.data()?.role)) {
      throw new Error("Staff account not found.");
    }

    if (action === "deactivate" || action === "activate") {
      const active = action === "activate";
      await adminAuth().updateUser(uid, { disabled: !active });
      await ref.update({ active });
      if (!active) await adminAuth().revokeRefreshTokens(uid);
      return NextResponse.json({
        message: active ? "Staff account activated." : "Staff account deactivated.",
      });
    }

    if (action === "reset-pin") {
      const pin = String(body.temporaryPin || "");
      if (!/^\\d{6}$/.test(pin)) throw new Error("Enter a six-digit temporary PIN.");

      const pinData = await hashPin(pin);
      const batch = adminDb().batch();
      batch.set(adminDb().doc("staffPinSecrets/" + uid), {
        pinHash: pinData.hash,
        pinSalt: pinData.salt,
      });
      batch.update(ref, { mustChangePin: true });
      await batch.commit();
      await adminAuth().revokeRefreshTokens(uid);

      return NextResponse.json({
        message: "Temporary PIN reset. Staff must change it at next sign-in.",
      });
    }

    throw new Error("Unsupported staff action.");
  } catch (error) {
    return fail(error);
  }
}
