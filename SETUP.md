# Setup checklist

You only need two secrets. There is no Google account, sheet or service account any more.

## 1. Anthropic key
console.anthropic.com -> API keys -> Create key (shown once, copy it).
API use is billed separately from a Claude subscription: add a little credit under Billing.
If asked about "identity federation", choose "Continue with an API key".

## 2. GitHub
Push this project to your repository (node_modules is ignored automatically).

## 3. Netlify
1. Sign in at netlify.com with GitHub -> Add new site -> Import an existing project -> pick the repo.
   The build settings are already in netlify.toml; leave them alone.
2. Before the first deploy, Site configuration -> Environment variables:
   - SITE_PASSWORD      (required; pick anything, you type it on the site; the site refuses everything without it)
   - ANTHROPIC_API_KEY
3. Deploy, open the URL, enter your password.

## Using it
- Browser zoomed out until the whole menu category shows, take a screenshot (include the headline above the pizzas, e.g. "Neapolitan pizza 33 cm"; a screenshot can show several headlines).
- Add tab -> pick the restaurant (or add a new one) -> pick the Platform (Glovo or Wolt; it remembers your last choice). "Auto" tells them apart by the screenshot's background: dark = Wolt, light = Glovo (set in index.html, THEME) -> choose screenshots -> Read.
  Glovo and Wolt prices are kept apart, even for the same pizza on the same day.
- The prices are saved with the date of the day you press Save (a date box lets you pick another day if you ever need to).
- Check the rows (red cells must be filled; tick "Popular" / "New" / "18+" for items the app marks with those badges) -> Save prices.
- Each restaurant gets its own tab with a Glovo | Wolt switch inside it, and a Headline dropdown to show one headline at a time (for example "Neapolitan pizza 33 cm", Salads or Beverages) or all of them side by side. It opens on the platform with the freshest prices and its newest date; the dropdown shows older dates.
  Arrows show price changes since the last earlier date that pizza was recorded under the same headline on the same platform.
- Download Excel (use the dropdown next to it to pick everything, one restaurant, or just the day shown) gives a .xlsx with an "All data" sheet (full history, with filters and a Platform column) and one sheet per restaurant with two parts: Glovo on top, Wolt below (newest date of each).
- Sending the same restaurant + platform + date + headline + pizza again replaces the earlier entry (so you can correct a day).
- "Delete this date" removes one restaurant + platform + day if a batch was wrong.
- To add another delivery app later, add its name to lib/platforms.js and to PLATFORMS in index.html.
- Rows you have read but not saved are kept on the server, so every device that logs in sees them.

## Moving the saved prices to a database (Supabase)  -- needed once the history gets long
The old storage (Netlify files) cannot hold a very long history: the page starts hiding the oldest automatic prices. A Supabase database has no such limit.
1. supabase.com -> sign in -> New project (free plan; pick any name and a database password; choose a region near you, e.g. Frankfurt). Wait until it is ready.
2. In the project: SQL Editor -> New query -> paste the whole of `supabase/setup.sql` -> Run. ("Success. No rows returned" is right.)
3. Project Settings -> API: copy the **Project URL** and the **service_role** secret key (NOT the anon key; the service key is secret, never put it in the page or the repo).
4. Netlify -> Site configuration -> Environment variables (Functions scope; make the key "secret"): add `SUPABASE_URL` = the Project URL and `SUPABASE_SERVICE_KEY` = the service_role key. Then trigger a deploy (about 15 credits).
5. Open the site -> Settings -> "Where the saved prices are kept": it should say "Saved in the Supabase database". Press **Copy my saved prices to the database** once (it is safe to press again; the old storage is not touched).
Until step 4 is done the site keeps using the old storage and nothing changes. A free Supabase project is paused after a week without any use; the hourly automatic fetch counts as use, but if it is switched off for a long time, open the Supabase dashboard and press "Restore".

## Where the data lives
Prices: in the Supabase database once it is set up (above), otherwise in Netlify Blobs. Everything else (settings, links, pending rows, Face ID keys, automatic-fetch progress) is always in Netlify Blobs, inside your Netlify site.
Deleting the Netlify site deletes the data, so press "Download Excel" now and then as a backup.

Locally, use `netlify dev` (not a plain file server) so functions and Blobs work.

## If the login says "Wrong password"
- A new or changed SITE_PASSWORD only applies after the next deploy (Deploys -> Trigger deploy).
- The variable must be named exactly SITE_PASSWORD, with the Functions scope and a value for the Production context.
- If the page says "The server has no SITE_PASSWORD set", the site can't see the variable: fix the name/scope/context and redeploy.
- Spaces around the password are ignored. Passwords in any language work. Capital letters count.
