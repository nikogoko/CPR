# Price Tracker: handover notes (updated 8 November 2026)

READ ALL OF THIS BEFORE CHANGING ANYTHING. It replaces the chat history of the session that built the site.

## 1. What this is
A small private website (Netlify) that reads delivery-app menu screenshots (Glovo and Wolt, menus in Georgian) with Claude, keeps a dated
price history per restaurant and app, compares restaurants, and exports to Excel. It is built for one small restaurant, which is the
reference ("we") in the Compare tab (it defaults to a restaurant named "Gennaro" if one exists). The Compare tab was modelled on
the owner's own price dashboard (a photo of it showed SKU rows, competitor columns with price and a "difference" column, a 30-day price
index line chart, and yellow cells meaning "price changed since yesterday").

## 2. How the owner likes to work
- Not a developer: short plain words, say what changed and why it matters. Show visual changes as screenshots (render with Playwright against a
  fake server and send the picture). Answer the question asked first.
- They asked to be challenged: when they describe how they want something, give an honest opinion, alternatives and a recommendation, then do
  what they decide. Say plainly what is untested or a guess.
- NEVER push to GitHub without their explicit yes ("push it"). Ask each time. A push to `main` that builds costs 15 Netlify credits (see 3), so
  group changes into one push. A separate branch can be pushed without touching the live site.
- Test before reporting done, and say what was NOT tested (see 9). Never touch repos that are not the owner's `nikogoko/CPR`.
- Menus are Georgian: keep names exactly as shown. Wording they chose: dates like "3rd November 2026", the lari sign after prices (30.00₾),
  "Item" (not "Pizza") for rows, "Save prices", "Sale prices", "Headline".

## 3. Where things stand
- Repo `nikogoko/CPR` (private), branch `main`, last commit "Keep the Download Excel block on the right edge" (a4f253f). That is what Netlify can deploy.
- Pushed to `main` and deployed by the owner (the repo is public for now, so Netlify accepts pushes from any account): Face ID (passkeys), the Compare tab, the date-read-at-Save fix, the read counter, Settings, this file. Added after that and possibly not pushed yet (check `git log` against GitHub): Georgian grammar matching, default-app setting, fetching from Wolt/Glovo, the automatic schedule.
  They exist in the backup zip and in a local-only `backup` branch of the build chat's clone. To publish: put them on a `backup` branch (GitHub web
  "Upload files" -> "Create a new branch" works without any Claude), then merge into `main` = ONE deploy.
- Why it could not be pushed: the build chat ran on another person's Claude account whose GitHub login (`swork-gif`) cannot see the private repo.
  Fix: install the Claude GitHub App on `nikogoko` for CPR and add `swork-gif` as a collaborator, or connect GitHub as `nikogoko` in the Claude account being used.
- Netlify free plan = 300 credits a month, hard limit (site pauses if exceeded). 15 production deploys used 225 in early November
  (about 226 total); resets about the end of November. Locking publishing does NOT stop builds; "Stop builds" does. Deploy by hand
  (Deploys > Trigger deploy) only when a batch is ready. Publishing an already-built deploy should be free. Reading a screenshot costs ~0.1 credit.
- The Claude API key (`ANTHROPIC_API_KEY`) is billed on the account that created it (Claude Console: Cost and Usage pages). Ask the owner whose.
- Settings in Netlify (Functions scope, secret ticked): `SITE_PASSWORD` (required: the site refuses everything without it) and `ANTHROPIC_API_KEY`.

## 4. Questions the owner has NOT answered yet (ask before assuming)
- Compare percent: default divides by THEIR price (like the dashboard; 100 vs 90 shows +11%). The owner's example said +10%, which matches the
  option "the higher price". They have not said which they prefer.
- Should every size from 30 to 35 count as 33 (one range rule)? Today only 30 and 35 are listed (SAME_SIZE); 31, 32, 34 are not.
  "Large"/"Medium" pizzas are deliberately not guessed.
- Safety net and screenshot archive (section 10): proposed, explained, NOT approved yet. Open points: 30-day retention, a "Read this again" button.
- Dashboard features not built: the 30-day price-index chart, yellow "changed since yesterday" cells, Compare inside the Excel file.
- Idea not done: move index.html into a `public/` folder (netlify.toml publishes the whole repo root, so function source is downloadable; no secrets in it).

## 5. Files
- `index.html`: the whole page and all its script. Pizzeria look: cream paper, tomato red, gingham band, "Pacifico" title from Google Fonts.
  Tabs: Add, one per restaurant, Compare. Footer: Face ID buttons and Log out.
- `netlify/functions/extract.js` (old style, CommonJS): reads one screenshot. Model `claude-sonnet-5-5`, `output_config` effort low + JSON-schema
  structured output, max_tokens 16000. This model REJECTS forced `tool_choice` (that bug broke every read once), so never use tool_choice tool/any.
- `netlify/functions/*.mjs` (new style, Request in / Response out, strong-consistency Blobs): `pending`, `save`, `history` (read, deleteDate), `export` (Excel
  via exceljs), `links`, `passkey`. Tests inject a fake store through `globalThis.__priceTrackerTestStore`.
- `lib/auth.js` (password or 12-hour session pass), `lib/http.mjs`, `lib/store.mjs` (falls back to normal consistency if strong reads are unavailable), `lib/platforms.js`.
- The platform list lives in TWO places that must match: `lib/platforms.js` and `PLATFORMS` in `index.html`.

## 6. Data format (do not break saved data)
- Netlify Blobs store `price-tracker`. Keys: `history/<sha1 of the trimmed lowercase restaurant name>` = `{ name, rows[] }`; `pending` = rows waiting to be saved
  (shared across devices); `passkeys` = Face ID public keys; `links` = hand links; `challenge/<id>` = one-time Face ID challenges.
- A row: `restaurant, platform ("Glovo"|"Wolt"|"" for entries saved before platforms existed, shown as "No platform"), item, size (the headline text; very old rows
  hold "33 cm"), sale_price (number), regular_price (number or ""), notes, popular, isNew, age18 (booleans, absent in old rows), date ("YYYY-MM-DD", or "YYYY-MM-DD HH:MM" for an automatic fetch: the time of the scheduled run in Tbilisi time, so two runs on one day are separate entries; plain dates still work)`.
- Saved days: "YYYY-MM-DD HH:00" for an automatic fetch (the scheduled hour) and for a manual Save with no date picked (the hour of the save, device time; a second save in the same hour replaces the first, a later hour is a new entry), or a plain "YYYY-MM-DD" when a past date is picked by hand (no real hour). Minutes are never stored. A plain date sorts as the END of its day, after the timed entries of the same day (`dkey` in the page, `lib/snapshot.mjs` on the server). Only real dates are accepted. Rows made by the automatic fetch are marked `auto: true`. NOTHING is deleted any more: the automatic clean-up was removed from `autofetch.mjs` (`lib/prune.mjs` and the `prune_auto` SQL function still exist but are unused). Instead the setting "Show the last N days" (`keepAutomaticDays`, 7-3650, default 365) decides how much the page LOADS (`lib/window.mjs`, used by `history.mjs`); each restaurant + app always shows its newest saved day. A hand link to a dish whose name code is empty (a plain "Pizza") is stored as "=<plain name>".
- Read, Fetch and Save never run at the same time (`busy` in the page). Save removes only the rows it sent, Fetch keeps its rows on the server after every page, logging out clears the page's memory, and the date box is cleared after a Save.
- Saving replaces an existing entry with the same restaurant + platform + date + headline + item (case-insensitive). The first spelling of a restaurant name is kept.
- Hand links: `<normalised their restaurant>|<normalised their item>` -> `{ ref: <normalised your restaurant>, item: <your item's name key> }`, or item "!" = never the same;
  headline links use `...|~<normalised headline>` -> `{ ref, item: <size key> }` or "!" = not comparable.
- Passwords are sent URL-encoded in the `x-site-password` header; a Face ID sign-in returns a session pass sent as `x-session-token`, signed from SITE_PASSWORD
  (changing the password cancels every pass). Never put secrets in the repo.

## 7. Rules agreed with the owner
**Saving**
- The saved date is read when Save is pressed: the date box if it is filled in, otherwise today (the device's date). Never the day the screenshots were read.
- Rows waiting to be saved are stored on the server (every device sees them) and flushed when the page closes. After Save the page re-asks the server until the
  new rows appear, so no reload is needed.
- Platform "Auto" tells apps apart by screenshot background brightness: dark = Wolt, light = Glovo (THEME in index.html; median < 100 dark, > 155 light, in between = unclear).
  The AI used to guess the app and was wrong. A platform the owner picks always wins and is remembered. Unclear screenshots follow the rest of the batch or the last app
  (yellow outline) or stay blank.
- The reader copies item names, headlines and offers exactly: no synonyms, no translating, no spelling fixes (it once swapped "სამარხვო" for "ვეგანური"). It ignores
  order-wide banners, uses the highlighted side-menu entry as the headline only when no title is shown, and reports cards it cannot read.
- Tickboxes read from the app's badges, separate from the Offer text: Popular, New (ახალი), 18+.

**Restaurant tabs and Excel**
- A Glovo | Wolt switch, a date dropdown (newest first) and a Headline dropdown (one headline's items, or all side by side). Arrows compare with the last earlier date of
  the same item and headline on the same app: price down = red ▼, up = green ▲. Tags: yellow "★ Popular", green "New", dark red "18+".
- "Delete this date" removes one restaurant + app + day. Deleting an app's only day jumps to the app that still has prices.
- Excel: sheet "All data" (every row, with filters, Platform / Headline / Popular / New / 18+ columns) plus one sheet per restaurant with a Glovo part on top and a Wolt part
  below (each app's newest date). A dropdown next to Download Excel limits it to everything, one restaurant, or one restaurant + app + day (sits on the right edge).

**Compare tab** (your restaurant defaults to Gennaro)
- Percent = (your price - theirs) / their price by default, or "the higher price". + red = you cost more, - green = you cost less. "Original" prices (before discounts) by
  default, or "Sale prices (after discounts)". Only items both restaurants have; the app and the headline are chosen above the table. "Compare with" ticks (All / None) choose the
  restaurants, remembered per "your restaurant" on that device. A note says when a restaurant's prices are from an older day.
- Word groups (Settings > "Words that mean the same"; defaults in `lib/settings-rules.mjs`): words that mean the same in Georgian, English and Russian (salad / სალათი / салаты, drink, dessert, soup, cheese / formaggi / ყველი, four / quattro / ოთხი ...). Before names and headlines are compared, every word of a group is replaced by the group's first word, and Georgian plural/case endings are cut off (`geoStem`). Headlines with no size (Desserts, Salads, Drinks) are matched by their words this way; "Hot drinks" stays apart from "Drinks". A word can be in one group only.
- Dish names: "pizza"/პიცა/"Neapolitan"/ნეაპოლიტანური and sizes in the name ("33სმ", "33 cm") are ignored, so "Pizza", "პიცა" and "ნეაპოლიტანური პიცა 33სმ" are the same plain pizza; the size comes from the headline. Old hand links (made before the word groups) still work through `legacyNameKey` / `legacySizeKey`.
- Smarter matching (all adjustable in Settings > Compare): labels written in two languages ("სასმელები / drinks", "მარგარიტა (Margherita)": parts in different scripts, separated by "/", "|" or brackets) are one thing; the page LEARNS from every such label in the saved history that its parts mean the same (union-find over keys, `LEARNED`, rebuilt after history/settings load; switch `learnBilingual`). Names a few letters off match (edit distance on the short codes: nothing for codes under 4 letters, 1 for 4-8, 2 for 9+ in "careful", one more in "generous"; `matchLevel` off/careful/generous), and so do names whose words mostly overlap; these are shown with ≈ and "Not the same". A headline a few letters off one of yours counts as that headline (`headAlias`). `ignoreWords` (special, classic ...) are dropped from dish names. Compare starts on "All headlines".
- Volumes and weights in dish names ("330 მლ", "0.33 L", "0,5l", "200 გრ", "1 kg") become one token ("vol330ml", "wt200g"): the same amount matches however it is written, a different amount never does (a 330 ml and a 500 ml cola are different products). Sizes in cm are still dropped (the size comes from the headline).
- "Maybe" suggestions: in the manual list each unmatched item shows the most alike item of yours, in ANY headline that could hold it (`headlinesCompatible`: same size, or both without a size and sharing a word; a size never goes with a category or another size). It is only a suggestion ("Yes, same", or "Apply all suggestions").
- Speed: analysing a name or headline is cached (`KEYCACHE`) and cleared whenever settings, word groups, what was learned, or the history change. Real data (Domino's Wolt menu + 4 typo'd copies + a Glovo menu, 667 rows) redraws in about 35 ms (it took about 650 ms before the caching).
- Match by hand: "Not matched yet" lists EVERY unmatched item of theirs, including items under headlines that match none of yours, with a type-ahead of ALL your items ("Headline · Item"), a filter box and "Not the same"/Undo. Such links are stored as "@<norm headline>|<norm item>" (any headline) under the key `<their restaurant>|<their item>|<size key>`.
- "Match the rest with Claude" (`netlify/functions/aimatch.mjs`): optional, only when pressed, asks first (costs a few cents), sends item NAMES only, returns suggested pairs that the owner checks and applies one by one or all (nothing is saved by itself). At most 150 items per side per request (a normal function has ~10 s).
- Hand links are per size (`<their restaurant>|<their item>|<size key>`); links saved without a size (older) still apply to every size.
- Compare takes each headline from its newest entry (a partial save does not hide the rest) and says so under the table.
- Matching is by a spelling-tolerant name key (Margherita / Margarita / Georgian მარგარიტა; Georgian letters transliterated, vowels and doubles dropped, "pizza" ignored)
  plus the same size. Automatic similar matches are marked ≈ and listed with a "Not the same" button.
- Size of a headline: a number wins, except 30 and 35 count as 33; no number: a plain "Pizza" is 33, "Small pizza" is 20 (Georgian პატარა too); Large/Medium/others are not
  guessed. Headlines that match nothing are LISTED (never dropped silently) and can be linked to one of yours or marked not comparable.
- Priority when several of their items match one of yours: hand link, then exact name, then similar spelling. A hand link that beats an exact name shows a warning with
  "Use the exact name instead". Items that lose go to "Not matched yet".

**Fetching from Wolt and Glovo** (the owner decided to go ahead although both sets of terms restrict automated access: Wolt's user terms ban bots/automated means and copying information; Glovo's restrict copying content for commercial use without written consent. This is a gray area, not a clear yes. Keep the footprint small and never add tricks to get around blocking.)
- Settings > "Restaurant addresses": each restaurant's Wolt/Glovo page address, stored on the server (`sources`). Only wolt.com and glovoapp.com restaurant/store pages are accepted (`lib/menu-urls.mjs`).
- Add tab "Fetch prices": one page per call (`fetchmenu`), 6 s pause between pages, results land in the normal check-then-Save table. Readers are in `lib/menu-parsers.mjs`. Wolt pages carry the whole menu as JSON (sections = headlines, prices in tetri, original_price, a "popular" tag); Glovo pages carry LIST/PRODUCT_ROW data in the streamed Next.js data (promotions give the sale price, the "Top sellers" list = Popular). The Wolt "New" tag and 18+ on Glovo are guesses or missing. If a site changes its pages the reader returns an error instead of guessing.
- Settings > "Automatic fetching": on/off, one or two hours a day (at least 3 apart, Tbilisi time) and weekdays. `netlify/functions/autofetch.mjs` is an hourly scheduled function: it starts a run when due (3-hour catch-up window), fetches 4 pages per wake-up, saves straight into the history without a checking step, never touches the pending list, and gives up a run after 12 hours. Progress shows in Settings. Off by default. Not yet verified live: that scheduled functions run on the owner's Netlify plan, what the hourly wake-ups cost in credits, and that Netlify's servers get the same pages from Wolt/Glovo.
- Never run load tests against Wolt or Glovo (the owner's request to find their blocking limit was declined).

**Login**: the password always works. Optional Face ID / fingerprint (passkeys) set up after a password login; lasts 12 hours; works only on the exact website address it was set up on.

**Third review round (latest)**
- Hand links are saved per "your restaurant": key `comp|item|size|ref` (older `comp|item|size` and `comp|item` still read when their stored ref matches; unlinking deletes every form). Link saves are queued one after another. Claude suggestions remember the restaurant, ref and size they were made for; changing "your restaurant" clears them; failed applies stay in the list.
- Matching core: digits are never collapsed (330 ml is not 300 ml), volumes/weights are normalised (0.33 L = 330 ml, Russian units too), learned equivalences keep one word per language per group, headline sizes need cm/სმ or a plausible 10-100 pizza number.
- Excel: sheet names are always legal and unique ("History" and "All data" are reserved); an invalid saved date becomes text instead of corrupting the file; date column is wide and left-aligned.
- Server: the automatic fetch never overwrites a price saved by hand; prices like "1e5", "28-30", 100000+ are refused; the history reply is cut below 4.8 MB (oldest automatic rows hidden, page tells you, nothing deleted); `aimatch` takes at most 60 of their items, 1500 output tokens, and ignores instructions inside the lists.
- Also: "Show the last N days of saved prices" setting (7-3650, default 365; only limits what the page loads, nothing is deleted); a stale page saving old word groups gets the new built-in groups merged in; two fetch hours must be 3 apart across midnight too. Still not done: passkey challenge flood limit.

## 8. Known risks (never verified live)
- Nothing was ever run against the real Claude API, real Netlify Blobs, a real Glovo/Wolt screenshot, or a real phone with Face ID. The owner's first real use is the real test.
- Not measured: how long reading ~20 Georgian items takes versus Netlify's function time limit; if it times out, split big screenshots into pieces.
- Assumed, not checked: new-style `.mjs` functions answer at `/.netlify/functions/<name>`; strong consistency works in the live environment (there is a fallback); Face ID
  derives its website address from the request URL (an origin mismatch shows in the error text).
- Netlify does not publish a credit rate for Blobs storage; check the Usage page after adding anything big (the archive would).
- The Georgian-to-Latin name matching and size words were built from a handful of examples; expect to extend them from real menus.

## 9. Proposed next steps (not approved, see 4)
1. Safety net: a warning before today's prices replace a saved day (this happened once: prices saved under the wrong date overwrote the real ones), a copy of replaced prices
   with a Restore button, and "change this day's date".
2. Screenshot archive tab inside the site (filed by the day they were uploaded, shrunk, deleted after 30 days). Google Drive was ruled out: it needs a complicated sign-in.

## 10. Tests
Scratch scripts from the build session, in the backup zip under `session-tests/` (not in the repo): a Node script running the real functions against an in-memory store, and Playwright
browser tests against a fake server (login, saving, tabs, compare, Face ID with Chromium's virtual authenticator, dates, name and size matching). They contain hard-coded paths and need
small edits to run elsewhere. When you change behaviour, rerun the same kinds of checks.

**Compare line tab + wording (Nov 24)**: new tab "📈 Compare line" (`lineView`, `renderLine`): pick restaurant, app, category, item; hand-drawn SVG line of price over time (original or promo), plus lines for other restaurants selling the same dish (found by the Compare tab's name + size matching, not by hand links). The word "headline" is now "category" everywhere the owner sees it (code names unchanged). Compare tab's Prices choice is two pill buttons (Original price / Promo price).

**Database (Dec 2026)**: the saved prices can live in a Supabase table `history_rows` (`supabase/setup.sql`, functions `upsert_history`, `import_history`, `prune_auto`; `lib/history-db.mjs` talks to Supabase's web interface with `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`, server only). It is used ONLY when both variables are set; otherwise Netlify Blobs as before. Everything else (settings, links, pending, sources, usage, passkeys, autofetch state) stays in Blobs. The page loads prices with `history` action `readPage` (`after`, `limit`; answers `{rows, next}`) so there is no 6 MB limit; the old `read` still exists (with the size guard). Settings > "Where the saved prices are kept" shows the state and has a one-time copy button (`migratehistory`: status / copy in pieces of 500, never overwrites, old storage untouched). Steps for the owner are in SETUP.md. Verified only against a local Postgres through a stand-in for Supabase's web interface (tests/), NOT against the real Supabase.
- "My restaurant" setting and "Only dishes other restaurants also sell" on Compare line were re-built in Dec 2026 after a lost environment (they were never pushed before).


## Dish-name matching, round 2 (pizza names + Lime cakes)
- `lib/word-groups-more.mjs`: about 150 extra built-in word groups (pizza names, cakes and sweets, flavours, Georgian case forms, Russian/English/Italian names). Version 3 of the built-in list. `mergeGroup` in `settings-rules.mjs` adds the new words to an older group that shares a word (e.g. "cheese" gains ჩიზი) and never moves a word the user already uses.
- Page (`index.html`): `geoStem` now cuts -თი after a vowel before -ი (სოკოთი = სოკო) and adjective endings -ური/-ული/-იანი (ჰავაური = ჰავა); `canonWord` also tries stem+ა (ყავის -> ყავა); group lookups also work without accents (Russian й/ё); serving counts like "(12-15 პერსონა)" are ignored in names; two words of one group inside one name count once ("Teddy bear cake"); a pasta/salad/soup/burger... never matches a name without that kind of dish; careful matching allows ONE letter off only from 9 sound-letters (was 5) and two from 13 (was 9) because it matched four cheese with "Africana".
- `tests/names.mjs`: 37 same-dish and 11 different-dish pairs, real names from Wolt. Serving counts are NOT yet compared as sizes (two Lime plombir cakes of different size share one name key).

- Wolt fetch price = what the customer pays: `parseWolt` adds the price of choices Wolt pre-selects (`default_value`), e.g. the pizza box (+1.00 at Gennaro, +2.00 at Napoli, +1.50 on Napoli pasta). Matches what the app shows and what screenshots contain (Gennaro Margherita 31.95, not the bare 30.95). Glovo is not handled this way yet. `tests/parsers.mjs`.

- Two main tabs: Gennaro (pizza) and Lime (cakes), buttons at the top of the app. The setting `limeRestaurants` (server, via settings action "brand") lists the restaurants filed under Lime; every other restaurant is on Gennaro, and a restaurant called "Lime" is always on Lime. The chosen tab is remembered per device (localStorage "brand"). Each tab shows only its own restaurants in the tab bar, Add list, Compare and Compare line; on Lime "your restaurant" is Lime. Prices saved while on the Lime tab file a new restaurant under Lime; a restaurant page has a Move to Lime / Move to Gennaro button. Lime's colours (cream, berry red, chocolate) are guessed from its cake photos, not from an official brand sheet. `tests/brands.mjs`. Not built yet: weight / price per kg columns, Lime-specific schedule.
