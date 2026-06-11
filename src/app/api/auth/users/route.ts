import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const sb = createAdminClient();
  const { data, error } = await sb
    .from("users")
    .select("id, first_name, last_name")
    .order("first_name")
    .order("last_name");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ users: data ?? [] });
}
