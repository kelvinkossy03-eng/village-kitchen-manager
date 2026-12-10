import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";

export async function GET() {
  try {
    const user = await requireSession();
    return NextResponse.json({ user });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not verify session.";
    const unauthenticated = message === "Please sign in again." || message.includes("inactive") || message.includes("permissions changed");
    return NextResponse.json(
      { user: null, error: unauthenticated ? message : "Session verification is temporarily unavailable. Please try again." },
      { status: unauthenticated ? 401 : 503 },
    );
  }
}
