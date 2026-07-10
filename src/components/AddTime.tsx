"use client";

import { useState, useEffect, useRef } from "react";
import type { SessionUser, TimesheetEntry } from "@/lib/types";
import { DEPARTMENTS, LEAVE_TYPES, getDept } from "@/lib/types";
import { todayKey, yesterdayKey, formatDate, calcHours, fmtTime } from "@/lib/utils";
import TimerMode from "./TimerMode";

const lblStyle: React.CSSProperties = { fontSize: 12, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 0.8, marginBottom: 6 };
const inputStyle: React.CSSProperties = { width: "100%", padding: "10px 12px", borderRadius: 10, border: "1px solid #ddd", fontSize: 15, boxSizing: "border-box", background: "#fff", fontFamily: "inherit" };
const chip: React.CSSProperties = { padding: "8px 14px", borderRadius: 10, border: "2px solid #e5e5e5", background: "#fff", fontSize: 13, fontWeight: 600, color: "#555", cursor: "pointer", fontFamily: "inherit" };
const chipAct: React.CSSProperties = { padding: "8px 14px", borderRadius: 10, border: "2px solid #e63946", background: "#fff5f5", fontSize: 13, fontWeight: 600, color: "#e63946", cursor: "pointer", fontFamily: "inherit" };
const togBase: React.CSSProperties = { flex: 1, padding: "11px 0", borderRadius: 10, border: "2px solid #e5e5e5", background: "#fff", fontSize: 13, fontWeight: 600, color: "#888", cursor: "pointer", textAlign: "center", fontFamily: "inherit" };
const btnStyle: React.CSSProperties = { width: "100%", padding: "15px 0", borderRadius: 14, border: "none", background: "#e63946", color: "#fff", fontSize: 16, fontWeight: 700, cursor: "pointer", boxShadow: "0 4px 16px rgba(230,57,70,.25)", fontFamily: "inherit" };

interface Props {
  user: SessionUser;
  editEntry?: TimesheetEntry;
  onDone?: () => void;
}

export default function AddTime({ user, editEntry, onDone }: Props) {
  const [mode, setMode] = useState<"timer" | "manual">("manual");
  const today = todayKey();
  const yest = yesterdayKey();

  const initDept = editEntry?.department_id ?? user.default_dept;
  const defDept = getDept(initDept);

  const [date, setDate] = useState(editEntry?.date ?? today);
  const [type, setType] = useState<"work" | "leave">(editEntry?.leave_type ? "leave" : "work");
  const [leaveId, setLeaveId] = useState(() => {
    if (!editEntry?.leave_type) return "annual";
    return LEAVE_TYPES.find((l) => l.label === editEntry.leave_type)?.id ?? "annual";
  });
  const [dept, setDept] = useState(initDept);
  const [start, setStart] = useState(editEntry?.start_time ?? defDept.default_start);
  const [end, setEnd] = useState(editEntry?.end_time ?? defDept.default_end);
  const [brk, setBrk] = useState(String(editEntry?.break_mins ?? defDept.default_break));
  const [cmt, setCmt] = useState(editEntry?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dupError, setDupError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [existingForDate, setExistingForDate] = useState<TimesheetEntry[]>([]);
  const [lastEntry, setLastEntry] = useState<TimesheetEntry | null>(null);
  const fetchRef = useRef(0);

  // Grab the user's most recent working entry so they can repeat it in one tap.
  useEffect(() => {
    if (editEntry) return;
    fetch("/api/entries")
      .then((r) => r.json())
      .then((data: { entries?: TimesheetEntry[] }) => {
        const last = (data.entries ?? []).find(
          (e) => !e.leave_type && e.start_time && e.end_time
        );
        setLastEntry(last ?? null);
      })
      .catch(() => {});
  }, [editEntry]);

  function repeatLast() {
    if (!lastEntry) return;
    setType("work");
    if (user.departments.includes(lastEntry.department_id)) setDept(lastEntry.department_id);
    if (lastEntry.start_time) setStart(lastEntry.start_time.slice(0, 5));
    if (lastEntry.end_time) setEnd(lastEntry.end_time.slice(0, 5));
    setBrk(String(lastEntry.break_mins ?? 0));
    setCmt(lastEntry.comment ?? "");
  }

  // Check for existing entries on this date (not when editing)
  useEffect(() => {
    if (editEntry || !date) return;
    const id = ++fetchRef.current;
    fetch(`/api/entries?date=${date}`)
      .then(r => r.json())
      .then(data => { if (fetchRef.current === id) setExistingForDate(data.entries ?? []); })
      .catch(() => {});
  }, [date, editEntry]);

  const halfDayEntry = existingForDate.find(e => e.leave_type?.includes("½"));
  const workingEntry = existingForDate.find(e => !e.leave_type);
  const blockedEntry = existingForDate.find(e => e.leave_type && !e.leave_type.includes("½"));
  const isBlocked = existingForDate.length >= 2 || !!blockedEntry;

  // Lock the entry type when there's already a half-day pairing
  const forcedType: "work" | "leave" | null = halfDayEntry ? "work" : workingEntry ? "leave" : null;
  const effectiveType = forcedType ?? type;

  const isFuture = date > today;
  const hrs = calcHours(start, end, parseInt(brk) || 0);
  const userDepts = DEPARTMENTS.filter((d) => user.departments.includes(d.id));

  function changeDept(newDept: string) {
    setDept(newDept);
    if (!editEntry) {
      const d = getDept(newDept);
      setStart(d.default_start);
      setEnd(d.default_end);
      setBrk(String(d.default_break));
    }
  }

  // Reset errors and existing state when date changes
  useEffect(() => { setDupError(false); setSaveError(false); setExistingForDate([]); }, [date]);

  async function refreshExisting() {
    const res = await fetch(`/api/entries?date=${date}`);
    if (res.ok) {
      const data = await res.json();
      setExistingForDate(data.entries ?? []);
    }
  }

  async function save() {
    if (isFuture || saving) return;
    setSaving(true);
    setDupError(false);
    setSaveError(false);

    const body = {
      department_id: dept,
      start_time: effectiveType === "work" ? start : null,
      end_time: effectiveType === "work" ? end : null,
      break_mins: effectiveType === "work" ? parseInt(brk) || 0 : 0,
      leave_type: effectiveType === "leave" ? (LEAVE_TYPES.find((l) => l.id === leaveId)?.label ?? null) : null,
      comment: cmt.trim(),
      ...(!editEntry ? { date } : {}),
    };

    const url = editEntry ? `/api/entries/${editEntry.id}` : "/api/entries";
    const method = editEntry ? "PATCH" : "POST";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    setSaving(false);

    if (res.status === 409) {
      setDupError(true);
      return;
    }

    if (!res.ok) {
      setSaveError(true);
      return;
    }

    setSaved(true);
    setCmt("");
    await refreshExisting();
    if (onDone) {
      setTimeout(onDone, 1200);
    } else {
      setTimeout(() => setSaved(false), 2500);
    }
  }

  return (
    <div style={{ padding: 18 }}>
      {/* Timer / Manual toggle — only shown when not editing an existing entry */}
      {!editEntry && (
        <div style={{ display: "flex", gap: 8, marginBottom: 20 }}>
          <button
            style={{ flex: 1, padding: "10px 0", borderRadius: 10, border: `2px solid ${mode === "manual" ? "#212121" : "#e5e5e5"}`, background: mode === "manual" ? "#212121" : "#fff", color: mode === "manual" ? "#fff" : "#888", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
            onClick={() => setMode("manual")}
          >
            ✎ Manual
          </button>
          <button
            style={{ flex: 1, padding: "10px 0", borderRadius: 10, border: `2px solid ${mode === "timer" ? "#212121" : "#e5e5e5"}`, background: mode === "timer" ? "#212121" : "#fff", color: mode === "timer" ? "#fff" : "#888", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
            onClick={() => setMode("timer")}
          >
            ⏱ Timer
          </button>
        </div>
      )}

      {!editEntry && mode === "timer" && <TimerMode user={user} onDiscard={() => setMode("manual")} />}

      {(editEntry || mode === "manual") && <>
      {editEntry && (
        <div style={{ fontSize: 15, fontWeight: 700, color: "#e63946", marginBottom: 6 }}>
          Editing: {formatDate(editEntry.date)}
        </div>
      )}
      {editEntry && editEntry.status !== "pending" && (
        <div style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#92400e", marginBottom: 14 }}>
          This entry was {editEntry.status}. Saving changes will send it back for approval.
        </div>
      )}

      {/* Date picker */}
      {!editEntry && (
        <div>
          <div style={lblStyle}>Date</div>
          <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
            <button style={date === today ? chipAct : chip} onClick={() => setDate(today)}>Today</button>
            <button style={date === yest ? chipAct : chip} onClick={() => setDate(yest)}>Yesterday</button>
            <input
              type="date"
              max={today}
              style={{
                ...chip,
                borderColor: (date !== today && date !== yest && !isFuture) ? "#e63946" : "#e5e5e5",
                color: (date !== today && date !== yest && !isFuture) ? "#e63946" : "#555",
                background: (date !== today && date !== yest && !isFuture) ? "#fff5f5" : "#fff",
              }}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
        </div>
      )}

      {isFuture && (
        <div style={{ background: "#fee2e2", border: "1px solid #fca5a5", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#b91c1c", marginBottom: 16 }}>
          You can&apos;t add a timesheet for a future date.
        </div>
      )}
      {(dupError || isBlocked) && (
        <div style={{ background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#92400e", marginBottom: 16 }}>
          You already have an entry for {formatDate(date)}.
        </div>
      )}
      {saveError && (
        <div style={{ background: "#fee2e2", border: "1px solid #fca5a5", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#b91c1c", marginBottom: 16 }}>
          Something went wrong saving your entry. Please try again.
        </div>
      )}

      {halfDayEntry && !isBlocked && (
        <div style={{ background: "#eef2ff", border: "1px solid #c7d2fe", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#4338ca", marginBottom: 16 }}>
          You have <strong>{halfDayEntry.leave_type}</strong> for this date — add your working hours below.
        </div>
      )}

      {workingEntry && !isBlocked && (
        <div style={{ background: "#eef2ff", border: "1px solid #c7d2fe", borderRadius: 10, padding: "10px 14px", fontSize: 13, color: "#4338ca", marginBottom: 16 }}>
          You have working hours for this date — add your half-day leave below.
        </div>
      )}

      {/* Working / Leave toggle — hidden when type is forced by existing entry */}
      {!forcedType && (
        <div style={{ display: "flex", gap: 8, marginBottom: 18 }}>
          <button
            style={type === "work" ? { ...togBase, borderColor: "#10b981", color: "#10b981", background: "#ecfdf5" } : togBase}
            onClick={() => setType("work")}
          >
            Working
          </button>
          <button
            style={type === "leave" ? { ...togBase, borderColor: "#6366f1", color: "#6366f1", background: "#eef2ff" } : togBase}
            onClick={() => setType("leave")}
          >
            Leave / TOIL
          </button>
        </div>
      )}

      {!isBlocked && effectiveType === "leave" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 18 }}>
          {LEAVE_TYPES.filter(lt => !workingEntry || lt.id.endsWith("-half")).map((lt) => {
            const sel = leaveId === lt.id;
            return (
              <button
                key={lt.id}
                style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", borderRadius: 12, border: `2px solid ${sel ? lt.color : "#e5e5e5"}`, background: sel ? lt.color + "18" : "#fff", cursor: "pointer", fontFamily: "inherit" }}
                onClick={() => setLeaveId(lt.id)}
              >
                <span style={{ fontSize: 22 }}>{lt.icon}</span>
                <span style={{ fontWeight: 600, fontSize: 13, color: sel ? lt.color : "#555" }}>{lt.label}</span>
              </button>
            );
          })}
        </div>
      ) : !isBlocked && effectiveType === "work" ? (
        <div>
          {!editEntry && lastEntry && (
            <button
              onClick={repeatLast}
              style={{ ...chip, width: "100%", marginBottom: 14, borderStyle: "dashed", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
            >
              ↻ Repeat last: {fmtTime(lastEntry.start_time)}–{fmtTime(lastEntry.end_time)}
              {lastEntry.comment ? ` · ${lastEntry.comment}` : ""}
            </button>
          )}
          <div style={lblStyle}>Department</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
            {userDepts.map((d) => (
              <button key={d.id} style={dept === d.id ? chipAct : chip} onClick={() => changeDept(d.id)}>
                {d.name}
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
            <div style={{ flex: 1 }}>
              <div style={lblStyle}>Start</div>
              <input type="time" style={inputStyle} value={start} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div style={{ flex: 1 }}>
              <div style={lblStyle}>End</div>
              <input type="time" style={inputStyle} value={end} onChange={(e) => setEnd(e.target.value)} />
            </div>
            <div style={{ flex: 0.7 }}>
              <div style={lblStyle}>Break</div>
              <select
                style={inputStyle}
                value={["0", "15", "30", "45", "60", "90", "120", "180", "240"].includes(brk) ? brk : "custom"}
                onChange={(e) => setBrk(e.target.value === "custom" ? "" : e.target.value)}
              >
                <option value="0">None</option>
                <option value="15">15m</option>
                <option value="30">30m</option>
                <option value="45">45m</option>
                <option value="60">1hr</option>
                <option value="90">1hr 30m</option>
                <option value="120">2hr</option>
                <option value="180">3hr</option>
                <option value="240">4hr</option>
                <option value="custom">Custom…</option>
              </select>
            </div>
          </div>

          {!["0", "15", "30", "45", "60", "90", "120", "180", "240"].includes(brk) && (
            <div style={{ marginBottom: 12 }}>
              <div style={lblStyle}>Break (minutes)</div>
              <input
                type="number"
                min={0}
                style={inputStyle}
                placeholder="e.g. 20"
                value={brk}
                onChange={(e) => setBrk(e.target.value)}
              />
            </div>
          )}

          <div style={{ textAlign: "center", padding: "8px 0 16px" }}>
            <span style={{ fontSize: 32, fontWeight: 200, color: "#212121" }}>{hrs.toFixed(1)}</span>
            <span style={{ fontSize: 15, color: "#888" }}> hours</span>
          </div>

          <input
            style={{ ...inputStyle, marginBottom: 18 }}
            placeholder="Job note — e.g. confex, hotthorpe hotel…"
            value={cmt}
            onChange={(e) => setCmt(e.target.value)}
          />
        </div>
      ) : null}

      {!isBlocked && <button
        style={{ ...btnStyle, opacity: isFuture || saving ? 0.45 : 1 }}
        onClick={save}
        disabled={isFuture || saving}
      >
        {saved ? "✓ Saved!" : saving ? "Saving…" : editEntry ? "Update Timesheet" : "Submit Timesheet"}
      </button>}

      {saved && !editEntry && (
        <div style={{ textAlign: "center", fontSize: 13, color: "#10b981", fontWeight: 600, marginTop: 10 }}>
          Sent for approval
        </div>
      )}

      {editEntry && !saved && (
        <button
          style={{ background: "none", border: "none", color: "#888", fontSize: 13, marginTop: 12, cursor: "pointer", display: "block", width: "100%", textAlign: "center", fontFamily: "inherit" }}
          onClick={onDone}
        >
          Cancel
        </button>
      )}
      </>}
    </div>
  );
}
