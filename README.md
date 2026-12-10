# Uplight IQ — Salesforce Lead Dashboard

Marketing lead intelligence dashboard for the Uplight AI Code Fest. Surfaces engaged contacts from Salesforce, pipeline metrics, and team performance.

## Quick start (local)

```bash
npm install
cp .env.example .env.local
# Fill in Salesforce Connected App credentials in .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## How the Salesforce data reaches visitors

1. An **admin** signs in (sidebar → Admin), opens **Settings**, connects Salesforce once (OAuth), and presses **Sync from Salesforce**.
2. The sync runs the report one time and stores a snapshot in shared storage (Upstash Redis). The Salesforce refresh token is stored encrypted there too.
3. **Everyone else** just reads the snapshot. Visitors never sign in to Salesforce and never trigger a Salesforce call.

Until the first sync, pages show the bundled backup CSV.

## Environment variables

Copy `.env.example` to `.env.local` and configure:

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_APP_URL` | App base URL (e.g. `http://localhost:3000` or your Vercel URL) |
| `SALESFORCE_CLIENT_ID` | Connected App Consumer Key |
| `SALESFORCE_CLIENT_SECRET` | Connected App Consumer Secret |
| `SALESFORCE_REDIRECT_URI` | OAuth callback — must match Connected App exactly |
| `SALESFORCE_LOGIN_URL` | `https://uplight--partial2.sandbox.my.salesforce.com` (partial2 sandbox OAuth) |
| `SALESFORCE_ENGAGED_CONTACTS_REPORT_ID` | Report ID for [SDR] 2026-Engaged Contacts |
| `ADMIN_PASSWORD` | Admin sign-in password (**required in production**, no default) |
| `SESSION_SECRET` | 32+ random chars; signs admin sessions and encrypts the stored refresh token (**required in production**) |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Upstash Redis REST credentials. Added automatically when you attach Upstash Redis from Vercel Storage |
| `EMBED_ALLOWED_ORIGINS` | Optional. Origins allowed to frame the app (Uplight Labs) |

Locally, with no Redis variables set, snapshots are written to `.data/` so you can develop without Upstash.

**Salesforce OAuth:** Add your callback URL to the Connected App under **OAuth Settings → Callback URL**. For local dev:

```
http://localhost:3000/api/salesforce/callback
```

For production, use your deployed URL:

```
https://your-app.vercel.app/api/salesforce/callback
```

## Deploy to Vercel (demo)

Live demo: [salesforce-lead-codefest-app.vercel.app](https://salesforce-lead-codefest-app.vercel.app)

### 1. Vercel environment variables

In your Vercel project → **Settings → Environment Variables**, set:

| Variable | Production value |
|----------|------------------|
| `NEXT_PUBLIC_APP_URL` | `https://salesforce-lead-codefest-app.vercel.app` |
| `SALESFORCE_CLIENT_ID` | Your Connected App Consumer Key |
| `SALESFORCE_CLIENT_SECRET` | Your Connected App Consumer Secret |
| `SALESFORCE_REDIRECT_URI` | `https://salesforce-lead-codefest-app.vercel.app/api/salesforce/callback` |
| `SALESFORCE_LOGIN_URL` | `https://uplight--partial2.sandbox.my.salesforce.com` |
| `SALESFORCE_ENGAGED_CONTACTS_REPORT_ID` | `00OWE00000DaPek2AF` |
| `ADMIN_PASSWORD`, `SESSION_SECRET` | Your own values (see above) |

Redeploy after saving env vars.

### 2. Salesforce Connected App callback URLs

In Salesforce → **Setup → App Manager → [Your Connected App] → Edit → OAuth Settings**, add **both** callback URLs (one per line):

```
https://salesforce-lead-codefest-app.vercel.app/api/salesforce/callback
http://localhost:3000/api/salesforce/callback
```

Save and wait a few minutes for Salesforce to propagate changes.

### 3. Connect

Sign in as admin, open [Settings](https://salesforce-lead-codefest-app.vercel.app/settings), click **Connect Salesforce**, then **Sync from Salesforce**.

Before the first sync the dashboard shows the backup CSV. Synced data requires OAuth, valid env vars, and the Redis storage above.

## Features

- Overview dashboard with pipeline KPIs and deal momentum
- Leads table from the last admin sync of Salesforce report `[SDR] 2026-Engaged Contacts`
- Lead detail pages with engagement timeline
- Salesforce OAuth connect flow (Settings)
- Google Analytics integration (placeholder)

## Tech stack

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS 4
# uplight-projects
# uplight-projects
# uplight-projects
# uplight-projects
# uplight-projects
# uplight-projects
# uplight-projects
# uplight-projects
# uplight-projects
# uplight-projects
