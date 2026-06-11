import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase-server";

export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (user.role === "staff") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const start = searchParams.get("start");
  const end = searchParams.get("end");
  if (!start || !end) return NextResponse.json({ error: "Missing date range" }, { status: 400 });

  const sb = createAdminClient();

  let membersQuery = sb
    .from("users")
    .select("id, first_name, last_name, role, default_dept")
    .order("first_name")
    .order("last_name");

  if (user.role !== "admin") {
    membersQuery = membersQuery.eq("manager_id", user.id);
  }

  const { data: members, error: membersErr } = await membersQuery;
  if (membersErr) return NextResponse.json({ error: membersErr.message }, { status: 500 });

  const memberIds = (members ?? []).map(m => m.id);
  if (memberIds.length === 0) return NextResponse.json({ members: [], entries: [] });

  let entriesQuery = sb
    .from("timesheet_entries")
    .select("id, user_id, date, start_time, end_time, total_hours, leave_type, status, department_id")
    .gte("date", start)
    .lte("date", end)
    .order("date");

  if (user.role !== "admin") {
    entriesQuery = entriesQuery.in("user_id", memberIds);
  }

  const { data: entries, error: entriesErr } = await entriesQuery;
  if (entriesErr) return NextResponse.json({ error: entriesErr.message }, { status: 500 });

  return NextResponse.json({ members: members ?? [], entries: entries ?? [] });
}
