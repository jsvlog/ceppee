import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const BUCKET = "avatars";
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * A face for the study rooms. The browser downsizes to 512px JPEG first (see
 * AccountClient), so anything arriving here should be small; the limits stay
 * because a server cannot trust that.
 *
 * The object name carries a timestamp: the URL changes with every upload, which
 * means no stale avatar survives in a browser or CDN cache, and the old file is
 * removed in the same request.
 */
function sniff(buffer: Buffer): { ext: string; type: string } | null {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: "jpg", type: "image/jpeg" };
  }
  if (buffer.length > 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: "png", type: "image/png" };
  }
  if (
    buffer.length > 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", type: "image/webp" };
  }
  return null;
}

async function currentUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function POST(request: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No picture sent" }, { status: 400 });
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "That picture is too big — please pick one under 2 MB." }, { status: 413 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buffer);
  if (!kind) return NextResponse.json({ error: "Please use a JPG, PNG or WebP picture." }, { status: 415 });

  const admin = getAdminClient();
  const prefix = user.id;
  const path = `${prefix}/${Date.now()}.${kind.ext}`;

  const upload = await admin.storage.from(BUCKET).upload(path, buffer, {
    contentType: kind.type,
    cacheControl: "31536000",
    upsert: true,
  });
  if (upload.error) return NextResponse.json({ error: upload.error.message }, { status: 500 });

  const url = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await admin.from("profiles").update({ avatar_url: url }).eq("id", user.id);
  if (error) {
    await admin.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Tidy up: earlier pictures for this user are dead weight.
  const { data: existing } = await admin.storage.from(BUCKET).list(prefix, { limit: 100 });
  const stale = (existing ?? []).map((f) => `${prefix}/${f.name}`).filter((p) => p !== path);
  if (stale.length) await admin.storage.from(BUCKET).remove(stale);

  return NextResponse.json({ ok: true, url });
}

export async function DELETE() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = getAdminClient();
  const { data: existing } = await admin.storage.from(BUCKET).list(user.id, { limit: 100 });
  const paths = (existing ?? []).map((f) => `${user.id}/${f.name}`);
  if (paths.length) await admin.storage.from(BUCKET).remove(paths);

  const { error } = await admin.from("profiles").update({ avatar_url: null }).eq("id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, url: null });
}
