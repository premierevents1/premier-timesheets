"use client";

import { useState, useEffect } from "react";
import type { SessionUser } from "@/lib/types";
import { getLeave } from "@/lib/types";
import { todayKey, mondayOfWeek } from "@/lib/utils";

interface Member {
  id: string;
  first_name: string;
  last_name: string;
  role: string;
  default_dept: string;
}

interface Entry {
  id: string;
  user_id: string;
  date: string;
  total_hours: number | null;
  leave_type: string | null;
  status: string;
}

type ViewMode = "week" | "month" | "custom";

function addDays(d: string, n: number) {
  const dt = new Date(d + "T00:00:00");
  dt.setDate(dt.getDate() + n);
  return dt.toISOString().slice(0, 10);
}

function isWeekend(d: string) {
  const day = new Date(d + "T00:00:00").getDay();
  return day === 0 || day === 6;
}

function mondayOfMonth(year: number, month: number) {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  return mondayOfWeek(first);
}

function lastDayOfMonth(year: number, month: number) {
  return new Date(year, month, 0).toISOString().slice(0, 10);
}

function weeksInRange(start: string, end: string): string[][] {
  const weeks: string[][] = [];
  let mon = mondayOfWeek(start);
  while (mon <= end) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(mon, i)));
    mon = addDays(mon, 7);
  }
  return weeks;
}

function shortLeave(lt: string) {
  if (lt.includes("Annual")) return lt.includes("½") ? "½AL" : "AL";
  if (lt.includes("Sick")) return lt.includes("½") ? "½SL" : "SL";
  if (lt.includes("TOIL")) return lt.includes("½") ? "½TO" : "TOIL";
  if (lt.includes("Unpaid")) return lt.includes("½") ? "½UP" : "UP";
  return lt.slice(0, 3);
}

const DAY_LETTERS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

interface DayCellProps {
  date: string;
  entries: Entry[];
  today: string;
  rangeStart: string;
  rangeEnd: string;
}

function DayCell({ date, entries, today, rangeStart, rangeEnd }: DayCellProps) {
  const inRange = date >= rangeStart && date <= rangeEnd;
  const isFuture = date > today;
  const isToday = date === today;
  const weekend = isWeekend(date);
  const dayNum = new Date(date + "T00:00:00").getDate();
  const dayLetter = DAY_LETTERS[new Date(date + "T00:00:00").getDay()];

  let bg = "#fafafa";
  let textCol = "#ccc";
  let indicator = "";

  if (!inRange) {
    bg = "transparent";
    textCol = "#e0e0e0";
  } else if (entries.length > 0) {
    const hasApproved = entries.some(e => e.status === "approved");
    const hasPending = entries.some(e => e.status === "pending");
    if (hasApproved && !hasPending) { bg = "#ecfdf5"; textCol = "#10b981"; }
    else if (hasPending) { bg = "#fffbeb"; textCol = "#d97706"; }
    else { bg = "#fef2f2"; textCol = "#ef4444"; }

    const totalH = entries.reduce((s, e) => s + (Number(e.total_hours) || 0), 0);
    const leave = entries.find(e => e.leave_type)?.leave_type;
    indicator = (leave && entries.length === 1) ? shortLeave(leave) : totalH > 0 ? totalH.toFixed(1) + "h" : "";
  } else if (isFuture) {
    bg = "#fafafa";
    textCol = "#ddd";
  } else if (weekend) {
    bg = "#f5f5f7";
    textCol = "#bbb";
  } else {
    // Past weekday, no entry — missing
    bg = "#fef2f2";
    textCol = "#fca5a5";
  }

  return (
    <div style={{
      borderRadius: 6,
      padding: "4px 2px",
      background: bg,
      textAlign: "center",
      border: isToday ? "2px solid #212121" : "2px solid transparent",
      minHeight: 46,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
    }}>
      <div style={{ fontSize: 8, fontWeight: 700, color: "#bbb", textTransform: "uppercase", lineHeight: 1 }}>{dayLetter}</div>
      <div style={{ fontSize: 11, fontWeight: 600, color: "#999", lineHeight: 1.2 }}>{dayNum}</div>
      <div style={{ fontSize: 9, fontWeight: 700, color: textCol, lineHeight: 1.2, marginTop: 1 }}>
        {indicator || (inRange && !isFuture ? (weekend ? "" : "—") : "")}
      </div>
    </div>
  );
}

interface MemberCardProps {
  member: Member;
  weeks: string[][];
  entryMap: Record<string, Entry[]>;
  today: string;
  rangeStart: string;
  rangeEnd: string;
  viewMode: ViewMode;
}

function MemberCard({ member, weeks, entryMap, today, rangeStart, rangeEnd, viewMode }: MemberCardProps) {
  const allEntries = Object.values(entryMap).flat();
  const totalH = allEntries.reduce((s, e) => s + (Number(e.total_hours) || 0), 0);

  return (
    <div style={{ background: "#fff", borderRadius: 14, padding: 12, marginBottom: 10, border: "1px solid #eee", boxShadow: "0 1px 4px rgba(0,0,0,.04)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 28, height: 28, borderRadius: 8, background: "#212121", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, flexShrink: 0 }}>
            {member.first_name[0]}
          </div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>{member.first_name} {member.last_name}</div>
        </div>
        {viewMode !== "week" && totalH > 0 && (
          <div style={{ fontSize: 13, fontWeight: 800, color: "#e63946" }}>{totalH.toFixed(1)}h</div>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {weeks.map((week, wi) => (
          <div key={wi} style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 3 }}>
            {week.map(day => (
              <DayCell
                key={day}
                date={day}
                entries={entryMap[day] ?? []}
                today={today}
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const togBase: React.CSSProperties = { flex: 1, padding: "8px 0", borderRadius: 8, border: "none", fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };

export default function TeamView({ user: _user }: { user: SessionUser }) {
  const today = todayKey();
  const [viewMode, setViewMode] = useState<ViewMode>("week");

  // Week state
  const [weekStart, setWeekStart] = useState(mondayOfWeek(today));

  // Month state
  const now = new Date(today + "T00:00:00");
  const [monthYear, setMonthYear] = useState(now.getFullYear());
  const [monthNum, setMonthNum] = useState(now.getMonth() + 1);

  // Custom state
  const [customStart, setCustomStart] = useState(today.slice(0, 8) + "01");
  const [customEnd, setCustomEnd] = useState(today);
  const [customLoaded, setCustomLoaded] = useState(false);

  // Data
  const [members, setMembers] = useState<Member[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);

  // Derive range from view mode
  const rangeStart = viewMode === "week"
    ? weekStart
    : viewMode === "month"
    ? `${monthYear}-${String(monthNum).padStart(2, "0")}-01`
    : customStart;

  const rangeEnd = viewMode === "week"
    ? addDays(weekStart, 6)
    : viewMode === "month"
    ? lastDayOfMonth(monthYear, monthNum)
    : customEnd;

  const weeks = weeksInRange(rangeStart, rangeEnd);

  useEffect(() => {
    if (viewMode === "custom" && !customLoaded) return;
    setLoading(true);
    fetch(`/api/team?start=${rangeStart}&end=${rangeEnd}`)
      .then(r => r.json())
      .then(d => { setMembers(d.members ?? []); setEntries(d.entries ?? []); setLoading(false); });
  }, [rangeStart, rangeEnd, viewMode, customLoaded]);

  // Build entry map: member_id -> date -> entries
  const memberEntryMap: Record<string, Record<string, Entry[]>> = {};
  for (const e of entries) {
    if (!memberEntryMap[e.user_id]) memberEntryMap[e.user_id] = {};
    if (!memberEntryMap[e.user_id][e.date]) memberEntryMap[e.user_id][e.date] = [];
    memberEntryMap[e.user_id][e.date].push(e);
  }

  function prevPeriod() {
    if (viewMode === "week") setWeekStart(addDays(weekStart, -7));
    else if (viewMode === "month") {
      if (monthNum === 1) { setMonthYear(y => y - 1); setMonthNum(12); }
      else setMonthNum(m => m - 1);
    }
  }

  function nextPeriod() {
    if (viewMode === "week" && weekStart < mondayOfWeek(today)) setWeekStart(addDays(weekStart, 7));
    else if (viewMode === "month") {
      const nextDate = new Date(monthYear, monthNum, 1);
      if (nextDate <= new Date(today + "T00:00:00")) {
        if (monthNum === 12) { setMonthYear(y => y + 1); setMonthNum(1); }
        else setMonthNum(m => m + 1);
      }
    }
  }

  function periodLabel() {
    if (viewMode === "week") {
      const d = new Date(weekStart + "T00:00:00");
      return "w/c " + d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
    }
    if (viewMode === "month") {
      return new Date(monthYear, monthNum - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
    }
    return "";
  }

  const isAtPresent = viewMode === "week"
    ? weekStart >= mondayOfWeek(today)
    : viewMode === "month"
    ? monthYear === now.getFullYear() && monthNum === now.getMonth() + 1
    : true;

  return (
    <div style={{ padding: 18 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: "#888", textTransform: "uppercase", letterSpacing: 1, marginBottom: 14 }}>Team Overview</div>

      {/* View mode toggle */}
      <div style={{ display: "flex", gap: 6, marginBottom: 14, background: "#f4f4f5", borderRadius: 10, padding: 4 }}>
        {(["week", "month", "custom"] as ViewMode[]).map(m => (
          <button
            key={m}
            style={{ ...togBase, background: viewMode === m ? "#fff" : "transparent", color: viewMode === m ? "#212121" : "#888", boxShadow: viewMode === m ? "0 1px 4px rgba(0,0,0,.1)" : "none", textTransform: "capitalize" }}
            onClick={() => { setViewMode(m); if (m !== "custom") setCustomLoaded(false); }}
          >
            {m}
          </button>
        ))}
      </div>

      {/* Period navigation */}
      {viewMode !== "custom" && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14, background: "#fff", borderRadius: 10, padding: "8px 12px", border: "1px solid #eee" }}>
          <button style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: "#555", lineHeight: 1 }} onClick={prevPeriod}>‹</button>
          <div style={{ fontSize: 13, fontWeight: 600, color: "#333" }}>{periodLabel()}</div>
          <button style={{ background: "none", border: "none", fontSize: 20, cursor: "pointer", color: isAtPresent ? "#ddd" : "#555", lineHeight: 1 }} onClick={nextPeriod} disabled={isAtPresent}>›</button>
        </div>
      )}

      {/* Custom date picker */}
      {viewMode === "custom" && (
        <div style={{ background: "#fff", borderRadius: 10, padding: 12, border: "1px solid #eee", marginBottom: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, color: "#888", marginBottom: 3 }}>From</div>
              <input type="date" max={today} value={customStart} onChange={e => { setCustomStart(e.target.value); setCustomLoaded(false); }}
                style={{ width: "100%", padding: "7px 8px", borderRadius: 8, border: "1px solid #e0e0e0", fontSize: 13, boxSizing: "border-box", fontFamily: "inherit" }} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#888", marginBottom: 3 }}>To</div>
              <input type="date" max={today} value={customEnd} onChange={e => { setCustomEnd(e.target.value); setCustomLoaded(false); }}
                style={{ width: "100%", padding: "7px 8px", borderRadius: 8, border: "1px solid #e0e0e0", fontSize: 13, boxSizing: "border-box", fontFamily: "inherit" }} />
            </div>
          </div>
          <button
            style={{ width: "100%", padding: "9px 0", borderRadius: 8, border: "none", background: "#212121", color: "#fff", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}
            onClick={() => setCustomLoaded(true)}
          >
            Load
          </button>
        </div>
      )}

      {loading && <div style={{ textAlign: "center", color: "#bbb", padding: "40px 0" }}>Loading…</div>}

      {!loading && members.length === 0 && (
        <div style={{ textAlign: "center", color: "#bbb", padding: "40px 0", fontSize: 14 }}>No team members found.</div>
      )}

      {!loading && (viewMode !== "custom" || customLoaded) && members.map(m => (
        <MemberCard
          key={m.id}
          member={m}
          weeks={weeks}
          entryMap={memberEntryMap[m.id] ?? {}}
          today={today}
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          viewMode={viewMode}
        />
      ))}

      {/* Legend */}
      {!loading && members.length > 0 && (
        <div style={{ display: "flex", gap: 10, justifyContent: "center", padding: "8px 0 4px", fontSize: 11, flexWrap: "wrap" }}>
          {[
            { bg: "#ecfdf5", col: "#10b981", label: "Approved" },
            { bg: "#fffbeb", col: "#d97706", label: "Pending" },
            { bg: "#fef2f2", col: "#fca5a5", label: "Missing" },
          ].map(({ bg, col, label }) => (
            <span key={label} style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 3, background: bg, border: `1px solid ${col}` }} />
              <span style={{ color: "#888", fontWeight: 600 }}>{label}</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
