import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase-server";
import { getDept, leaveHours } from "@/lib/types";
import { fmtTime, minsToHHMM } from "@/lib/utils";

export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const sb = createAdminClient();

  let query = sb
    .from("timesheet_entries")
    .select(`
      *,
      user:users!timesheet_entries_user_id_fkey(name, first_name, last_name),
      approver:users!timesheet_entries_approved_by_fkey(name)
    `)
    .eq("status", "approved")
    .order("date", { ascending: true });

  if (from) query = query.gte("date", from);
  if (to) query = query.lte("date", to);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Sort alphabetically by employee name, then chronologically within each person
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sorted = (data ?? []).sort((a: any, b: any) => {
    const nameA = `${a.user?.first_name ?? ""} ${a.user?.last_name ?? ""}`;
    const nameB = `${b.user?.first_name ?? ""} ${b.user?.last_name ?? ""}`;
    return nameA.localeCompare(nameB) || (a.date > b.date ? 1 : -1);
  });

  const headers = [
    "Employee Export Code",
    "Employee Name",
    "Date",
    "Start",
    "End",
    "Mealbreak",
    "Total Hours",
    "Total Cost",
    "Employee Comment",
    "Area Export Code",
    "Area Name",
    "Location Code",
    "Location Name",
    "Leave",
    "Manager's Comment",
    "Firstname",
    "Lastname",
  ];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows = sorted.map((e: any) => {
    const dept = getDept(e.department_id);
    const hrs = e.leave_type
      ? leaveHours(e.leave_type).toFixed(2)
      : (e.total_hours ?? 0).toFixed(2);

    return [
      "",
      e.user?.name ?? "",
      e.date,
      fmtTime(e.start_time),
      fmtTime(e.end_time),
      minsToHHMM(e.break_mins ?? 0),
      hrs,
      "0",
      e.comment ?? "",
      dept.export_code,
      dept.name,
      dept.export_code,
      dept.location,
      e.leave_type ?? "",
      e.approver?.name ? `Approved by ${e.approver.name}` : "",
      e.user?.first_name ?? "",
      e.user?.last_name ?? "",
    ];
  });

  // Guard against CSV/spreadsheet formula injection: a cell that starts with
  // = + - @ (or a leading tab/CR) is treated as a formula by Excel/Sheets and
  // would execute on open. User-controlled fields (e.g. comments) flow into
  // this file, so prefix any such cell with a single quote to neutralise it.
  const sanitize = (value: string): string =>
    /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;

  const csv = [headers, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${sanitize(String(cell)).replace(/"/g, '""')}"`)
        .join(",")
    )
    .join("\n");

  const filename = `timesheets_${from ?? "all"}_${to ?? "all"}.csv`;

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
