import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { CurrentRmsError } from "@/lib/current-rms";
import { buildClientList, parseClientListQuery } from "@/lib/client-list";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const query = parseClientListQuery(searchParams);

  let clients;
  try {
    ({ clients } = await buildClientList(query));
  } catch (e) {
    if (e instanceof CurrentRmsError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }

  const headers = [
    "Client",
    "Type",
    "Job count",
    "First job",
    "Last job",
    "Total value ex tax",
    "Job titles",
  ];

  const rows = clients.map((c) => [
    c.name,
    c.type,
    String(c.jobCount),
    c.firstJob ?? "",
    c.lastJob ?? "",
    // An empty cell, not "0.00", when no job carried a usable value — a zero
    // here would read as a client who spent nothing.
    c.totalValue === null ? "" : c.totalValue.toFixed(2),
    c.jobs.map((j) => j.name).join("; "),
  ]);

  // Same guard as the timesheet export: a cell starting with = + - @ is
  // executed as a formula by Excel/Sheets, and client and job names come
  // from Current RMS rather than from us.
  const sanitize = (value: string): string =>
    /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${sanitize(String(cell)).replace(/"/g, '""')}"`).join(","))
    .join("\n");

  const from = query.from ?? "all";
  const to = query.to ?? "all";

  // BOM so Excel reads the file as UTF-8 and renders £ and accented names.
  return new NextResponse("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="premier_clients_${from}_${to}.csv"`,
    },
  });
}
