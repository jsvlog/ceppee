#!/usr/bin/env node
/**
 * Switch on the Supabase Google provider, once you have a Google OAuth client.
 *
 *   1. Google Cloud Console → APIs & Services → Credentials → Create credentials
 *      → OAuth client ID → Web application, authorized redirect URI:
 *        https://shobpgxcopycrlrvgobh.supabase.co/auth/v1/callback
 *   2. Add the two values to .env.local (git-ignored):
 *        GOOGLE_CLIENT_ID=xxxx.apps.googleusercontent.com
 *        GOOGLE_CLIENT_SECRET=GOCSPX-xxxx
 *   3. node scripts/enable-google-oauth.mjs
 *
 * Uses the Supabase Management API, so no database password is needed. A
 * personal access token (sbp_…) is read from SUPABASE_ACCESS_TOKEN, or from the
 * Hermes scratch copy this machine already has; otherwise the script says where
 * to create one. Only the client id's last 12 characters are ever printed.
 *
 * `--off` disables the provider and clears the credentials — use it if the id
 * turns out to be wrong, or after a test run.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || "shobpgxcopycrlrvgobh";
const API = "https://api.supabase.com/v1";
const TOKEN_CANDIDATES = [
  process.env.SUPABASE_ACCESS_TOKEN_FILE,
  "C:/Users/legor/AppData/Local/hermes/cache/scratch/sb_token.txt",
].filter(Boolean);

/** Thrown by die() to stop main(); nothing else catches it. */
class Fatal extends Error {}

const die = (msg) => {
  throw new Fatal(msg);
};

/** Reads KEY=VALUE lines out of .env.local, tolerating `KEY = value` spacing. */
function readEnvLocal() {
  const path = join(ROOT, ".env.local");
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (!m) continue;
    out[m[1]] = m[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

function findToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  for (const file of TOKEN_CANDIDATES) {
    if (existsSync(file)) {
      const value = readFileSync(file, "utf8").trim();
      if (value.startsWith("sbp_")) return value;
    }
  }
  return null;
}

async function authConfig(token, method = "GET", body) {
  const res = await fetch(`${API}/projects/${PROJECT_REF}/config/auth`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) die(`Supabase answered ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text);
}

async function main() {
  const token = findToken();
  if (!token) {
    die(
      "No Supabase access token. Create one at https://supabase.com/dashboard/account/tokens\n" +
        "  then either export SUPABASE_ACCESS_TOKEN=sbp_… or set SUPABASE_ACCESS_TOKEN_FILE=<path>."
    );
  }

  if (process.argv.includes("--off")) {
    const after = await authConfig(token, "PATCH", {
      external_google_enabled: false,
      external_google_client_id: "",
      // null, not "": GoTrue reads "" as "leave the stored secret alone".
      external_google_secret: null,
    });
    console.log(`Google provider: ${after.external_google_enabled ? "ON" : "OFF"}`);
    return;
  }

  // Validate BEFORE touching the API: an empty PATCH leaves Supabase with the
  // provider switched on and no client id, which fails at Google's screen with
  // nothing pointing back at this script.
  const env = readEnvLocal();
  const clientId = (process.env.GOOGLE_CLIENT_ID || env.GOOGLE_CLIENT_ID || "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET || "").trim();

  if (!clientId || !clientSecret) {
    die(
      "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are missing.\n" +
        "  Put them in .env.local (see docs/GOOGLE-SIGNIN.md), then run this again."
    );
  }
  if (!clientId.endsWith(".apps.googleusercontent.com")) {
    die(`That client id does not look like one (…${clientId.slice(-12)}). Expected …apps.googleusercontent.com.`);
  }

  await authConfig(token, "PATCH", {
    external_google_enabled: true,
    external_google_client_id: clientId,
    external_google_secret: clientSecret,
  });

  const verified = await authConfig(token); // read back, don't trust the write response
  console.log(`Google provider: ${verified.external_google_enabled ? "ON" : "OFF"}`);
  console.log(
    `Client id stored: …${String(verified.external_google_client_id || "")
      .replace(".apps.googleusercontent.com", "")
      .slice(-8)}.apps.googleusercontent.com`
  );
  if (!verified.external_google_enabled || verified.external_google_client_id !== clientId) {
    die("Supabase accepted the request but the provider is not enabled — check the dashboard.");
  }

  console.log(
    "\nNext: open the site, press Continue with Google, and sign in with a Gmail account.\n" +
      "If Google says redirect_uri_mismatch, the authorized redirect URI is not exactly\n" +
      `https://${PROJECT_REF}.supabase.co/auth/v1/callback`
  );
}

// No process.exit(): on Windows, exiting while the keep-alive socket is closing
// aborts libuv ("Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)").
main().catch((err) => {
  if (err instanceof Fatal) {
    console.error(`✗ ${err.message}`);
  } else {
    console.error(err);
  }
  process.exitCode = 1;
});
