/**
 * Receipt fingerprints — the anti-reuse check for manual payments.
 *
 * A GCash / bank reference number is optional (asking for it is friction, and
 * students skip it), so the only thing that can prove "these two orders are the
 * SAME payment" is the receipt image itself. Two fingerprints are taken in the
 * browser, before the file is uploaded:
 *
 *   sha256   exact bytes — the same screenshot filed twice
 *   phash    64-bit dHash — the same receipt re-saved / re-sent / screenshotted
 *            again, where the bytes differ but the picture does not
 *
 * `groupReceiptDuplicates` then clusters the admin list. Both live here so the
 * uploader and the admin panel can never disagree about what "the same receipt"
 * means.
 */

export interface ReceiptFingerprint {
  sha256: string | null;
  phash: string | null;
}

/** Anything we can compare. `payments` rows satisfy this shape. */
export interface ReceiptLike {
  id: string;
  user_id: string;
  payer_name?: string | null;
  reference_number?: string | null;
  amount: number;
  status: string;
  created_at: string;
  proof_path?: string | null;
  proof_sha256?: string | null;
  proof_phash?: string | null;
}

export interface ReceiptGroup<T extends ReceiptLike> {
  /** Stable key for React. */
  key: string;
  /** Why these rows were linked. */
  reason: "image" | "reference";
  rows: T[];
}

const HEX64 = /^[0-9a-f]{64}$/;
const HEX16 = /^[0-9a-f]{16}$/;

export const isSha256 = (v: unknown): v is string => typeof v === "string" && HEX64.test(v);
export const isPhash = (v: unknown): v is string => typeof v === "string" && HEX16.test(v);

async function sha256Hex(file: Blob): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null; // crypto.subtle needs a secure context; the phash still works
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image"));
    img.src = url;
  });
}

/**
 * 64-bit difference hash: shrink to 9×8 greyscale and record, for every pixel,
 * whether it is brighter than the one to its right. Layout and colour shifts
 * (re-saved JPEG, different phone) barely move it; a different receipt moves it
 * a lot.
 */
async function dhash(file: Blob): Promise<string | null> {
  if (!file.type.startsWith("image/")) return null; // a PDF has no pixels to hash
  let url: string | null = null;
  try {
    url = URL.createObjectURL(file);
    const img = await loadImage(url);
    const canvas = document.createElement("canvas");
    canvas.width = 9;
    canvas.height = 8;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 9, 8);
    const { data } = ctx.getImageData(0, 0, 9, 8);
    const luma = (x: number, y: number) => {
      const i = (y * 9 + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    };
    let bits = "";
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) bits += luma(x, y) > luma(x + 1, y) ? "1" : "0";
    }
    let hex = "";
    for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
    return hex;
  } catch {
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

/** Both fingerprints in one pass. Never throws — a missing hash is `null`. */
export async function fingerprintFile(file: Blob): Promise<ReceiptFingerprint> {
  const [sha256, phash] = await Promise.all([sha256Hex(file), dhash(file)]);
  return { sha256, phash };
}

function popcount(n: number): number {
  let c = 0;
  while (n) {
    n &= n - 1;
    c++;
  }
  return c;
}

/** Bits that differ between two 16-char dHashes (0 = identical). */
export function hammingHex(a: string, b: string): number {
  if (!isPhash(a) || !isPhash(b)) return 64;
  let d = 0;
  for (let i = 0; i < 16; i++) d += popcount(parseInt(a[i], 16) ^ parseInt(b[i], 16));
  return d;
}

/**
 * Cluster rows that look like the same payment.
 *
 * Two rows are linked when they share identical bytes (`sha256`), when their
 * pictures are within `maxDistance` bits (default 8 of 64 — a re-saved
 * screenshot lands at 0-4, two different receipts at 20+), or when they carry
 * the same non-empty reference number.
 *
 * Only groups of 2+ come back, biggest first, so the admin sees the reused
 * receipts at the top of the tab.
 */
export function groupReceiptDuplicates<T extends ReceiptLike>(
  rows: T[],
  maxDistance = 8
): ReceiptGroup<T>[] {
  const parent = new Map<string, string>();
  const touched = new Set<string>();
  const find = (id: string): string => {
    let p = parent.get(id) ?? id;
    if (p !== id) {
      p = find(p);
      parent.set(id, p);
    }
    return p;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
    touched.add(a);
    touched.add(b);
  };

  const reasons = new Map<string, "image" | "reference">();
  const mark = (a: string, b: string, reason: "image" | "reference") => {
    union(a, b);
    const root = find(a);
    // "image" wins over "reference" for the label: the picture is the proof.
    if (reason === "image" || !reasons.has(root)) reasons.set(root, reason);
  };

  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i];
      const b = rows[j];
      if (a.proof_sha256 && b.proof_sha256 && a.proof_sha256 === b.proof_sha256) {
        mark(a.id, b.id, "image");
        continue;
      }
      if (a.proof_phash && b.proof_phash && hammingHex(a.proof_phash, b.proof_phash) <= maxDistance) {
        mark(a.id, b.id, "image");
        continue;
      }
      const ra = (a.reference_number ?? "").trim().toLowerCase();
      const rb = (b.reference_number ?? "").trim().toLowerCase();
      if (ra && ra === rb) mark(a.id, b.id, "reference");
    }
  }

  const buckets = new Map<string, T[]>();
  for (const row of rows) {
    if (!touched.has(row.id)) continue;
    const root = find(row.id);
    buckets.set(root, [...(buckets.get(root) ?? []), row]);
  }

  return [...buckets.entries()]
    .filter(([, group]) => group.length > 1)
    .map(([root, group]) => ({
      key: root,
      reason: reasons.get(root) ?? "image",
      rows: [...group].sort((x, y) => x.created_at.localeCompare(y.created_at)),
    }))
    .sort((a, b) => b.rows.length - a.rows.length);
}
