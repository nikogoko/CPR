# Tests (scratch scripts, run by hand)
- `blobs.mjs`: real functions against an in-memory store (old storage mode). `node tests/blobs.mjs`
- `tdb.mjs` + `emulator.mjs`: the database mode end to end. Needs a LOCAL Postgres with a database `pt` created from `supabase/setup.sql`, a role `tester` (password `t`, superuser) and `npm i --no-save pg`. `emulator.mjs` stands in for Supabase's web interface (PostgREST) and runs the requests on the real Postgres. Not tested against the real Supabase.
- `page.js`: the page in Chromium (Playwright) against a fake server (paged loading, My restaurant colours, Compare line, Settings > database). `NODE_PATH=$(npm root -g) node tests/page.js`
The older test suites (matching, Compare, Excel, ...) were lost when a working environment was replaced; rebuild them when changing those parts.
