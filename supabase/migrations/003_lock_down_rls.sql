-- Security hardening applied 2026-07-10 against the live project (zeeyzeszwpdihtnpoezm).
--
-- Context: the committed 001_schema.sql was out of date vs. the deployed DB.
-- Inspection of the LIVE database found:
--   * RLS was already enabled on all tables (users, departments,
--     user_departments, timesheet_entries, timer_sessions) — good, and with
--     no policies on users/etc. those are default-deny for the anon key.
--   * BUT the SECURITY DEFINER functions authenticate_pin() and
--     reset_user_pin() were EXECUTE-able by the public/anon role. Since they
--     are exposed at PostgREST's /rpc/ endpoint, anyone with the public anon
--     key could call reset_user_pin(target_user_id, new_pin) to set any
--     user's PIN (incl. admin) and take over the account — no auth required —
--     and call authenticate_pin() to brute-force PINs directly against the DB.
--   * timer_sessions had a single policy "Users manage own timer session"
--     defined as FOR ALL TO public USING (true) — i.e. wide open read/write
--     to the anon key.
--
-- Fix: the app only ever talks to the DB via the service-role key (server-side
-- API routes), which bypasses RLS and retains EXECUTE. So we remove all public
-- access and re-grant execute to service_role only.

-- 1. Revoke function execution from the public API roles; keep it for the server.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

-- 2. Drop the wide-open timer_sessions policy. With RLS still enabled and no
--    policy, anon is default-denied; the server's service-role key bypasses RLS.
DROP POLICY IF EXISTS "Users manage own timer session" ON timer_sessions;

-- Verified post-apply: has_function_privilege('anon', fn, 'EXECUTE') = false
-- for authenticate_pin / reset_user_pin; pg_policies in schema public = 0 rows.
