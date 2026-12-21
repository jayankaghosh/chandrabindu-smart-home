// Guest names for Nearby Share. A guest can't pick a name that reads as a household account.

// \p{M} too: Indic names need their vowel signs (অনু).
const NAME_RE = /^[\p{L}\p{M}\p{N} .'-]{1,24}$/u;

export function cleanGuestName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw
    .normalize("NFKC")
    .replace(/\p{Cc}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*\(guest\)$/i, "")
    .trim();
  return NAME_RE.test(s) ? s : null;
}

const LOOKALIKE: Record<string, string> = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", һ: "h", ԁ: "d",
  α: "a", ο: "o", ρ: "p", τ: "t", ι: "i", κ: "k", υ: "u", ν: "v",
};

export function foldName(s: string): string {
  // Marks off first too, so a look-alike with a mark (ӧ) still folds.
  return [...s.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "")]
    .map((c) => LOOKALIKE[c] ?? c)
    .join("")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function guestNameTaken(name: string, accounts: string[]): boolean {
  const f = foldName(name);
  return accounts.some((u) => foldName(u) === f);
}
