import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase-server";

export async function GET() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const sb = createAdminClient();
  const { data } = await sb
    .from("timer_sessions")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  return NextResponse.json({ session: data ?? null });
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const { department_id, ts } = await req.json();
  if (!department_id || !ts) return NextResponse.json({ error: "Missing fields" }, { status: 400 });

  const sb = createAdminClient();

  const { data: existing } = await sb
    .from("timer_sessions")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (existing) return NextResponse.json({ error: "Active session exists" }, { status: 409 });

  const { data, error } = await sb
    .from("timer_sessions")
    .insert({ user_id: user.id, department_id, events: [{ type: "start", ts }] })
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ session: data }, { status: 201 });
}

export async function DELETE() {
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });

  const sb = createAdminClient();
  await sb.from("timer_sessions").delete().eq("user_id", user.id);
  return NextResponse.json({ ok: true });
}
