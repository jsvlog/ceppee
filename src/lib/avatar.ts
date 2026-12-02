/**
 * Fallbacks for people with no picture: initials on a colour that is stable per
 * user id, so a student keeps the same badge in every room and after a reload.
 */
const COLORS = [
  "bg-[#16a34a] text-white",
  "bg-[#ca8a04] text-white",
  "bg-[#0369a1] text-white",
  "bg-[#5b21b6] text-white",
  "bg-[#b45309] text-white",
  "bg-[#15803d] text-white",
];

export function avatarColorFor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return COLORS[Math.abs(hash) % COLORS.length];
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "K";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
