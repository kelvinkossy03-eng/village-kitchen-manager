"use client";

import { FormEvent, ReactNode, useEffect, useState } from "react";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { firebaseAuth, firestore } from "@/lib/firebase";

type Profile = { role?: string; active?: boolean; displayName?: string; branchId?: string };

export default function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => onAuthStateChanged(firebaseAuth, async (nextUser) => {
    setUser(nextUser);
    setProfile(null);
    if (!nextUser) {
      setLoading(false);
      return;
    }
    try {
      const snapshot = await getDoc(doc(firestore, "users", nextUser.uid));
      if (snapshot.exists()) setProfile(snapshot.data() as Profile);
      else setError("Your account is signed in, but its Village Kitchen staff profile has not been created.");
    } catch {
      setError("Could not load your staff profile. Check your internet connection and Firestore rules.");
    } finally {
      setLoading(false);
    }
  }), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
    } catch {
      setError("Sign-in failed. Check your email and password, then try again.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await signOut(firebaseAuth);
    setProfile(null);
    setError("");
  }

  const pageStyle: React.CSSProperties = {
    minHeight: "100vh", display: "grid", placeItems: "center", padding: 24,
    background: "#080b09", color: "#f4f7f4", fontFamily: "Arial, sans-serif"
  };
  const cardStyle: React.CSSProperties = {
    width: "100%", maxWidth: 420, padding: 28, borderRadius: 20,
    background: "#111713", border: "1px solid #26352b", boxShadow: "0 24px 80px #0008"
  };
  const inputStyle: React.CSSProperties = {
    width: "100%", minHeight: 48, padding: "12px 14px", borderRadius: 10,
    border: "1px solid #35453a", background: "#0b100d", color: "#fff", fontSize: 16,
    boxSizing: "border-box"
  };
  const buttonStyle: React.CSSProperties = {
    width: "100%", minHeight: 48, border: 0, borderRadius: 10, background: "#a4e6ae",
    color: "#102016", fontWeight: 700, fontSize: 15, cursor: "pointer"
  };

  if (loading) return <div style={pageStyle}><div>Checking your Village Kitchen account…</div></div>;
  if (!user) return (
    <div style={pageStyle}>
      <form onSubmit={submit} style={cardStyle}>
        <div style={{ color: "#a4e6ae", fontSize: 12, letterSpacing: 2, fontWeight: 700 }}>VILLAGE KITCHEN</div>
        <h1 style={{ margin: "12px 0 6px", fontSize: 28 }}>Director sign in</h1>
        <p style={{ color: "#aab7ad", lineHeight: 1.5, marginBottom: 24 }}>Sign in with the account registered in your Village Kitchen Firebase project.</p>
        <label style={{ display: "block", marginBottom: 14, fontSize: 13 }}>Email address
          <input required type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} style={{ ...inputStyle, marginTop: 7 }} />
        </label>
        <label style={{ display: "block", marginBottom: 18, fontSize: 13 }}>Password
          <input required type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} style={{ ...inputStyle, marginTop: 7 }} />
        </label>
        {error && <p role="alert" style={{ color: "#ffaaa4", lineHeight: 1.5 }}>{error}</p>}
        <button disabled={busy} type="submit" style={{ ...buttonStyle, opacity: busy ? .65 : 1 }}>{busy ? "Signing in…" : "Sign in"}</button>
        <p style={{ color: "#829087", fontSize: 12, lineHeight: 1.5, marginTop: 18 }}>Staff accounts and live restaurant data workflows are not enabled in this build yet.</p>
      </form>
    </div>
  );
  if (!profile || profile.active !== true || profile.role !== "Director") return (
    <div style={pageStyle}>
      <div style={cardStyle}>
        <h1 style={{ marginTop: 0 }}>Account not ready</h1>
        <p style={{ color: "#aab7ad", lineHeight: 1.6 }}>{error || "This account is not an active Director profile. Manager and Waiter workspaces will be enabled after their branch permissions are implemented."}</p>
        <button onClick={logout} style={buttonStyle}>Sign out</button>
      </div>
    </div>
  );
  return <>{children}</>;
}
