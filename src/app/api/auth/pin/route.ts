import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { createSession, sessionCookieOptions } from "@/lib/auth";
import type { SessionUser } from "@/lib/types";

export async function POST(req: NextRequest) {
  const { userId, pin } = await req.json();

  if (!userId || !pin || !/^\d{4}$/.test(pin)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const sb = createAdminClient();

  const { data, error } = await sb.rpc("authenticate_pin", {
    target_user_id: userId,
    input_pin: pin,
  });

  if (error || !data || data.length === 0) {
    return NextResponse.json({ error: "PIN not recognised" }, { status: 401 });
  }

  const row = data[0];
  const departments = Array.isArray(row.departments) ? row.departments : [];

  const sessionUser: SessionUser = {
    id: row.id,
    name: row.name,
    first_name: row.first_name,
    last_name: row.last_name,
    role: row.role,
    default_dept: row.default_dept,
    manager_id: row.manager_id,
    departments,
  };

  const token = await createSession(sessionUser);
  const res = NextResponse.json({ user: sessionUser });
  res.cookies.set(sessionCookieOptions(token));
  return res;
}
