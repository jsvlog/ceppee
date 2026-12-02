"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import UserAvatar from "@/components/UserAvatar";

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/**
 * Turn whatever the phone handed us into a 512px square JPEG.
 *
 * Phone cameras produce 3-8 MB files; the chat list only ever shows a circle 36px
 * wide. Cropping to the centre square here keeps the upload small and stops a
 * student's portrait from being squashed into the circle.
 */
async function squareJpeg(file: File, size = 512): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no-canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, sx, sy, side, side, 0, 0, size, size);
  bitmap.close?.();

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no-blob"))), "image/jpeg", 0.86)
  );
}

export interface AccountClientProps {
  userId: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
}

export default function AccountClient({ userId, email, fullName, avatarUrl }: AccountClientProps) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [avatar, setAvatar] = useState<string | null>(avatarUrl);
  const [name, setName] = useState(fullName);
  const [busy, setBusy] = useState<"avatar" | "name" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function pickFile(file: File) {
    setError(null);
    setNote(null);

    if (!file.type.startsWith("image/")) {
      setError("Please choose a picture (JPG, PNG or WebP).");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError("That picture is too big — please pick one under 2 MB.");
      return;
    }

    setBusy("avatar");
    try {
      const blob = await squareJpeg(file).catch(() => null);
      if (!blob) {
        setError("We couldn't read that picture. Try another one.");
        return;
      }

      const form = new FormData();
      form.append("file", new File([blob], "avatar.jpg", { type: "image/jpeg" }));

      const res = await fetch("/api/profile/avatar", { method: "POST", body: form });
      const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setError(data.error || "We couldn't save that picture. Try again.");
        return;
      }
      setAvatar(data.url);
      setNote("Picture updated — it now shows in the study rooms.");
      router.refresh();
    } catch {
      setError("We couldn't upload that picture. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function removeAvatar() {
    setBusy("avatar");
    setError(null);
    setNote(null);
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error || "We couldn't remove the picture. Try again.");
        return;
      }
      setAvatar(null);
      setNote("Picture removed. Your initials show instead.");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNote(null);
    setBusy("name");
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: name }),
      });
      const data = (await res.json().catch(() => ({}))) as { full_name?: string; error?: string };
      if (!res.ok) {
        setError(data.error || "We couldn't save your name.");
        return;
      }
      if (data.full_name) setName(data.full_name);
      setNote("Saved.");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  const dirty = name.trim() !== fullName.trim() && name.trim().length >= 2;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-extrabold text-[#16331f] sm:text-3xl">My account</h1>
      <p className="mt-1 text-sm text-[#5c7863]">
        Your picture is what classmates see beside your name in the study rooms.
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-[#fecaca] bg-[#fef2f2] px-4 py-3 text-sm font-semibold text-[#991b1b]">
          {error}
        </div>
      )}
      {note && (
        <div className="mt-4 rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] px-4 py-3 text-sm font-semibold text-[#15803d]">
          {note}
        </div>
      )}

      <section className="card mt-6 p-6">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#5c7863]">Profile picture</h2>

        <div className="mt-4 flex flex-wrap items-center gap-5">
          <UserAvatar src={avatar} name={name || email} userId={userId} size={88} ring />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={busy === "avatar"}
              className="btn-primary px-4 py-2 text-sm disabled:opacity-60"
            >
              {busy === "avatar" ? "Uploading…" : avatar ? "Change picture" : "Upload picture"}
            </button>
            {avatar && (
              <button
                type="button"
                onClick={removeAvatar}
                disabled={busy === "avatar"}
                className="rounded-xl border border-[#d9e6d3] bg-white px-4 py-2 text-sm font-bold text-[#3d5c44] hover:border-[#fecaca] hover:text-[#991b1b] disabled:opacity-60"
              >
                Remove
              </button>
            )}
          </div>

          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void pickFile(file);
            }}
          />
        </div>

        <p className="mt-3 text-xs text-[#94a896]">
          JPG, PNG or WebP. We crop it to a square and shrink it, so a phone photo works fine.
        </p>
      </section>

      <section className="card mt-4 p-6">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-[#5c7863]">Your details</h2>

        <form onSubmit={saveName} className="mt-4 space-y-4">
          <div>
            <label htmlFor="full_name" className="mb-1 block text-xs font-bold text-[#3d5c44]">
              Name shown to classmates
            </label>
            <input
              id="full_name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className="input-warm w-full"
              placeholder="Juan Dela Cruz"
            />
          </div>

          <div>
            <label htmlFor="email" className="mb-1 block text-xs font-bold text-[#3d5c44]">
              Email
            </label>
            <input
              id="email"
              value={email}
              readOnly
              className="input-warm is-readonly w-full"
            />
            <p className="mt-1 text-xs text-[#94a896]">
              This is the address you sign in with. Message us if it needs to change.
            </p>
          </div>

          <button
            type="submit"
            disabled={!dirty || busy === "name"}
            className="btn-primary px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "name" ? "Saving…" : "Save name"}
          </button>
        </form>
      </section>
    </div>
  );
}
