"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { SessionUser } from "@/lib/types";
import { DEPARTMENTS, getDept } from "@/lib/types";
import { todayKey } from "@/lib/utils";

interface TimerEvent {
  type: "start" | "pause" | "resume";
  ts: string;
}

interface TimerSession {
  id: string;
  department_id: string;
  events: TimerEvent[];
}

function calcLive(events: TimerEvent[], nowMs: number) {
  let workMs = 0;
  let lastWorkStart: number | null = null;
  let lastBreakStart: number | null = null;

  for (const e of events) {
    const t = new Date(e.ts).getTime();
    if (e.type === "start" || e.type === "resume") {
      lastWorkStart = t;
      lastBreakStart = null;
    } else if (e.type === "pause") {
      if (lastWorkStart !== null) { workMs += t - lastWorkStart; lastWorkStart = null; }
      lastBreakStart = t;
    }
  }

  const isPaused = lastBreakStart !== null;
  if (!isPaused && lastWorkStart !== null) workMs += nowMs - lastWorkStart;
  const breakMs = isPaused && lastBreakStart !== null ? nowMs - lastBreakStart : 0;
  return { workMs, breakMs, isPaused };
}

function calcTotalBreakMs(events: TimerEvent[], finishMs: number) {
  let total = 0;
  let lastPause: number | null = null;
  for (const e of events) {
    const t = new Date(e.ts).getTime();
    if (e.type === "pause") lastPause = t;
    else if (e.type === "resume" && lastPause !== null) { total += t - lastPause; lastPause = null; }
  }
  if (lastPause !== null) total += finishMs - lastPause;
  return total;
}

function fmtDuration(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

function fmtBreak(mins: number) {
  if (mins === 0) return "None";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

function fmtHHMM(date: Date) {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
}

const chip: React.CSSProperties = { padding: "8px 14px", borderRadius: 10, border: "2px solid #e5e5e5", background: "#fff", fontSize: 13, fontWeight: 600, color: "#555", cursor: "pointer", fontFamily: "inherit" };
const chipAct: React.CSSProperties = { ...chip, border: "2px solid #e63946", background: "#fff5f5", color: "#e63946" };
const lblStyle: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 };

export default function TimerMode({ user, onDiscard }: { user: SessionUser; onDiscard?: () => void }) {
  const [session, setSession] = useState<TimerSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [dept, setDept] = useState(user.default_dept);
  const [nowMs, setNowMs] = useState(Date.now());
  const [stage, setStage] = useState<"idle" | "active" | "reviewing">("idle");
  const [finishMs, setFinishMs] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [startTimeInput, setStartTimeInput] = useState(() => fmtHHMM(new Date()));
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startTick = useCallback(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = setInterval(() => setNowMs(Date.now()), 1000);
  }, []);

  const stopTick = useCallback(() => {
    if (tickRef.current) { clearInterval(tickRef.current); tickRef.current = null; }
  }, []);

  useEffect(() => {
    fetch("/api/timer")
      .then(r => r.json())
      .then(d => {
        if (d.session) {
          setSession(d.session);
          setDept(d.session.department_id);
          setStage("active");
        }
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (stage === "active") startTick();
    else stopTick();
    return stopTick;
  }, [stage, startTick, stopTick]);

  async function clockIn() {
    setError("");
    const [h, m] = startTimeInput.split(":").map(Number);
    const start = new Date();
    start.setHours(h, m, 0, 0);
    const ts = start.toISOString();
    const res = await fetch("/api/timer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ department_id: dept, ts }),
    });
    if (!res.ok) { setError("Could not clock in. Please try again."); return; }
    const data = await res.json();
    setSession(data.session);
    setStage("active");
  }

  async function toggleBreak() {
    if (!session) return;
    const { isPaused } = calcLive(session.events, nowMs);
    const type = isPaused ? "resume" : "pause";
    const ts = new Date().toISOString();
    const newEvents: TimerEvent[] = [...session.events, { type, ts }];
    setSession(s => s ? { ...s, events: newEvents } : s);
    await fetch("/api/timer/event", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, ts }),
    });
  }

  function finish() {
    setFinishMs(Date.now());
    stopTick();
    setStage("reviewing");
  }

  async function submit() {
    if (!session || finishMs === null) return;
    setSaving(true);
    setError("");

    const start_time = fmtHHMM(new Date(session.events[0].ts));
    const end_time = fmtHHMM(new Date(finishMs));
    const break_mins = Math.round(calcTotalBreakMs(session.events, finishMs) / 60000);

    const res = await fetch("/api/timer/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: todayKey(), start_time, end_time, break_mins, comment }),
    });

    setSaving(false);
    if (!res.ok) {
      const d = await res.json();
      setError(d.error?.includes("already exists") ? "You already have an entry for today." : "Something went wrong. Please try again.");
      return;
    }

    setSession(null);
    setStage("idle");
    setComment("");
    setFinishMs(null);
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }

  async function discard() {
    await fetch("/api/timer", { method: "DELETE" });
    setSession(null);
    setStage("idle");
    setComment("");
    setFinishMs(null);
    setError("");
    onDiscard?.();
  }

  const userDepts = DEPARTMENTS.filter(d => user.departments.includes(d.id));

  if (loading) return <div style={{ padding: 24, textAlign: "center", color: "#bbb" }}>Loading…</div>;

  /* ── Idle ── */
  if (stage === "idle") {
    return (
      <div>
        {saved && (
          <div style={{ background: "#d1fae5", border: "1px solid #6ee7b7", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#065f46", marginBottom: 16, fontWeight: 600 }}>
            ✓ Timesheet submitted — sent for approval
          </div>
        )}
        <div style={lblStyle}>Department</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
          {userDepts.map(d => (
            <button key={d.id} style={dept === d.id ? chipAct : chip} onClick={() => setDept(d.id)}>
              {d.name}
            </button>
          ))}
        </div>

        <div style={lblStyle}>Start time</div>
        <div style={{ marginBottom: 8 }}>
          <input
            type="time"
            value={startTimeInput}
            onChange={e => setStartTimeInput(e.target.value)}
            style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", fontSize: 15, boxSizing: "border-box", background: "#fff", fontFamily: "inherit" }}
          />
        </div>
        <div style={{ fontSize: 12, color: "#bbb", marginBottom: 24 }}>
          Already started work? Set the time you actually began — the timer will count from there.
        </div>
        {error && <div style={{ color: "#ef4444", fontSize: 13, marginBottom: 12 }}>{error}</div>}
        <button
          style={{ width: "100%", padding: "15px 0", borderRadius: 14, border: "none", background: "#212121", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", boxShadow: "0 4px 16px rgba(0,0,0,.15)" }}
          onClick={clockIn}
        >
          Clock In
        </button>
      </div>
    );
  }

  /* ── Active ── */
  if (stage === "active" && session) {
    const { workMs, breakMs, isPaused } = calcLive(session.events, nowMs);
    const breakCount = session.events.filter(e => e.type === "pause").length;

    return (
      <div style={{ textAlign: "center" }}>
        <div style={{ fontSize: 13, color: "#888", marginBottom: 6 }}>{getDept(session.department_id).name}</div>

        <div style={{ fontSize: 58, fontWeight: 200, letterSpacing: -2, color: "#212121", lineHeight: 1, fontVariantNumeric: "tabular-nums", marginBottom: 8 }}>
          {fmtDuration(workMs)}
        </div>

        <div style={{ fontSize: 13, fontWeight: 700, color: isPaused ? "#f59e0b" : "#10b981", marginBottom: 4 }}>
          {isPaused ? "On break" : "Working"}
        </div>

        {isPaused && (
          <div style={{ fontSize: 13, color: "#f59e0b", fontVariantNumeric: "tabular-nums", marginBottom: 4 }}>
            {fmtDuration(breakMs)}
          </div>
        )}

        {breakCount > 0 && (
          <div style={{ fontSize: 12, color: "#bbb", marginBottom: 24 }}>
            {breakCount} break{breakCount !== 1 ? "s" : ""} taken
          </div>
        )}
        {breakCount === 0 && <div style={{ marginBottom: 24 }} />}

        <div style={{ display: "flex", gap: 10 }}>
          <button
            style={{ flex: 1, padding: "14px 0", borderRadius: 12, border: `2px solid ${isPaused ? "#10b981" : "#f59e0b"}`, background: isPaused ? "#ecfdf5" : "#fffbeb", color: isPaused ? "#10b981" : "#d97706", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
            onClick={toggleBreak}
          >
            {isPaused ? "▶  Resume" : "⏸  Break"}
          </button>
          <button
            style={{ flex: 1, padding: "14px 0", borderRadius: 12, border: "none", background: "#e63946", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
            onClick={finish}
          >
            ⏹  Finish
          </button>
        </div>

        <button
          style={{ background: "none", border: "none", color: "#ccc", fontSize: 12, marginTop: 16, cursor: "pointer", display: "block", width: "100%", textAlign: "center", fontFamily: "inherit" }}
          onClick={discard}
        >
          Cancel &amp; switch to manual
        </button>
      </div>
    );
  }

  /* ── Reviewing ── */
  if (stage === "reviewing" && session && finishMs !== null) {
    const start_time = fmtHHMM(new Date(session.events[0].ts));
    const end_time = fmtHHMM(new Date(finishMs));
    const totalBreakMs = calcTotalBreakMs(session.events, finishMs);
    const break_mins = Math.round(totalBreakMs / 60000);
    const workHours = Math.max(0, (finishMs - new Date(session.events[0].ts).getTime() - totalBreakMs) / 3600000);

    return (
      <div>
        <div style={lblStyle}>Review &amp; Submit</div>

        <div style={{ background: "#f9fafb", borderRadius: 12, padding: "4px 16px", marginBottom: 16, border: "1px solid #f0f0f0" }}>
          {[
            { label: "Start", value: start_time },
            { label: "Finish", value: end_time },
            { label: "Break", value: fmtBreak(break_mins) },
          ].map(r => (
            <div key={r.label} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid #f0f0f0", fontSize: 14 }}>
              <span style={{ color: "#888" }}>{r.label}</span>
              <span style={{ fontWeight: 600 }}>{r.value}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 0 8px", fontSize: 17 }}>
            <span style={{ color: "#888" }}>Total hours</span>
            <span style={{ fontWeight: 800, color: "#e63946" }}>{workHours.toFixed(1)}h</span>
          </div>
        </div>

        <input
          style={{ width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", fontSize: 15, boxSizing: "border-box", background: "#fff", fontFamily: "inherit", marginBottom: 16 }}
          placeholder="Job note — e.g. confex, hotthorpe hotel…"
          value={comment}
          onChange={e => setComment(e.target.value)}
        />

        {error && <div style={{ color: "#ef4444", fontSize: 13, marginBottom: 10 }}>{error}</div>}

        <button
          style={{ width: "100%", padding: "15px 0", borderRadius: 14, border: "none", background: "#e63946", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", boxShadow: "0 4px 16px rgba(230,57,70,.25)", marginBottom: 10, opacity: saving ? 0.5 : 1 }}
          onClick={submit}
          disabled={saving}
        >
          {saving ? "Submitting…" : "Submit Timesheet"}
        </button>

        <button
          style={{ width: "100%", padding: "12px 0", borderRadius: 14, border: "1px solid #e5e5e5", background: "#fff", color: "#555", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}
          onClick={() => { setStage("active"); setFinishMs(null); startTick(); }}
        >
          ← Go back
        </button>

        <button
          style={{ background: "none", border: "none", color: "#ccc", fontSize: 12, marginTop: 16, cursor: "pointer", display: "block", width: "100%", textAlign: "center", fontFamily: "inherit" }}
          onClick={discard}
        >
          Discard session
        </button>
      </div>
    );
  }

  return null;
}
