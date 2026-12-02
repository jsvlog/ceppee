# Sign in with Google

The `/login` page offers **Continue with Google** (Supabase OAuth, PKCE) next to
the email + password form. The button exists in code and is wired end to end, but
it only works once the project has a Google OAuth client and the Supabase Google
provider is switched on. Until then the button reports *"Google sign-in isn't
switched on for this site yet"* instead of dumping Supabase's JSON error on the
student.

## One-time setup (owner, ~5 minutes)

1. **Google Cloud Console** → create (or pick) a project → *APIs & Services* →
   *OAuth consent screen*: External, app name `Teacher Ceppee Review`, your
   support email and developer email. Scopes: the defaults (`email`, `profile`,
   `openid`) are enough.
   - While the publishing status is **Testing**, only Google accounts you add
     under *Test users* can sign in — good for a first check.
   - To let every student in, click **Publish app**. `email`/`profile`/`openid`
     are not sensitive scopes, so publishing does not need a Google review; the
     "verification" gate only applies to sensitive scopes, which this app never
     requests.
2. *APIs & Services* → *Credentials* → **Create credentials → OAuth client ID**
   → Application type **Web application**.
   - Authorized JavaScript origins: `https://www.teacherceppee.com`
   - Authorized redirect URI (this exact value, it points at Supabase, not at
     the site):
     `https://shobpgxcopycrlrvgobh.supabase.co/auth/v1/callback`
3. Copy the **Client ID** and **Client secret**.
4. Turn the provider on — either
   - Supabase Dashboard → project `shobpgxcopycrlrvgobh` → *Authentication* →
     *Providers* → **Google** → enable, paste both values, save; or
   - put the two values in `.env.local` and run
     `node scripts/enable-google-oauth.mjs` (reads the Management API token this
     machine already has, verifies the write, prints only the id's tail). Use
     `node scripts/enable-google-oauth.mjs --off` to undo it.

The client secret must never be committed: it lives only in the Google console,
`.env.local` and the Supabase provider settings, and the app never reads it.

## What is already configured

- `site_url` = `https://www.teacherceppee.com` and the redirect allow list holds
  `www` / apex / `ceppee.vercel.app` / `ceppee-*.vercel.app` / localhost. This had
  been `https://ceppee.vercel.app` with an empty allow list, so confirmation
  mails pointed at the old host and any custom `redirectTo` was silently replaced
  by the site URL.
- `/auth/callback` exchanges the code for a session cookie, forwards Google's
  cancel/refusal reason to `/login?error=…`, and only accepts a same-origin
  `next` path (an unchecked value made the callback an open redirect).

## How the flow works

1. `GoogleAuthButton` calls `supabase.auth.signInWithOAuth({ provider: "google",
   skipBrowserRedirect: true })`, which stores the PKCE verifier in a cookie and
   returns the authorize URL.
2. It probes that URL **before navigating**. `skip_http_redirect=true` (which
   supabase-js adds in this mode) makes GoTrue answer with the redirect itself;
   with the provider disabled it answers `400 {"error_code":
   "validation_failed","msg":"Unsupported provider: provider is not enabled"}`,
   and a blind `location.assign` would show that raw JSON to the student.
3. On success it navigates to the same URL with `skip_http_redirect` stripped,
   Google returns `…/auth/callback?next=…&code=…`, and the route exchanges the
   code. `next` is preserved, so a student bounced off `/review/let` lands back
   there instead of `/dashboard`.
4. `handle_new_user()` fills `profiles.full_name` from
   `raw_user_meta_data->>'full_name'`, which Supabase populates from the Google
   account name — no extra work for Google sign-ups.

## Checks

- `npx tsc -p tsconfig.json --noEmit`
- `npm run build`
- Local: `NEXT_DIST_DIR=.next-x npx next start -p 3104`, then click the button —
  with the provider off you should stay on `/login` and read the sentence, not
  land on a JSON page.
- After enabling the provider, add `http://localhost:3000` as a second
  authorized redirect URI in Google if you want to test the round trip locally.
