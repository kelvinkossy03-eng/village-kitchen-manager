"use client";
import { createContext, FormEvent, ReactNode, useContext, useEffect, useState } from "react";
import { onAuthStateChanged, signInWithCustomToken, signInWithEmailAndPassword, signOut, User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { firebaseAuth, firestore } from "@/lib/firebase";

export type AccountRole = "Director" | "Manager" | "Waiter";
export type AccountProfile = { role: AccountRole; active: boolean; displayName?: string; branchId?: string; mustChangePin?: boolean };
type Session = { user: User; profile: AccountProfile; logout: () => Promise<void> };
const SessionContext = createContext<Session | null>(null);
export function useAuthSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useAuthSession must be used inside AuthGate");
  return value;
}

export default function AuthGate({ children, allowedRoles = ["Manager", "Waiter"] }: { children: ReactNode; allowedRoles?: AccountRole[] }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [newPin, setNewPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [changingPin, setChangingPin] = useState(false);

  useEffect(() => onAuthStateChanged(firebaseAuth, async (next) => {
    setUser(next);
    setProfile(null);
    if (!next) { setLoading(false); return; }
    try {
      const snap = await getDoc(doc(firestore, "users", next.uid));
      if (!snap.exists()) {
        setError("This login has no Village Kitchen profile. Ask the Director to create and activate it.");
        await signOut(firebaseAuth);
        return;
      }
      const data = snap.data() as AccountProfile;
      const validRole = ["Director", "Manager", "Waiter"].includes(data.role);
      const validBranch = data.role === "Director" || data.branchId === "village-kitchen-1" || data.branchId === "village-kitchen-2";
      if (data.active === true && validRole && validBranch) setProfile(data);
      else {
        setError("Your account is inactive or its role/branch assignment is incomplete.");
        await signOut(firebaseAuth);
      }
    } catch {
      setError("Could not verify your account. Check your connection and Firestore rules.");
    } finally { setLoading(false); }
  }), []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setBusy(true);
    try {
      if (allowedRoles.includes("Director")) {
        await signInWithEmailAndPassword(firebaseAuth, email.trim(), secret);
      } else {
        const response = await fetch("/api/auth/pin-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), pin: secret }),
        });
        const data = await response.json();
        if (!response.ok || !data.token) throw new Error(data.error || "Staff sign-in failed.");
        await signInWithCustomToken(firebaseAuth, data.token);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed. Check your email and login details.");
    } finally { setBusy(false); }
  }

  async function changePin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError("");
    if (!/^\\d{6}$/.test(newPin)) { setError("Your new PIN must contain six digits."); return; }
    setChangingPin(true);
    try {
      const token = await user!.getIdToken();
      const response = await fetch("/api/auth/change-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ currentPin, newPin }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not change PIN.");
      setProfile(p => p ? { ...p, mustChangePin: false } : p);
      setNewPin(""); setCurrentPin("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change PIN. Try again.");
    } finally { setChangingPin(false); }
  }

  async function logout() { await signOut(firebaseAuth); setUser(null); setProfile(null); setError(""); }
  const page: React.CSSProperties = { minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#080b09", color: "#f4f7f4", fontFamily: "Arial,sans-serif" };
  const card: React.CSSProperties = { width: "100%", maxWidth: 420, padding: 28, borderRadius: 20, background: "#111713", border: "1px solid #26352b", boxShadow: "0 24px 80px #0008" };
  const input: React.CSSProperties = { width: "100%", minHeight: 48, padding: "12px 14px", borderRadius: 10, border: "1px solid #35453a", background: "#0b100d", color: "#fff", fontSize: 16, boxSizing: "border-box" };
  const button: React.CSSProperties = { width: "100%", minHeight: 48, border: 0, borderRadius: 10, background: "#a4e6ae", color: "#102016", fontWeight: 700, fontSize: 15, cursor: "pointer" };

  if (loading) return <div style={page}>Checking your Village Kitchen account…</div>;
  if (user && profile?.mustChangePin && profile.role !== "Director") return <div style={page}><form onSubmit={changePin} style={card}>
    <div style={{ color: "#a4e6ae", fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>VILLAGE KITCHEN</div>
    <h1 style={{ fontSize: 25 }}>Change your temporary PIN</h1>
    <p style={{ color: "#aab7ad", lineHeight: 1.5 }}>Choose a private six-digit PIN before entering the staff app.</p>
    <label style={{ display: "block", marginBottom: 14, fontSize: 13 }}>Current temporary PIN<input required inputMode="numeric" type="password" maxLength={6} value={currentPin} onChange={e => setCurrentPin(e.target.value.replace(/\\D/g, "").slice(0, 6))} style={{ ...input, marginTop: 7 }} /></label>
    <label style={{ display: "block", marginBottom: 14, fontSize: 13 }}>New six-digit PIN<input required inputMode="numeric" type="password" maxLength={6} value={newPin} onChange={e => setNewPin(e.target.value.replace(/\\D/g, "").slice(0, 6))} style={{ ...input, marginTop: 7 }} /></label>
    {error && <p role="alert" style={{ color: "#ffaaa4" }}>{error}</p>}
    <button disabled={changingPin} style={button}>{changingPin ? "Saving…" : "Save new PIN"}</button>
    <button type="button" onClick={logout} style={{ ...button, marginTop: 10, background: "#202b23", color: "#fff" }}>Sign out</button>
  </form></div>;

  if (!user || !profile || !allowedRoles.includes(profile.role)) return <div style={page}><form onSubmit={submit} style={card}>
    <div style={{ color: "#a4e6ae", fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>VILLAGE KITCHEN</div>
    <h1 style={{ margin: "12px 0 6px", fontSize: 28 }}>{allowedRoles.includes("Director") ? "Director sign in" : "Staff sign in"}</h1>
    <p style={{ color: "#aab7ad", lineHeight: 1.5, marginBottom: 24 }}>{allowedRoles.includes("Director") ? "Director access is separate and online-only." : "Use your registered email and six-digit PIN. Your role and restaurant are assigned by the Director."}</p>
    <label style={{ display: "block", marginBottom: 14, fontSize: 13 }}>Email address<input required type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} style={{ ...input, marginTop: 7 }} /></label>
    <label style={{ display: "block", marginBottom: 18, fontSize: 13 }}>{allowedRoles.includes("Director") ? "Password" : "6-digit PIN"}<input required type="password" inputMode={allowedRoles.includes("Director") ? "text" : "numeric"} maxLength={allowedRoles.includes("Director") ? undefined : 6} autoComplete="current-password" value={secret} onChange={e => setSecret(allowedRoles.includes("Director") ? e.target.value : e.target.value.replace(/\\D/g, "").slice(0, 6))} style={{ ...input, marginTop: 7 }} /></label>
    {error && <p role="alert" style={{ color: "#ffaaa4", lineHeight: 1.5 }}>{error}</p>}
    <button disabled={busy} type="submit" style={{ ...button, opacity: busy ? 0.65 : 1 }}>{busy ? "Signing in…" : "Sign in"}</button>
  </form></div>;

  return <SessionContext.Provider value={{ user, profile, logout }}>{children}</SessionContext.Provider>;
}
