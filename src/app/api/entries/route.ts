import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase-server";
import { calcHours } from "@/lib/utils";

export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const sb = createAdminClient();
  const { searchParams } = new URL(req.url);
  const dateFilter = searchParams.get("date");

  let query = sb
    .from("timesheet_entries")
    .select(`
      *,
      user:users!timesheet_entries_user_id_fkey(name, first_name, last_name),
      approver:users!timesheet_entries_approved_by_fkey(name)
    `)
    .eq("user_id", user.id)
    .order("date", { ascending: false });

  if (dateFilter) query = query.eq("date", dateFilter);

  const { data, error } = await query;

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const entries = (data ?? []).map(flattenEntry);
  return NextResponse.json({ entries });
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const body = await req.json();
  const { date, department_id, start_time, end_time, break_mins, leave_type, comment } = body;

  if (!date || !department_id) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  // Staff may only log against departments they belong to. Admins are exempt.
  const allowedDept =
    user.role === "admin" || (user.departments ?? []).includes(department_id);
  if (!allowedDept) {
    return NextResponse.json(
      { error: "You cannot log time against that department" },
      { status: 403 }
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  if (date > today) {
    return NextResponse.json({ error: "Cannot log future dates" }, { status: 400 });
  }

  const sb = createAdminClient();

  // Check for same-day entries
  const { data: existing } = await sb
    .from("timesheet_entries")
    .select("id, leave_type")
    .eq("user_id", user.id)
    .eq("date", date);

  const count = existing?.length ?? 0;
  if (count >= 2) {
    return NextResponse.json({ error: "Entry already exists for this date" }, { status: 409 });
  }
  if (count === 1) {
    const prev = existing![0];
    const prevIsHalfDay = prev.leave_type?.includes("½") ?? false;
    const newIsHalfDay = leave_type?.includes("½") ?? false;
    const prevIsLeave = !!prev.leave_type;
    const newIsLeave = !!leave_type;
    // Only allow: half-day leave + working hours (either order)
    const ok = (prevIsHalfDay && !newIsLeave) || (!prevIsLeave && newIsHalfDay);
    if (!ok) return NextResponse.json({ error: "Entry already exists for this date" }, { status: 409 });
  }

  const total_hours = leave_type
    ? leave_type.includes("½") ? 3.75 : 7.5
    : calcHours(start_time, end_time, break_mins ?? 0);

  const { data, error } = await sb
    .from("timesheet_entries")
    .insert({
      user_id: user.id,
      date,
      department_id,
      start_time: leave_type ? null : start_time,
      end_time: leave_type ? null : end_time,
      break_mins: leave_type ? 0 : (break_mins ?? 0),
      total_hours,
      leave_type: leave_type ?? null,
      comment: comment ?? "",
      status: "pending",
    })
    .select(`
      *,
      user:users!timesheet_entries_user_id_fkey(name, first_name, last_name),
      approver:users!timesheet_entries_approved_by_fkey(name)
    `)
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ entry: flattenEntry(data) }, { status: 201 });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function flattenEntry(row: any) {
  return {
    ...row,
    user_name: row.user?.name ?? "",
    user_first: row.user?.first_name ?? "",
    user_last: row.user?.last_name ?? "",
    approver_name: row.approver?.name ?? null,
    user: undefined,
    approver: undefined,
  };
}
