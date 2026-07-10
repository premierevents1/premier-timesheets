import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase-server";
import { calcHours } from "@/lib/utils";

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { date, start_time, end_time, break_mins, comment } = await req.json();
  if (!date || !start_time || !end_time) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  const sb = createAdminClient();

  const { data: session } = await sb
    .from("timer_sessions")
    .select("department_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!session) return NextResponse.json({ error: "No active session" }, { status: 404 });

  // Staff may only log against departments they belong to. Admins are exempt.
  const allowedDept =
    user.role === "admin" || (user.departments ?? []).includes(session.department_id);
  if (!allowedDept) {
    return NextResponse.json(
      { error: "You cannot log time against that department" },
      { status: 403 }
    );
  }

  // Same duplicate-entry rules as the manual POST
  const { data: existing } = await sb
    .from("timesheet_entries")
    .select("id, leave_type")
    .eq("user_id", user.id)
    .eq("date", date);

  const count = existing?.length ?? 0;
  if (count >= 2) return NextResponse.json({ error: "Entry already exists for this date" }, { status: 409 });
  if (count === 1) {
    const prev = existing![0];
    const prevIsHalfDay = prev.leave_type?.includes("½") ?? false;
    if (!prevIsHalfDay) return NextResponse.json({ error: "Entry already exists for this date" }, { status: 409 });
  }

  const total_hours = calcHours(start_time, end_time, break_mins ?? 0);

  const { error } = await sb.from("timesheet_entries").insert({
    user_id: user.id,
    date,
    department_id: session.department_id,
    start_time,
    end_time,
    break_mins: break_mins ?? 0,
    total_hours,
    leave_type: null,
    comment: comment ?? "",
    status: "pending",
  });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await sb.from("timer_sessions").delete().eq("user_id", user.id);

  return NextResponse.json({ ok: true }, { status: 201 });
}
