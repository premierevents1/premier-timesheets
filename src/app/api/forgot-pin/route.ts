import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-server";

export async function POST(req: NextRequest) {
  const { email, userId } = await req.json();

  if (!userId && (!email || !email.includes("@"))) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const sb = createAdminClient();

  // Look up by userId (from the login screen) or email (from a typed address).
  const lookup = sb
    .from("users")
    .select("id, name, manager_id, last_forgot_pin_at");
  const { data: userRow } = userId
    ? await lookup.eq("id", userId).single()
    : await lookup.ilike("email", email.trim()).single();

  if (!userRow) {
    // Return success anyway to avoid user enumeration
    return NextResponse.json({ ok: true });
  }

  // Throttle: at most one reset email per user every COOLDOWN_MINUTES, so the
  // endpoint can't be used to spam a manager's inbox. Still returns ok.
  const COOLDOWN_MINUTES = 10;
  if (
    userRow.last_forgot_pin_at &&
    Date.now() - new Date(userRow.last_forgot_pin_at).getTime() <
      COOLDOWN_MINUTES * 60000
  ) {
    return NextResponse.json({ ok: true });
  }
  await sb
    .from("users")
    .update({ last_forgot_pin_at: new Date().toISOString() })
    .eq("id", userRow.id);

  // Find the manager's email
  let toEmail = "charlotte.gambrill@premier-ltd.com"; // fallback to admin

  if (userRow.manager_id) {
    const { data: mgr } = await sb
      .from("users")
      .select("email, name")
      .eq("id", userRow.manager_id)
      .single();
    if (mgr?.email) toEmail = mgr.email;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://timesheets.premier-ltd.com";

  try {
    const { Resend } = await import("resend");
    const resend = new Resend(process.env.RESEND_API_KEY);

    await resend.emails.send({
      from: "Premier Timesheets <timesheets@premier-ltd.com>",
      to: toEmail,
      subject: `PIN Reset Request — ${userRow.name}`,
      html: `
        <p>${userRow.name} has requested a PIN reset for Premier Timesheets.</p>
        <p>Log in to reset their PIN: <a href="${appUrl}">${appUrl}</a></p>
        <p>Go to the <strong>PINs</strong> tab to generate a new PIN and share it with them verbally.</p>
      `,
    });
  } catch (err) {
    console.error("Resend error:", err);
    // Don't fail the request — PIN reset still works
  }

  return NextResponse.json({ ok: true });
}
