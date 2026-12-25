/** Turns what a school's system prints into what a person would write. Pure functions. */

/** One line of ordinary text: no control characters, nothing invisible, nothing that changes which way text runs. */
export const plain = (text: string) =>
  text
    .normalize("NFKC")
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/[\p{Cf}\p{Co}\p{Cn}\p{Cs}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** Cuts between characters, never through one. */
const cut = (text: string, length: number) => {
  if (text.length <= length) return text;
  let kept = "";
  for (const character of text) {
    if (kept.length + character.length > length) break;
    kept += character;
  }
  return kept.trim();
};

// ---- Subjects ----------------------------------------------------------------------------------------------------------

/** Names that are written in capitals. Any other word printed in capitals is only shouting. */
const ACRONYMS = new Set("PDHPE PDH PE PD HSIE STEM ISTEM IT ICT IST EAL EALD ESL VET PASS TAS CAPA LOTE SRC HSC RE D&T CAFS SDD UAV TV DJ II III IV".split(" "));
const SMALL = new Set(["and", "of", "the", "in", "for", "to", "with", "a", "an"]);

const YEAR = /\b(?:yr|year|y)\.?\s*(1[0-2]|[7-9])(?!\d)[a-z]?\b/gi;
const HOURS = /\(?\s*\b\d{2,3}\s*-?\s*(?:h|hr|hrs|hour|hours)\b\.?\s*\)?/gi;

const titleCase = (text: string) =>
  text
    .split(" ")
    .map((word, i) => {
      const bare = word.replace(/[^\p{L}\p{N}&]/gu, "");
      if (ACRONYMS.has(bare)) return word;
      const lower = word.toLowerCase();
      if (i > 0 && SMALL.has(lower)) return lower;
      return lower.replace(/(^|[-/(])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
    })
    .join(" ");

/** "Design & Technology (200h) Yr9" becomes "Design & Technology". */
export const subjectName = (printed: string): string => {
  const text = plain(printed);
  const short = text
    .replace(HOURS, " ")
    .replace(YEAR, " ")
    .replace(/\(\s*\)|\[\s*\]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:·|,/&.]+|[\s\-–—:·|,/&.]+$/g, "");
  const name = short || text;
  const shouting = /\p{Lu}/u.test(name) && !/\p{Ll}/u.test(name);
  return cut(shouting ? titleCase(name) : name, 60);
};

/** The year groups a class name mentions: [9] for "English Yr9". */
export const yearsIn = (printed: string): number[] => [...plain(printed).matchAll(YEAR)].map((match) => Number(match[1]));

/** The same subject gets the same id from every screenshot, which is how weeks A and B find each other. */
export const subjectId = (name: string): string => {
  const slug = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug && slug.length <= 40) return slug;
  // Too long to keep whole, or nothing in it we can spell: the hash keeps it the same every time, and apart from others.
  return [slug.slice(0, 30).replace(/-+$/, "") || "subject", hash(name)].join("-");
};

/** FNV-1a. Only has to tell a few dozen subjects apart. */
const hash = (text: string) => {
  let value = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return value.toString(36);
};

const KNOWN_CODES = new Map(Object.entries({
  assembly: "ASM",
  "ancient-history": "ANC",
  "business-studies": "BUS",
  chinese: "CHN",
  "computing-technology": "COMP",
  "design-technology": "D&T",
  "food-technology": "FOOD",
  "graphics-technology": "GRPH",
  hive: "HIVE",
  "industrial-technology": "IND",
  japanese: "JPN",
  "legal-studies": "LEG",
  "modern-history": "MOD",
  "photographic-and-digital-media": "PHO",
  "photography-digital-media": "PHO",
  "physical-activity-sports-studies": "PASS",
  "roll-call": "ROLL",
  "software-engineering": "SOFT",
  "textiles-technology": "TEX",
  "visual-arts": "ART",
  "visual-design": "VDES",
}));

/** Three letters can go wrong. These get a fourth. */
const UNKIND = new Set("ANL ASS BRA COC COK CUM DIK FAG FAT FUC FUK GAY HIV HOR JAP JIZ KKK LSD NAZ NIG PIS POO SEX SHI SLU STD TIT URI VAG WTF".split(" "));

/** Something short to put in a small space, and different for every subject. */
export const shortCode = (name: string, taken: ReadonlySet<string>): string => {
  const letters = (text: string) => text.normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "").toUpperCase();
  const words = name.split(/[\s/]+/).filter((word) => letters(word) && !SMALL.has(word.toLowerCase()));
  const number = words.length > 1 && /^(\d|I{1,3}|IV)$/.test(words.at(-1)!) ? words.pop()! : "";
  const main = words.map(letters);
  const joined = main.join("") || "CLASS";

  const base = KNOWN_CODES.get(subjectId(name)) ?? (main.length > 1 ? main.map((word) => [...word][0]).join("").slice(0, 4) : cut(joined, 3));
  const options = [base, cut(joined, 4), cut(joined, 5), cut(joined, 6)].map((code) => cut(code, 9) + number);
  for (const code of options) if (code.length > 1 && !UNKIND.has(code) && !taken.has(code)) return code;
  for (let i = 2; ; i++) if (!taken.has(`${cut(joined, 4)}${i}`)) return `${cut(joined, 4)}${i}`;
};

// ---- Teachers and rooms --------------------------------------------------------------------------------------------------

/** What follows "Mac" in names that take a second capital. Macey, Mackay, Machado and the rest don't. */
const MAC = new Set(
  "alister allister arthur aulay beth callum cormack dermott donald donnell dougall dowell farlane gregor innes intosh intyre kenna kinlay kinnon lachlan lean lellan leod mahon millan nab namara neil neill nicol pherson phee queen rae sween taggart".split(" "),
);

const properCase = (part: string): string => {
  if (!part) return part;
  const lower = part.toLowerCase();
  const capital = lower.replace(/^\p{L}/u, (letter) => letter.toUpperCase());
  if (/^mc\p{L}{2,}/u.test(lower)) return `Mc${capital.slice(2, 3).toUpperCase()}${lower.slice(3)}`;
  if (lower.startsWith("mac") && MAC.has(lower.slice(3))) return `Mac${lower.slice(3, 4).toUpperCase()}${lower.slice(4)}`;
  return capital;
};

const nameWord = (word: string): string =>
  word
    .split("-")
    // O'Brien, D'Souza, but not the s in "Jones's".
    .map((part) => part.split("'").map((piece, i, all) => (i > 0 && all[0].length > 2 ? piece.toLowerCase() : properCase(piece))).join("'"))
    .join("-");

/** "J SMITH" becomes "J Smith". A name that already has small letters is left alone. */
export const teacherName = (printed: string | null | undefined): string | null => {
  let text = plain(printed ?? "").replace(/[‘’ʼ`´]/g, "'").replace(/^[^\p{L}]+|[^\p{L}.)]+$/gu, "");
  if (!text || /^(n\/?a|tba|tbc|none|null|no teacher|staff)$/i.test(text)) return null;
  const reversed = /^([^,]+),\s*([^,]+)$/.exec(text);
  if (reversed) text = `${reversed[2]} ${reversed[1]}`;
  if (!/\p{Ll}/u.test(text)) text = text.split(" ").map(nameWord).join(" ");
  return cut(text, 60) || null;
};

export const roomName = (printed: string | null | undefined): string | null => {
  const text = plain(printed ?? "").replace(/^(room|rm)\.?\s+(?=\S)/i, "");
  if (!text || /^(n\/?a|tba|tbc|none|null|no room|-+)$/i.test(text)) return null;
  // A room that's all digits apart from an O or an I is all digits.
  const digits = /^[0-9OIl]*[0-9][0-9OIl]*$/.test(text) ? text.replace(/O/g, "0").replace(/[Il]/g, "1") : text;
  return cut(digits, 24) || null;
};

// ---- Telling a misreading from a difference -------------------------------------------------------------------------------

/** How many letters have to change to get from one to the other, giving up past `limit`. */
export const editDistance = (a: string, b: string, limit = 3): number => {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    previous = row;
  }
  return previous[b.length];
};
