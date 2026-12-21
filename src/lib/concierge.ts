import type { Faq } from "@/data/property";

/** Lowercases and strips accents so "calefacción" matches "calefaccion". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function containsKeyword(query: string, keyword: string): boolean {
  // Short keywords such as "ac" must match a whole word, not part of another one.
  if (keyword.length <= 3) return new RegExp(`(^|[^a-z0-9])${keyword}([^a-z0-9]|$)`).test(query);
  return query.includes(keyword);
}

/** Returns the FAQ whose keywords best match the question, or null when none match. */
export function findFaq(question: string, faqs: Faq[]): Faq | null {
  const query = normalize(question);
  let best: Faq | null = null;
  let bestScore = 0;
  for (const faq of faqs) {
    const score = faq.keywords.filter((keyword) => containsKeyword(query, keyword)).length;
    if (score > bestScore) {
      best = faq;
      bestScore = score;
    }
  }
  return best;
}
