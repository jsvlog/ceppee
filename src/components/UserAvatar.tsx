"use client";

import { useState } from "react";
import { avatarColorFor, initialsFor } from "@/lib/avatar";

export interface UserAvatarProps {
  src?: string | null;
  name: string;
  userId?: string;
  /** Rendered width/height in px. */
  size?: number;
  className?: string;
  ring?: boolean;
}

/**
 * A student's face in the chat rooms, the sidebar and their account page.
 *
 * Falls back to initials when there is no picture, and also when the stored URL
 * stops loading (a Google profile photo whose link expired), instead of leaving
 * a broken-image box.
 */
export default function UserAvatar({
  src,
  name,
  userId = "",
  size = 36,
  className = "",
  ring = false,
}: UserAvatarProps) {
  const [broken, setBroken] = useState(false);
  const showImage = !!src && !broken;

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${
        ring ? "ring-2 ring-white/80 shadow-sm" : ""
      } ${showImage ? "bg-[#f6faf4]" : avatarColorFor(userId || name)} ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.38)) }}
      aria-hidden="true"
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src as string}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="font-black leading-none">{initialsFor(name)}</span>
      )}
    </span>
  );
}
