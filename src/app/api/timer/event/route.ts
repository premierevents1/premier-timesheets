import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { type, ts } = await req.json();
  if (!type || !ts) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

  const sb = createAdminClient();

  const { data: session } = await sb
    .from("timer_sessions")
    .select("events")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!session) return NextResponse.json({ error: "No active session" }, { status: 404 });

  const events = [...(session.events ?? []), { type, ts }];

  const { error } = await sb
    .from("timer_sessions")
    .update({ events })
    .eq("user_id", user.id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
