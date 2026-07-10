"use client";

import { useState, useEffect, useCallback } from "react";
import type { SessionUser } from "@/lib/types";

interface Props {
  onLogin: (user: SessionUser) => void;
}

interface UserEntry {
  id: string;
  first_name: string;
  last_name: string;
}

const keyStyle: React.CSSProperties = {
  height: 56,
  borderRadius: 14,
  border: "none",
  background: "#f4f4f5",
  fontSize: 22,
  fontWeight: 500,
  color: "#212121",
  cursor: "pointer",
};

export default function PinLogin({ onLogin }: Props) {
  const [users, setUsers] = useState<UserEntry[]>([]);
  const [selected, setSelected] = useState<UserEntry | null>(null);
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [errorMsg, setErrorMsg] = useState("PIN not recognised");
  const [shake, setShake] = useState(false);
  const [loading, setLoading] = useState(false);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState(false);
  const [forgotState, setForgotState] = useState<"idle" | "sending" | "sent">("idle");

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    setUsersError(false);
    try {
      const r = await fetch("/api/auth/users");
      if (!r.ok) throw new Error();
      const d = await r.json();
      setUsers(d.users ?? []);
    } catch {
      setUsersError(true);
    }
    setUsersLoading(false);
  }, []);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  async function attempt(p: string) {
    if (!selected) return;
    setLoading(true);
    let ok = false;
    let msg = "PIN not recognised";
    try {
      const res = await fetch("/api/auth/pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: selected.id, pin: p }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        ok = true;
        onLogin(data.user);
      } else if (data?.error) {
        msg = data.error; // e.g. lockout message from the server
      }
    } catch {
      msg = "Couldn't reach the server. Try again.";
    }
    setLoading(false);
    if (ok) return;

    setErrorMsg(msg);
    setError(true);
    setShake(true);
    setTimeout(() => {
      setPin("");
      setError(false);
      setShake(false);
    }, 600);
  }

  async function requestReset() {
    if (!selected) return;
    setForgotState("sending");
    try {
      await fetch("/api/forgot-pin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: selected.id }),
      });
    } catch {
      /* endpoint always reports success; ignore network errors */
    }
    setForgotState("sent");
  }

  function press(n: string) {
    if (loading || pin.length >= 4) return;
    const next = pin + n;
    setPin(next);
    setError(false);
    if (next.length === 4) attempt(next);
  }

  function del() {
    setPin(p => p.slice(0, -1));
    setError(false);
  }

  const keys = [1, 2, 3, 4, 5, 6, 7, 8, 9, "blank", 0, "del"] as const;

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#212121", padding: 16 }}>
      <div style={{ background: "#fff", borderRadius: 24, padding: "32px 28px", width: "100%", maxWidth: 360, boxShadow: "0 24px 80px rgba(0,0,0,.35)" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginBottom: 24 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="Premier Events" style={{ height: 48, marginBottom: 12 }} />
          <div style={{ fontSize: 18, fontWeight: 700, color: "#212121" }}>Timesheets</div>
        </div>

        {!selected ? (
          <>
            <div style={{ fontSize: 13, color: "#888", textAlign: "center", marginBottom: 16 }}>Who are you?</div>
            {usersLoading && (
              <div style={{ textAlign: "center", color: "#bbb", padding: "24px 0", fontSize: 14 }}>Loading…</div>
            )}
            {!usersLoading && usersError && (
              <div style={{ textAlign: "center", color: "#b91c1c", fontSize: 13, padding: "16px 0" }}>
                Couldn&apos;t load the staff list.{" "}
                <button onClick={loadUsers} style={{ background: "none", border: "none", color: "#e63946", fontWeight: 700, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>Retry</button>
              </div>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 340, overflowY: "auto" }}>
              {users.map(u => (
                <button
                  key={u.id}
                  onClick={() => { setSelected(u); setPin(""); setError(false); }}
                  style={{
                    padding: "13px 16px",
                    borderRadius: 12,
                    border: "1px solid #e5e5e5",
                    background: "#fafafa",
                    fontSize: 15,
                    fontWeight: 600,
                    color: "#212121",
                    cursor: "pointer",
                    textAlign: "left",
                    fontFamily: "inherit",
                  }}
                >
                  {u.first_name} {u.last_name}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
              <button
                onClick={() => { setSelected(null); setPin(""); setError(false); }}
                style={{ background: "none", border: "none", color: "#aaa", fontSize: 20, cursor: "pointer", lineHeight: 1, padding: "0 4px" }}
              >
                ←
              </button>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#212121" }}>
                {selected.first_name} {selected.last_name}
              </div>
            </div>

            <div style={{ fontSize: 13, color: "#888", textAlign: "center", marginBottom: 16 }}>Enter your 4-digit PIN</div>

            <div
              className={shake ? "pin-shake" : ""}
              style={{ display: "flex", justifyContent: "center", gap: 16, marginBottom: 8 }}
            >
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  style={{
                    width: 18,
                    height: 18,
                    borderRadius: 9,
                    border: `2px solid ${error ? "#ef4444" : i < pin.length ? "#e63946" : "#ccc"}`,
                    background: i < pin.length ? (error ? "#ef4444" : "#e63946") : "transparent",
                    transition: "all .15s",
                    transform: i < pin.length ? "scale(1.15)" : "scale(1)",
                  }}
                />
              ))}
            </div>

            <div style={{ textAlign: "center", minHeight: 20, fontSize: 13, fontWeight: 600, color: "#ef4444" }}>
              {error ? errorMsg : ""}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, maxWidth: 260, margin: "8px auto 0" }}>
              {keys.map((k, i) => {
                if (k === "blank") return <div key={i} />;
                if (k === "del") return (
                  <button key={i} style={keyStyle} onClick={del} disabled={loading} aria-label="Delete last digit">←</button>
                );
                return (
                  <button key={i} style={{ ...keyStyle, opacity: loading ? 0.5 : 1 }} onClick={() => press(String(k))} disabled={loading} aria-label={`Digit ${k}`}>
                    {k}
                  </button>
                );
              })}
            </div>

            <div style={{ textAlign: "center", fontSize: 13, color: "#aaa", marginTop: 24 }}>
              {forgotState === "sent" ? (
                <span style={{ color: "#10b981", fontWeight: 600 }}>
                  Your manager has been notified — they can reset your PIN.
                </span>
              ) : (
                <>
                  Forgotten your PIN?{" "}
                  <button
                    onClick={requestReset}
                    disabled={forgotState === "sending"}
                    style={{ background: "none", border: "none", color: "#e63946", fontWeight: 700, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 13, padding: 0 }}
                  >
                    {forgotState === "sending" ? "Notifying…" : "Notify my manager"}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
