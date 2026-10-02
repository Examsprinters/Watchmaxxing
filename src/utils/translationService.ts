/**
 * Fast client-side translation service for Dual Subtitles (en+ru)
 * Features:
 * - In-memory and persistent localStorage caching
 * - Subtitle cue batch prefetching
 * - Instant fallback dictionary for common English words
 */

const CACHE_PREFIX = 'dictalearn_tr_';
const memoryCache = new Map<string, string>();

// Initialize memory cache from localStorage if available
try {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith(CACHE_PREFIX)) {
      const original = key.slice(CACHE_PREFIX.length);
      const val = localStorage.getItem(key);
      if (val) memoryCache.set(original.toLowerCase().trim(), val);
    }
  }
} catch {
  // Ignore storage errors
}

/**
 * Common quick offline dictionary for instant UI response
 */
const COMMON_DICTIONARY: Record<string, string> = {
  hello: 'привет',
  yes: 'да',
  no: 'нет',
  okay: 'хорошо',
  ok: 'хорошо',
  thanks: 'спасибо',
  'thank you': 'спасибо',
  please: 'пожалуйста',
  sorry: 'извините',
  goodbye: 'до свидания',
  bye: 'пока',
  what: 'что',
  where: 'где',
  when: 'когда',
  why: 'почему',
  how: 'как',
  who: 'кто',
  listen: 'слушай',
  look: 'смотри',
  wait: 'подожди',
  come: 'иди сюда',
  go: 'иди',
  stop: 'стой',
  help: 'помогите',
  ready: 'готов',
  understand: 'понимаю',
};

/**
 * Cleans punctuation and brackets for translation query
 */
export function cleanForTranslation(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, '') // remove sound annotations like [laughter]
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Translates a single text from English to Russian
 */
export async function translateText(text: string): Promise<string> {
  const clean = cleanForTranslation(text);
  if (!clean) return '';

  const cacheKey = clean.toLowerCase();

  // 1. Check in-memory cache
  if (memoryCache.has(cacheKey)) {
    return memoryCache.get(cacheKey)!;
  }

  // 2. Check simple dictionary if it's 1-2 words
  if (COMMON_DICTIONARY[cacheKey]) {
    const res = COMMON_DICTIONARY[cacheKey];
    memoryCache.set(cacheKey, res);
    return res;
  }

  // 3. Query Google Translate public client endpoint
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ru&dt=t&q=${encodeURIComponent(clean)}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error('Translation network response error');

    const data = await response.json();
    // data structure: [[[ "Перевод фразы", "Original phrase", null, null, 10 ]], null, "en"]
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const translatedParts = data[0].map((item: any) => (Array.isArray(item) ? item[0] : '')).filter(Boolean);
      const translated = translatedParts.join(' ').trim();
      if (translated) {
        memoryCache.set(cacheKey, translated);
        try {
          // Cache in localStorage (keep max ~300 items to avoid quota issues)
          if (memoryCache.size < 400) {
            localStorage.setItem(`${CACHE_PREFIX}${cacheKey}`, translated);
          }
        } catch {}
        return translated;
      }
    }
  } catch (err) {
    // Fallback: secondary endpoint (MyMemory free API)
    try {
      const fallbackUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean)}&langpair=en|ru`;
      const fbResponse = await fetch(fallbackUrl);
      if (fbResponse.ok) {
        const fbData = await fbResponse.json();
        if (fbData?.responseData?.translatedText) {
          const fbTranslated = fbData.responseData.translatedText;
          memoryCache.set(cacheKey, fbTranslated);
          return fbTranslated;
        }
      }
    } catch {
      // Return empty if offline / blocked
    }
  }

  return '';
}

/**
 * Prefetches translations for a queue of texts in the background
 */
let isPrefetching = false;
const prefetchQueue: string[] = [];

export function queuePrefetch(texts: string[]) {
  for (const t of texts) {
    const clean = cleanForTranslation(t).toLowerCase();
    if (clean && !memoryCache.has(clean) && !prefetchQueue.includes(clean)) {
      prefetchQueue.push(clean);
    }
  }
  processPrefetchQueue();
}

async function processPrefetchQueue() {
  if (isPrefetching || prefetchQueue.length === 0) return;
  isPrefetching = true;

  while (prefetchQueue.length > 0) {
    const nextText = prefetchQueue.shift();
    if (nextText && !memoryCache.has(nextText)) {
      try {
        await translateText(nextText);
      } catch {
        // Continue
      }
      // Small delay between requests to be gentle with rate limits
      await new Promise(r => setTimeout(r, 200));
    }
  }

  isPrefetching = false;
}

/**
 * Gets cached translation synchronously if already available
 */
export function getCachedTranslation(text: string): string | null {
  const clean = cleanForTranslation(text).toLowerCase();
  return memoryCache.get(clean) || COMMON_DICTIONARY[clean] || null;
}
