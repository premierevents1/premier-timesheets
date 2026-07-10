"use client";

import { useState, useEffect, useCallback } from "react";
import type { SessionUser } from "@/lib/types";
import { getDept } from "@/lib/types";

const secStyle: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 1, marginBottom: 12 };
const avStyle: React.CSSProperties = { width: 34, height: 34, borderRadius: 10, background: "#212121", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700, flexShrink: 0 };

interface TeamMember {
  id: string;
  name: string;
  first_name: string;
  last_name: string;
  email: string;
  role: string;
  default_dept: string;
}

interface Props {
  user: SessionUser;
}

export default function PinMgr({ user: _user }: Props) {
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [resetMap, setResetMap] = useState<Record<string, string>>({});
  const [resetting, setResetting] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [errorId, setErrorId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch("/api/pins/reset");
      if (!res.ok) throw new Error();
      const data = await res.json();
      setTeam(data.users ?? []);
    } catch {
      setLoadError(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function resetPin(member: TeamMember) {
    setResetting(member.id);
    setErrorId(null);
    try {
      const res = await fetch("/api/pins/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId: member.id }),
      });
      if (!res.ok) throw new Error();
      const data = await res.json();
      setResetMap((prev) => ({ ...prev, [member.id]: data.pin }));
      setConfirmingId(null);
    } catch {
      setErrorId(member.id);
    }
    setResetting(null);
  }

  return (
    <div style={{ padding: 18 }}>
      <div style={secStyle}>Team PINs</div>
      <div style={{ fontSize: 13, color: "#888", marginBottom: 16, lineHeight: 1.5 }}>
        Reset a team member&apos;s PIN. Give them the new code verbally.
      </div>

      {loading && (
        <div style={{ textAlign: "center", color: "#bbb", padding: "40px 20px", fontSize: 14 }}>Loading…</div>
      )}

      {!loading && loadError && (
        <div style={{ background: "#fee2e2", border: "1px solid #fca5a5", borderRadius: 10, padding: "12px 14px", fontSize: 13, color: "#b91c1c", textAlign: "center" }}>
          Couldn&apos;t load your team.{" "}
          <button onClick={load} style={{ background: "none", border: "none", color: "#b91c1c", fontWeight: 700, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>Retry</button>
        </div>
      )}

      {!loading && !loadError && team.length === 0 && (
        <div style={{ textAlign: "center", color: "#bbb", padding: "40px 20px", fontSize: 14 }}>No team members found.</div>
      )}

      {team.map((member) => (
        <div
          key={member.id}
          style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderBottom: "1px solid #f0f0f2" }}
        >
          <div style={avStyle}>{member.first_name[0]}</div>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{member.first_name} {member.last_name}</div>
            <div style={{ fontSize: 12, color: "#999" }}>{getDept(member.default_dept).name}</div>
            {resetMap[member.id] && (
              <div style={{ fontSize: 13, color: "#10b981", marginTop: 4 }}>
                New PIN: <strong style={{ letterSpacing: 2 }}>{resetMap[member.id]}</strong>
              </div>
            )}
            {errorId === member.id && (
              <div style={{ fontSize: 12, color: "#ef4444", marginTop: 4 }}>
                Couldn&apos;t reset PIN. Please try again.
              </div>
            )}
          </div>
          {confirmingId === member.id ? (
            <div style={{ display: "flex", gap: 6 }}>
              <button
                style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "#ef4444", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", opacity: resetting === member.id ? 0.5 : 1 }}
                onClick={() => resetPin(member)}
                disabled={resetting === member.id}
              >
                {resetting === member.id ? "Resetting…" : "Confirm"}
              </button>
              <button
                style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #e0e0e0", background: "#fff", color: "#555", fontSize: 12, cursor: "pointer", fontFamily: "inherit" }}
                onClick={() => setConfirmingId(null)}
                disabled={resetting === member.id}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              style={{
                padding: "6px 14px",
                borderRadius: 8,
                border: "1px solid #ddd",
                background: "#fff",
                fontSize: 12,
                fontWeight: 600,
                color: "#555",
                cursor: "pointer",
                fontFamily: "inherit",
              }}
              onClick={() => { setConfirmingId(member.id); setErrorId(null); }}
            >
              Reset PIN
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
