/**
 * Gift suggestions from the local catalogue (src/data/gift-catalogue.json).
 *
 *   1. keep items whose AED price range overlaps the event budget
 *   2. REMOVE anything matching the giftee's "please avoid" list (allergies, dislikes)
 *   3. score: interests / wishlist match (most important) → age range → gender (tiny tie-breaker)
 *   4. pick 6–9, at most 2 per category on the first pass so the list stays varied
 *
 * Gender and age are used only for ranking here and are never shown to the Santa.
 */
import { createHash } from "node:crypto";
import catalogueJson from "@/data/gift-catalogue.json";

export const CATEGORIES = ["Practical", "Fun", "Experience", "Food & treats", "Desk & tech", "Wellness"] as const;

export interface CatalogueItem {
  id: string;
  name: string;
  category: (typeof CATEGORIES)[number];
  priceMin: number;
  priceMax: number;
  tags: string[];
  ages: string[];
  gender: "any" | "male" | "female";
}

export interface Suggestion {
  id: string;
  name: string;
  category: string;
  priceMin: number;
  priceMax: number;
  why: string | null;
}

export const catalogue = catalogueJson as CatalogueItem[];

// Words that mean the same thing for matching purposes → one canonical word.
const SYNONYMS: Record<string, string> = {
  soccer: "football", footy: "football",
  gym: "fitness", workout: "fitness", exercise: "fitness", sport: "sports",
  book: "books", novel: "books", novels: "books", read: "reading", reader: "reading", kindle: "reading",
  game: "games", gamer: "gaming", videogame: "gaming", videogames: "gaming", playstation: "gaming", xbox: "gaming", nintendo: "gaming",
  boardgame: "board games", boardgames: "board games",
  gadget: "gadgets", technology: "tech", tech: "tech", techie: "tech", computer: "tech", computers: "tech",
  espresso: "coffee", latte: "coffee", cappuccino: "coffee",
  chai: "tea", karak: "tea",
  plant: "plants", gardening: "plants", garden: "plants", succulent: "plants",
  painting: "art", paint: "art", drawing: "art", sketch: "art", sketching: "art",
  cook: "cooking", cuisine: "cooking", chef: "cooking", bake: "baking",
  photo: "photography", photos: "photography", camera: "photography",
  song: "music", songs: "music", headphones: "audio", earphones: "audio",
  film: "movies", films: "movies", movie: "movies", cinema: "movies", netflix: "movies",
  run: "running", runner: "running", marathon: "running", jog: "running", jogging: "running",
  bike: "cycling", biking: "cycling", cyclist: "cycling",
  hike: "hiking", trekking: "hiking",
  travelling: "travel", traveling: "travel", trip: "travel", trips: "travel",
  dog: "dogs", puppy: "dogs", cat: "cats", kitten: "cats", pet: "pets",
  puzzle: "puzzles", jigsaw: "puzzles",
  candle: "candles", fragrance: "scent", oud: "scent", incense: "scent", bakhoor: "scent",
  meditate: "meditation", mindfulness: "meditation",
  journal: "journaling", diary: "journaling",
  stationary: "stationery", pen: "stationery", pens: "stationery", notebook: "stationery",
  car: "cars", driving: "cars",
  beach: "beach", swim: "swimming",
  // avoid-list words
  nut: "nuts", peanut: "nuts", peanuts: "nuts", almond: "nuts", almonds: "nuts", pistachio: "nuts", cashew: "nuts", hazelnut: "nuts",
  sweet: "sweets", candy: "sweets", sugary: "sugar", dessert: "sweets", desserts: "sweets",
  chocolates: "chocolate", cocoa: "chocolate",
  milk: "dairy", lactose: "dairy", cheese: "dairy",
  caffeine: "caffeine", caffeinated: "caffeine",
  gluten: "gluten", wheat: "gluten",
  perfume: "scent", perfumes: "scent", scented: "scent", smell: "scent", smells: "scent",
};

const STOPWORDS = new Set(
  "a an and or the to of for in on with my me i im i'm no not any anything please avoid allergy allergic allergies dont don't do like love really very much things stuff some all its it's is are be nothing too gift gifts item items something big small just also".split(" "),
);

/** Turn free text into canonical keywords ("Peanut allergy, no chocolates!" → nuts, chocolate). */
export function keywords(text: string): string[] {
  const out = new Set<string>();
  const words = text.toLowerCase().replace(/[^a-z0-9\s'-]/g, " ").split(/[\s-]+/).filter(Boolean);
  for (let w of words) {
    w = w.replace(/'s$/, "");
    if (STOPWORDS.has(w) || w.length < 3) continue;
    const canon = SYNONYMS[w] ?? (w.endsWith("s") && SYNONYMS[w.slice(0, -1)] ? SYNONYMS[w.slice(0, -1)] : w);
    out.add(canon);
  }
  // two-word phrases that are tags
  const joined = words.join(" ");
  for (const phrase of ["board games", "arabic culture"]) if (joined.includes(phrase)) out.add(phrase);
  return [...out];
}

function itemWords(item: CatalogueItem): Set<string> {
  return new Set([...item.tags, ...keywords(item.name), ...keywords(item.category)]);
}

function singular(w: string) {
  return w.endsWith("s") ? w.slice(0, -1) : w;
}

function matches(words: Set<string>, kw: string) {
  if (words.has(kw)) return true;
  for (const w of words) if (singular(w) === singular(kw)) return true;
  return false;
}

export function isAvoided(item: CatalogueItem, avoid: string): boolean {
  const avoidWords = keywords(avoid);
  if (!avoidWords.length) return false;
  const words = itemWords(item);
  return avoidWords.some((a) => matches(words, a));
}

export interface GifteeProfile {
  interests: string[];
  wishlist: string;
  avoid: string;
  ageRange: string | null;
  gender: string | null;
}

function tieBreak(seed: string, id: string) {
  return createHash("sha1").update(seed + id).digest().readUInt32BE(0);
}

export function suggestGifts(g: GifteeProfile, budget: { min: number; max: number }, opts: { seed?: string; max?: number } = {}): Suggestion[] {
  const max = opts.max ?? 9;
  const interestWords = new Set(g.interests.flatMap((i) => keywords(i)));
  const wishWords = new Set(keywords(g.wishlist));
  const seed = opts.seed ?? `${g.interests.join(",")}|${g.wishlist}`;

  const scored = catalogue
    .filter((it) => it.priceMin <= budget.max && it.priceMax >= budget.min)
    .filter((it) => !isAvoided(it, g.avoid))
    .map((it) => {
      // Positive matches use the curated tags only (item names would give false hits like
      // "plant-based" → plants); the avoid-list above deliberately also checks names.
      const tags = new Set(it.tags);
      const hitInterests = [...interestWords].filter((w) => matches(tags, w));
      const hitWish = [...wishWords].filter((w) => matches(tags, w));
      let score = hitInterests.length * 100 + hitWish.length * 120;
      if (g.ageRange && g.ageRange !== "UNDISCLOSED" && it.ages.includes(g.ageRange)) score += 10;
      const gender = g.gender === "MALE" ? "male" : g.gender === "FEMALE" ? "female" : null;
      // Gender is a light tie-breaker only: items meant for the other gender drop slightly; nothing is boosted.
      if (it.gender !== "any" && gender && it.gender !== gender) score -= 2;
      const hits = [...new Set([...hitWish, ...hitInterests])];
      return { it, score, why: hits.length ? `Matches: ${hits.join(", ")}` : null };
    })
    .sort((a, b) => b.score - a.score || tieBreak(seed, a.it.id) - tieBreak(seed, b.it.id));

  // Pick for variety: first pass max 2 per category, then fill up.
  const picked: typeof scored = [];
  const perCat = new Map<string, number>();
  for (const s of scored) {
    if (picked.length >= max) break;
    if ((perCat.get(s.it.category) ?? 0) >= 2) continue;
    picked.push(s);
    perCat.set(s.it.category, (perCat.get(s.it.category) ?? 0) + 1);
  }
  for (const s of scored) {
    if (picked.length >= max) break;
    if (!picked.includes(s)) picked.push(s);
  }

  return picked
    .map(({ it, why }) => ({
      id: it.id,
      name: it.name,
      category: it.category,
      priceMin: Math.max(it.priceMin, budget.min),
      priceMax: Math.min(it.priceMax, budget.max),
      why,
    }))
    .sort((a, b) => CATEGORIES.indexOf(a.category as never) - CATEGORIES.indexOf(b.category as never));
}
