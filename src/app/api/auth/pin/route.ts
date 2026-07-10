import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";
import { createSession, sessionCookieOptions } from "@/lib/auth";
import type { SessionUser } from "@/lib/types";

// Brute-force protection: after MAX_ATTEMPTS consecutive wrong PINs for a user,
// lock that user out for LOCKOUT_MINUTES. State lives on the users table so it
// holds across serverless instances.
const MAX_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

export async function POST(req: NextRequest) {
  const { userId, pin } = await req.json();

  if (!userId || !pin || !/^\d{4}$/.test(pin)) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const sb = createAdminClient();

  // Is this user currently locked out?
  const { data: lockRow } = await sb
    .from("users")
    .select("pin_attempts, pin_locked_until")
    .eq("id", userId)
    .single();

  const now = Date.now();
  const lockedUntil = lockRow?.pin_locked_until
    ? new Date(lockRow.pin_locked_until).getTime()
    : 0;
  if (lockedUntil > now) {
    const mins = Math.ceil((lockedUntil - now) / 60000);
    return NextResponse.json(
      { error: `Too many attempts. Try again in ${mins} minute${mins === 1 ? "" : "s"}.` },
      { status: 429 }
    );
  }

  const { data, error } = await sb.rpc("authenticate_pin", {
    target_user_id: userId,
    input_pin: pin,
  });

  if (error || !data || data.length === 0) {
    // Record the failed attempt; lock the account once the threshold is hit.
    const attempts = (lockRow?.pin_attempts ?? 0) + 1;
    if (attempts >= MAX_ATTEMPTS) {
      await sb
        .from("users")
        .update({
          pin_attempts: 0,
          pin_locked_until: new Date(now + LOCKOUT_MINUTES * 60000).toISOString(),
        })
        .eq("id", userId);
      return NextResponse.json(
        { error: `Too many attempts. Try again in ${LOCKOUT_MINUTES} minutes.` },
        { status: 429 }
      );
    }
    await sb.from("users").update({ pin_attempts: attempts }).eq("id", userId);
    return NextResponse.json({ error: "PIN not recognised" }, { status: 401 });
  }

  const row = data[0];

  // Successful login — clear any accumulated failed attempts.
  await sb
    .from("users")
    .update({ pin_attempts: 0, pin_locked_until: null })
    .eq("id", row.id);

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
