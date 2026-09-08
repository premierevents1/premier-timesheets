# Premier Timesheets

Time tracking PWA for Premier UK Events Ltd — replaces Deputy.

## Setup

### 1. Supabase

1. Create a new project at [supabase.com](https://supabase.com)
2. Go to **SQL Editor** and run `supabase/migrations/001_schema.sql`
3. Then run `supabase/migrations/002_seed.sql`
4. Copy your **Project URL**, **anon key**, and **service role key** from Project Settings → API

### 2. Resend (email)

1. Sign up at [resend.com](https://resend.com) (free tier: 100 emails/day)
2. Create an API key
3. Add and verify `premier-ltd.com` as a sending domain (or use the Resend test domain for now)

### 3. Environment variables

Copy `.env.local.example` to `.env.local` and fill in:

```
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
RESEND_API_KEY=re_your-key
JWT_SECRET=generate-a-long-random-secret  # e.g. openssl rand -base64 32
NEXT_PUBLIC_APP_URL=https://timesheets.premier-ltd.com

# Optional — powers the admin Clients tab
CURRENT_RMS_SUBDOMAIN=premier-ltd
CURRENT_RMS_API_KEY=your-current-rms-api-key
```

Leave the Current RMS pair unset if you are not using the Clients tab; the rest
of the app runs without them and the tab returns a clear "not configured" error.

### 4. Run locally

```bash
npm install
npm run dev
```

### 5. Deploy to Vercel

1. Push to GitHub
2. Import the repo in [vercel.com](https://vercel.com)
3. Add environment variables in Vercel dashboard
4. Set custom domain: `timesheets.premier-ltd.com`

## Default PINs (development)

| Name | PIN |
|------|-----|
| Aivars Mazjanis | 1001 |
| Alex Horder | 1002 |
| Ben Colverson | 1003 |
| Callum Pell | 1004 |
| Calum Fitzpatrick | 1005 |
| Charlie Stevenson-Deacon | 1006 |
| Charlotte Gambrill (admin) | 1007 |
| Chris Finch | 1008 |
| Dade Freeman | 1009 |
| Danny Wells | 1010 |
| Kamil Miler | 1011 |
| Kieran Shutler | 1012 |
| Rachel Howden | 1013 |
| Tom Williams | 1014 |

## Clients tab (Current RMS)

Admin-only. Builds Premier's client list by pulling opportunities from Current
RMS and grouping them by client.

Current RMS does not send CORS headers, so the browser cannot call its API
directly — `src/lib/current-rms.ts` runs server-side from three route handlers,
which also keeps the API key out of the client bundle:

| Route | Purpose |
| --- | --- |
| `GET /api/clients/preview` | Samples live opportunities and reports which statuses the account uses, which field holds the client, and which fields carry a job value. |
| `GET /api/clients` | Runs the full pull and returns the grouped client list plus diagnostics. |
| `GET /api/clients/export` | The same pull as a CSV download. |

Which field holds the client, which holds the value, and which status codes mean
"Order" and "Completed" all vary between Current RMS accounts, so the preview
endpoint discovers them from real records and the UI asks you to confirm rather
than hard-coding them.

Two things worth knowing about the numbers:

- Pagination stops on the first short page rather than reading
  `meta.total_pages`, which Current RMS does not return. Keying the loop off it
  would cap every pull at 100 rows while still reporting success.
- Status and date filters are re-checked locally, because the API silently
  ignores query parameters it does not recognise. Anything the local check has
  to drop is reported as a warning instead of being absorbed into the totals.
  A job with no value in the chosen field counts as unknown, never as £0.

## PWA Install

On mobile, visit the site and tap **Add to Home Screen** from the browser menu. The app will install like a native app with offline support.
