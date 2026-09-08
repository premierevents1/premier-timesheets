import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { CurrentRmsError } from "@/lib/current-rms";
import { buildClientList, parseClientListQuery } from "@/lib/client-list";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const UNRESOLVED_LIMIT = 200;

export async function GET(req: NextRequest) {
  const user = await getSession();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const query = parseClientListQuery(new URL(req.url).searchParams);

  try {
    const { clients, unresolved, diagnostics } = await buildClientList(query);

    // Per-job detail stays out of the response — it can run to thousands of
    // rows and is only needed for the CSV, which is built server-side.
    const rows = clients.map(({ jobs, ...row }) => {
      void jobs;
      return row;
    });

    return NextResponse.json({
      clients: rows,
      totals: {
        clients: rows.length,
        jobs: rows.reduce((sum, c) => sum + c.jobCount, 0),
        unresolved: unresolved.length,
      },
      unresolved: unresolved.slice(0, UNRESOLVED_LIMIT),
      unresolvedTruncated: unresolved.length > UNRESOLVED_LIMIT,
      diagnostics,
    });
  } catch (e) {
    if (e instanceof CurrentRmsError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }
}
