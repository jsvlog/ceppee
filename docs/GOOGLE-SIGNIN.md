# Sign in with Google

The `/login` page offers **Continue with Google** and **Continue with Facebook**
(Supabase OAuth, PKCE) next to the email + password form. Both buttons are wired
end to end by one component, `src/components/SocialAuthButton.tsx`; a provider
that is not switched on says so in plain words instead of dumping Supabase's JSON
error on the student.

## Facebook (added 2026-12)

Meta's checklist is longer than Google's, and since the use-case rework it is **not
free of paperwork**: the Facebook Login use case marks `public_profile` (mandatory
for every use case) as *"Verification required — this permission requires a verified
Meta Business Account added to the app"*, and *"Ready for live mode"* only after
App Review approval. Users without a role on the app get *"Feature Unavailable:
Facebook Login is currently unavailable for this app"* until both are done. There is
no standard-access shortcut left for `email` / `public_profile`.

So the button is **hidden unless `NEXT_PUBLIC_FACEBOOK_LOGIN=on`** is set at build
time (Vercel → Environment Variables, then redeploy). Everything below is the
path for the day a verified Meta Business account exists.

1. developers.facebook.com → *Create app* → use case **Authenticate and request
   data from users with Facebook Login** → type *Consumer*.
2. *App settings → Basic* — all of these are required before the app can go Live:
   - App domains: `teacherceppee.com`
   - Privacy Policy URL: `https://www.teacherceppee.com/privacy`
   - Terms of Service URL: `https://www.teacherceppee.com/terms`
   - User data deletion URL: `https://www.teacherceppee.com/data-deletion`
   - App icon (1024×1024, no Facebook logos in it), Category *Education*,
     App purpose, Contact email.
3. Add the product **Facebook Login** → *Settings*: Valid OAuth Redirect URIs =
   `https://shobpgxcopycrlrvgobh.supabase.co/auth/v1/callback`; enable Client OAuth
   Login and Web OAuth Login.
4. Copy **App ID** and **App Secret** (Basic settings) → Supabase → Authentication
   → Providers → **Facebook** → enable, paste, save.
5. Toggle the app from Development to **Live**, or only the app's admins/testers can
   sign in.

Two things that bite:

- A Facebook account with no email (phone-only sign-up) returns no address, and
  GoTrue fails the sign-up. `profiles.email` is nullable so nothing breaks in the
  database; `/login` maps the message to "your Facebook account didn't share an
  email address" and points at Google / email.
- `?error=…` arrives on `/auth/callback` for both providers, so all provider
  failures are explained there, not at the provider's own error page.

## Google

Google needs one OAuth client and the provider switched on. Until then the Google
button reports *"Google sign-in isn't switched on for this site yet"* instead of
showing Supabase's JSON error.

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
