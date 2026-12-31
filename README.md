# His Grace Demo Farm (hisgrace) - version 2

Next.js, React, TypeScript, Tailwind CSS and Supabase.

## Run on your computer
Needs Node.js 22.6 or newer. Open this folder in Visual Studio Code (or Visual Studio: Open Folder).

    npm install
    cp .env.example .env.local
    npm run dev        # http://localhost:3000
    npm test
    npm run build

## Database (Supabase SQL Editor)
- Existing His Grace project: run only the files you have not run yet, in order (`004_app_v1.sql`, then `005_app_v2.sql`, `006_lists.sql`, `007_poultry.sql`, then `008_animals.sql`).
- Brand new project: run 001 to 008 in order, then make yourself owner:
  `update profiles set role='owner', active=true where id=(select id from auth.users where email='YOU');`

## Deploy on Vercel
Import the GitHub repository (framework: Next.js). To create logins inside the app, add the
environment variable `SUPABASE_SERVICE_ROLE_KEY` and redeploy. Never commit that key.

## Who sees what
- owner: everything; approves expenses and deletions
- manager: everything except Reports, Approvals, Prices, Users, Audit, Settings; expenses need approval
- staff: this month's income and their own entries, tasks, animal health, stock in/out, documents, weather

## Good to know
- Smart suggestions come from rules in `lib/advice.ts`, using the farm's records, the forecast and the season.
- Documents (receipts, invoices, quotations) do not post to the accounts.
- Not included yet: automatic emails, offline saving for registers.
