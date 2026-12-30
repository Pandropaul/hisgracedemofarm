# His Grace Demo Farm (hisgrace) - version 1

Next.js, React, TypeScript, Tailwind CSS and Supabase.

## Run on your computer
Needs Node.js 22.6 or newer. Open this folder in Visual Studio Code (or Visual Studio: Open Folder).

    npm install
    cp .env.example .env.local
    npm run dev        # http://localhost:3000
    npm test
    npm run build

## Database (Supabase SQL Editor)
- Existing His Grace project that already ran 001 to 003: run `supabase/004_app_v1.sql` only.
- Brand new project: run 001, 002, 003, 004 in order, then make yourself owner:
  `update profiles set role='owner', active=true where id=(select id from auth.users where email='YOU');`

## Deploy on Vercel
Import the GitHub repository (framework: Next.js). To create logins inside the app, add the
environment variable `SUPABASE_SERVICE_ROLE_KEY` and redeploy. Never commit that key.

## Who sees what
- owner: everything
- manager: everything except Reports, Approvals, Prices, Users, Audit
- staff: income entries for this month, animal health, stock in/out, weather, password

## Not in version 1
Email alerts; offline saving for registers (income and expense entries do queue offline).
