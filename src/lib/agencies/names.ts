/** Agency names: initials for the box, and the fuzzy match behind "Did you mean Promoesport?". */

const NOISE = new Set(["sl", "slu", "sa", "ltd", "llc", "inc", "gmbh", "bv", "ab", "srl", "management", "mgmt", "agency", "sports", "sport", "the"]);

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b([a-z])\.(?=[a-z]\b)/g, "$1") // "s.l." → "sl."
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** "Promoesport Management, S.L." → "promoesport". A name made only of those words keeps them. */
export function agencyKey(name: string): string {
  const words = plain(name).split(" ").filter(Boolean);
  const kept = words.filter((w) => !NOISE.has(w));
  return (kept.length ? kept : words).join("");
}

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

/** 1 = same name once the noise is removed. */
export function nameSimilarity(a: string, b: string): number {
  const x = agencyKey(a);
  const y = agencyKey(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  const [short, long] = x.length < y.length ? [x, y] : [y, x];
  if (short.length >= 4 && long.startsWith(short)) return 0.9;
  return 1 - distance(x, y) / long.length;
}

export function similarAgencies<T extends { name: string }>(name: string, all: T[], min = 0.75): T[] {
  return all
    .map((a) => ({ a, s: nameSimilarity(name, a.name) }))
    .filter((x) => x.s >= min)
    .sort((p, q) => q.s - p.s)
    .slice(0, 3)
    .map((x) => x.a);
}

/** "Nordic Football Mgmt" → "NF", "Promoesport" → "PR". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const two = words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2);
  return two.toUpperCase();
}

export const matchesText = (text: string, query: string) => plain(text).includes(plain(query));
