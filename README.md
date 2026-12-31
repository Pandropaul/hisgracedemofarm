# His Grace Demo Farm (hisgrace) - version 3

Next.js, React, TypeScript, Tailwind CSS and Supabase.

## Run on your computer
Needs Node.js 22.6 or newer. Open this folder in Visual Studio Code (or Visual Studio: Open Folder).

    npm install
    cp .env.example .env.local
    npm run dev        # http://localhost:3000
    npm test
    npm run build

## Database (Supabase SQL Editor)
- Existing His Grace project: run only the files you have not run yet, in order (`004_app_v1.sql`, then `005_app_v2.sql`, `006_lists.sql`, `007_poultry.sql`, `008_animals.sql`, then `009_rules.sql`).
- Brand new project: run 001 to 009 in order, then make yourself owner:
  `update profiles set role='owner', active=true where id=(select id from auth.users where email='YOU');`

## Deploy on Vercel
Import the GitHub repository (framework: Next.js). To create logins inside the app, add the
environment variable `SUPABASE_SERVICE_ROLE_KEY` and redeploy. Never commit that key.

## Who sees what
- owner: everything; approves money entries, corrections and deletions
- manager: everything except Reports, Prices, Users, Settings; approves corrections to farm logs (not their own) and stock requests
- storekeeper: receives stock, issues approved requests, suppliers
- staff (attendant): daily poultry, crop and health logs, stock requests, sales; can be limited to some poultry houses

## Data rules (enforced in the database, `supabase/009_rules.sql`)
- Saved logs and approved money entries change only through an approved correction with a reason.
- Attendants can backdate 2 days and managers 30. Older money entries wait for the owner.
- `required_fields()` is made from `lib/forms.ts`; `npm test` fails if the two differ.

## Good to know
- Smart suggestions come from rules in `lib/advice.ts`, using the farm's records, the forecast and the season.
- Documents (receipts, invoices, quotations) do not post to the accounts.
- Not included yet: automatic emails, offline saving for registers.
