/**
 * Voice Mode Speech Recognition & Local Alignment Service
 * 
 * Runs 100% locally in the browser via Web Speech API (window.SpeechRecognition / window.webkitSpeechRecognition).
 * Zero cloud AI calls, zero tokens, zero API keys, zero external network requests.
 */

export interface SpeechRecognitionResultPayload {
  rawTranscript: string;
  alternatives: string[];
  confidence: number;
}

export type VoiceState = 'idle' | 'listening' | 'processing' | 'revealing' | 'error';

/**
 * Check if the current browser environment supports the native Web Speech API.
 */
export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition
  );
}

/**
 * Request explicit microphone permission from the user via getUserMedia.
 * Triggers the browser's native permission bar / prompt if not yet granted.
 */
export async function requestMicrophonePermission(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !Boolean(navigator.mediaDevices?.getUserMedia)) {
    return false;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Release microphone tracks immediately so hardware mic indicator turns off
    stream.getTracks().forEach(track => track.stop());
    return true;
  } catch (err: any) {
    console.warn('Microphone permission check failed:', err);
    return false;
  }
}

/**
 * Standard Levenshtein edit distance
 */
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
      }
    }
  }
  return dp[m][n];
}

/**
 * Spoken number digit <-> word mapping
 */
export const NUMBER_WORD_MAP: Record<string, string> = {
  '0': 'zero',
  '1': 'one',
  '2': 'two',
  '3': 'three',
  '4': 'four',
  '5': 'five',
  '6': 'six',
  '7': 'seven',
  '8': 'eight',
  '9': 'nine',
  '10': 'ten',
};

/**
 * Exact phonetic homophones (words with identical pronunciation in IPA).
 * Note: 'then' and 'than' are NOT homophones (/ðɛn/ vs /ðæn/) and must be distinguished!
 */
export const EXACT_HOMOPHONES: Record<string, string[]> = {
  to: ['too', 'two'],
  too: ['to', 'two'],
  two: ['to', 'too'],
  there: ['their', "they're"],
  their: ['there', "they're"],
  "they're": ['there', 'their'],
  here: ['hear'],
  hear: ['here'],
  by: ['buy', 'bye'],
  buy: ['by', 'bye'],
  bye: ['by', 'buy'],
  right: ['write'],
  write: ['right'],
  know: ['no'],
  no: ['know'],
  wood: ['would'],
  would: ['wood'],
};

/**
 * Conversational slang mappings (informal spoken words to their 2-word equivalents)
 */
export const CONVERSATIONAL_EXPANSIONS: Record<string, string[]> = {
  gonna: ['going', 'to'],
  wanna: ['want', 'to'],
  gotta: ['got', 'to'],
  gimme: ['give', 'me'],
  lemme: ['let', 'me'],
  kinda: ['kind', 'of'],
  sorta: ['sort', 'of'],
  outta: ['out', 'of'],
  dunno: ["dont", 'know'],
  cuz: ['because'],
  cause: ['because'],
  cos: ['because'],
};

/**
 * Standard English contraction equivalence pairs: single contraction <-> 2 constituent words.
 * Used for bidirectional matching so user saying "don't" matches "do not" and vice versa.
 */
export const CONTRACTION_MAPPINGS: Record<string, [string, string]> = {
  dont: ['do', 'not'],
  doesnt: ['does', 'not'],
  didnt: ['did', 'not'],
  cant: ['can', 'not'],
  cannot: ['can', 'not'],
  wont: ['will', 'not'],
  isnt: ['is', 'not'],
  arent: ['are', 'not'],
  wasnt: ['was', 'not'],
  werent: ['were', 'not'],
  havent: ['have', 'not'],
  hasnt: ['has', 'not'],
  hadnt: ['had', 'not'],
  wouldnt: ['would', 'not'],
  couldnt: ['could', 'not'],
  shouldnt: ['should', 'not'],
  im: ['i', 'am'],
  youre: ['you', 'are'],
  were: ['we', 'are'],
  theyre: ['they', 'are'],
  hes: ['he', 'is'],
  shes: ['she', 'is'],
  its: ['it', 'is'],
  thats: ['that', 'is'],
  whats: ['what', 'is'],
  theres: ['there', 'is'],
  heres: ['here', 'is'],
  lets: ['let', 'us'],
  ive: ['i', 'have'],
  youve: ['you', 'have'],
  weve: ['we', 'have'],
  theyve: ['they', 'have'],
  ill: ['i', 'will'],
  youll: ['you', 'will'],
  hell: ['he', 'will'],
  shell: ['she', 'will'],
  well: ['we', 'will'],
  theyll: ['they', 'will'],
  id: ['i', 'would'],
  youd: ['you', 'would'],
  hed: ['he', 'would'],
  shed: ['she', 'would'],
  gonna: ['going', 'to'],
  wanna: ['want', 'to'],
  gotta: ['got', 'to'],
  gimme: ['give', 'me'],
  lemme: ['let', 'me'],
  kinda: ['kind', 'of'],
  sorta: ['sort', 'of'],
  outta: ['out', 'of'],
  dunno: ['dont', 'know'],
};

/**
 * Check if two spoken tokens match a single contraction in the expected subtitle (e.g. "do not" -> "don't")
 */
export function matchesContractionExpansion(spoken1: string, spoken2: string, expectedClean: string): boolean {
  const c1 = cleanToken(spoken1).replace(/'/g, '');
  const c2 = cleanToken(spoken2).replace(/'/g, '');
  const exp = cleanToken(expectedClean).replace(/'/g, '');

  const parts = CONTRACTION_MAPPINGS[exp];
  if (parts && areTokensEquivalent(c1, parts[0]) && areTokensEquivalent(c2, parts[1])) {
    return true;
  }
  return false;
}

/**
 * Check if a single spoken word matches two expected subtitle words (e.g. "don't" -> ["do", "not"], or "gonna" -> ["going", "to"])
 */
export function matchesContractionCompound(singleSpoken: string, expClean1: string, expClean2: string): boolean {
  const spk = cleanToken(singleSpoken).replace(/'/g, '');
  const e1 = cleanToken(expClean1).replace(/'/g, '');
  const e2 = cleanToken(expClean2).replace(/'/g, '');

  const parts = CONTRACTION_MAPPINGS[spk];
  if (parts && areTokensEquivalent(parts[0], e1) && areTokensEquivalent(parts[1], e2)) {
    return true;
  }
  return false;
}

/**
 * Clean a token for normalization: lowercase, strip punctuation except internal apostrophes.
 */
export function cleanToken(token: string): string {
  return token.trim().toLowerCase().replace(/[^\w\u0400-\u04FF']/g, '');
}

/**
 * Check if two tokens are considered equivalent.
 * Strict & faithful: no guessing or phoneme blurring.
 * 'then' and 'than' are NOT equivalent.
 * 'want' and 'went' are NOT equivalent.
 * 'bed' and 'bad' are NOT equivalent.
 */
export function areTokensEquivalent(spoken: string, expected: string): boolean {
  const cSpoken = cleanToken(spoken);
  const cExpected = cleanToken(expected);

  if (!cSpoken || !cExpected) return false;
  if (cSpoken === cExpected) return true;

  // Check without apostrophes: e.g. "dont" === "don't", "im" === "i'm"
  const strippedSpoken = cSpoken.replace(/'/g, '');
  const strippedExpected = cExpected.replace(/'/g, '');
  if (strippedSpoken === strippedExpected) return true;

  // Spoken number digits vs number words: e.g. "2" <-> "two", "1" <-> "one"
  if (NUMBER_WORD_MAP[strippedSpoken] === strippedExpected || NUMBER_WORD_MAP[strippedExpected] === strippedSpoken) {
    return true;
  }

  // Exact homophones (words with identical pronunciation in IPA, e.g. "to" / "two" / "too", "there" / "their")
  const homoExpected = EXACT_HOMOPHONES[strippedExpected];
  if (homoExpected && (homoExpected.includes(cSpoken) || homoExpected.includes(strippedSpoken))) {
    return true;
  }
  const homoSpoken = EXACT_HOMOPHONES[strippedSpoken];
  if (homoSpoken && (homoSpoken.includes(cExpected) || homoSpoken.includes(strippedExpected))) {
    return true;
  }

  // Conversational 1-to-1 expansions (e.g. cuz <-> because)
  const expSpoken = CONVERSATIONAL_EXPANSIONS[strippedSpoken] || CONVERSATIONAL_EXPANSIONS[cSpoken];
  if (expSpoken && expSpoken.length === 1 && (expSpoken[0] === strippedExpected || expSpoken[0] === cExpected)) {
    return true;
  }

  const expExpected = CONVERSATIONAL_EXPANSIONS[strippedExpected] || CONVERSATIONAL_EXPANSIONS[cExpected];
  if (expExpected && expExpected.length === 1 && (expExpected[0] === strippedSpoken || expExpected[0] === cSpoken)) {
    return true;
  }

  return false;
}

/**
 * Extract tokens from user spoken text and collapse split contractions like ['don', 't'] -> ["don't"]
 */
export function extractSpokenWords(transcript: string): string[] {
  // Strip bracketed annotations if any
  const cleaned = transcript.replace(/\[[^\]]*\]/g, ' ');
  const rawMatches = cleaned.match(/[\w\u0400-\u04FF]+(?:['’][\w\u0400-\u04FF]+)*/g);
  if (!rawMatches) return [];

  // Collapse split contractions: e.g. ["don", "t"] -> ["don't"], ["i", "m"] -> ["i'm"]
  const collapsed: string[] = [];
  for (let i = 0; i < rawMatches.length; i++) {
    const curr = rawMatches[i];
    const next = rawMatches[i + 1];
    if (next && (next.toLowerCase() === 't' || next.toLowerCase() === 's' || next.toLowerCase() === 'm' || next.toLowerCase() === 're' || next.toLowerCase() === 've' || next.toLowerCase() === 'll' || next.toLowerCase() === 'd')) {
      collapsed.push(`${curr}'${next}`);
      i++; // skip next
      continue;
    }
    collapsed.push(curr);
  }

  return collapsed;
}

export interface ExpectedWordItem {
  index: number;
  displayClean: string;
  clean: string;
  isSoundAnnotation: boolean;
  isPunctuation: boolean;
}

export interface AlignedWordResult {
  index: number;
  wordToFill: string;
  isMatch: boolean;
}

/**
 * Align user's spoken transcript against the expected subtitle words.
 * Maps what the user said onto the known subtitle target boxes.
 * Supports:
 * - 'full': Re-record entire phrase from start.
 * - 'remainder': Record continuation starting from the first unfilled word, keeping already solved words intact.
 * - 'auto': Automatically test both full phrase and remainder continuation, selecting the best match.
 */
export function alignTranscriptWithExpected(
  rawTranscript: string,
  expectedItems: ExpectedWordItem[],
  existingInputs: Record<number, string> = {},
  activeWordIndex?: number,
  mode: 'auto' | 'full' | 'remainder' = 'auto'
): {
  alignedWords: AlignedWordResult[];
  fullAssembledText: string;
  matchedCount: number;
  totalEditableWords: number;
  chosenTranscript: string;
  isSingleWordMatch: boolean;
  isRemainderMatch?: boolean;
} {
  const editableItems = expectedItems.filter(item => !item.isSoundAnnotation && !item.isPunctuation);
  const spokenTokens = extractSpokenWords(rawTranscript);

  // Helper to align a slice of expected items starting from a specific offset
  const alignTokensSlice = (
    startIndex: number,
    preserveInputs: Record<number, string>
  ) => {
    const alignedWords: AlignedWordResult[] = [];
    let newlyMatched = 0;
    let preMatched = 0;

    // 1. Items before startIndex: keep existing inputs intact
    for (let i = 0; i < startIndex; i++) {
      const item = editableItems[i];
      const prevVal = preserveInputs[item.index] || '';
      const isMatch = Boolean(prevVal && areTokensEquivalent(prevVal, item.clean));
      if (isMatch) preMatched++;
      alignedWords.push({
        index: item.index,
        wordToFill: prevVal,
        isMatch,
      });
    }

    // 2. Items from startIndex onward: align spoken tokens, skipping already-correct slots
    let spokenIdx = 0;
    for (let i = startIndex; i < editableItems.length; i++) {
      const expItem = editableItems[i];
      const expClean = expItem.clean;

      const prevVal = preserveInputs[expItem.index] || '';
      const isPreCorrect = Boolean(prevVal && areTokensEquivalent(prevVal, expClean));

      // Already-correct slots stay locked green and are skipped;
      // if the user spoke this same word while re-reading from the start, consume it so later words align cleanly.
      if (isPreCorrect) {
        preMatched++;
        if (spokenIdx < spokenTokens.length && areTokensEquivalent(spokenTokens[spokenIdx], expClean)) {
          spokenIdx++;
        }
        alignedWords.push({
          index: expItem.index,
          wordToFill: expItem.displayClean,
          isMatch: true,
        });
        continue;
      }

      if (spokenIdx >= spokenTokens.length) {
        alignedWords.push({
          index: expItem.index,
          wordToFill: prevVal,
          isMatch: false,
        });
        continue;
      }

      const currentSpoken = spokenTokens[spokenIdx];
      const nextSpoken = spokenTokens[spokenIdx + 1];

      // Direct equivalence (e.g. "don't" === "don't", "dont" === "don't")
      if (areTokensEquivalent(currentSpoken, expClean)) {
        alignedWords.push({
          index: expItem.index,
          wordToFill: expItem.displayClean,
          isMatch: true,
        });
        newlyMatched++;
        spokenIdx++;
        continue;
      }

      // 2 spoken words match 1 contraction in subtitle (e.g. user said "do not" for expected "don't")
      if (nextSpoken && matchesContractionExpansion(currentSpoken, nextSpoken, expClean)) {
        alignedWords.push({
          index: expItem.index,
          wordToFill: expItem.displayClean,
          isMatch: true,
        });
        newlyMatched++;
        spokenIdx += 2;
        continue;
      }

      // 1 spoken word matches 2 words in subtitle (e.g. user said "don't" for expected ["do", "not"], or "gonna" for ["going", "to"])
      if (i + 1 < editableItems.length) {
        const nextExp = editableItems[i + 1];
        const nextIsPreCorrect = Boolean(preserveInputs[nextExp.index] && areTokensEquivalent(preserveInputs[nextExp.index], nextExp.clean));
        if (!nextIsPreCorrect && matchesContractionCompound(currentSpoken, expClean, nextExp.clean)) {
          alignedWords.push({
            index: expItem.index,
            wordToFill: expItem.displayClean,
            isMatch: true,
          });
          alignedWords.push({
            index: nextExp.index,
            wordToFill: nextExp.displayClean,
            isMatch: true,
          });
          newlyMatched += 2;
          i++; // skip next since handled
          spokenIdx++;
          continue;
        }
      }

      // Lookahead: user skipped current item (spoken word matches next expected item)
      const nextExp = editableItems[i + 1];
      if (nextExp && areTokensEquivalent(currentSpoken, nextExp.clean)) {
        alignedWords.push({
          index: expItem.index,
          wordToFill: preserveInputs[expItem.index] || '',
          isMatch: false,
        });
        continue;
      }

      // Lookahead: filler word spoken (next spoken word matches current expected item)
      if (nextSpoken && areTokensEquivalent(nextSpoken, expClean)) {
        spokenIdx++; // skip filler
        alignedWords.push({
          index: expItem.index,
          wordToFill: expItem.displayClean,
          isMatch: true,
        });
        newlyMatched++;
        spokenIdx++;
        continue;
      }

      // Spoken word differs from expected
      alignedWords.push({
        index: expItem.index,
        wordToFill: currentSpoken,
        isMatch: false,
      });
      spokenIdx++;
    }

    const fullAssembledText = editableItems
      .map(item => {
        const found = alignedWords.find(a => a.index === item.index);
        return found?.wordToFill || '';
      })
      .filter(Boolean)
      .join(' ');

    return {
      alignedWords,
      fullAssembledText,
      newlyMatched,
      preMatched,
      totalMatched: preMatched + newlyMatched,
    };
  };

  const isAlreadyCorrect = (item: ExpectedWordItem) => {
    const val = existingInputs[item.index];
    return Boolean(val && areTokensEquivalent(val, item.clean));
  };

  const isAlreadyFilled = (item: ExpectedWordItem) => {
    const val = existingInputs[item.index];
    return Boolean(val && val.trim().length > 0);
  };

  const hasPartialProgress = editableItems.some(isAlreadyFilled);

  // 1. Single word special handling (when user begins speaking or says 1 word, anchor to active / first unsolved slot without jumping ahead)
  if (spokenTokens.length === 1 && editableItems.length > 1) {
    const singleSpoken = spokenTokens[0];
    const firstUncorrectItem = editableItems.find(item => !isAlreadyCorrect(item));
    const activeItem =
      activeWordIndex !== undefined && activeWordIndex >= 0
        ? editableItems.find(item => item.index === activeWordIndex && !isAlreadyCorrect(item))
        : undefined;

    // Priority 1: Active unsolved word if it matches
    let targetItem: ExpectedWordItem | undefined;
    if (activeItem && areTokensEquivalent(singleSpoken, activeItem.clean)) {
      targetItem = activeItem;
    }

    // Priority 2: First unsolved word in sentence order if it matches
    if (!targetItem && firstUncorrectItem && areTokensEquivalent(singleSpoken, firstUncorrectItem.clean)) {
      targetItem = firstUncorrectItem;
    }

    // Priority 3: Preview live in-progress word right inside the active unsolved slot (or first unsolved slot)
    if (!targetItem) {
      targetItem = activeItem || firstUncorrectItem || editableItems[0];
    }

    if (targetItem) {
      const isMatch = areTokensEquivalent(singleSpoken, targetItem.clean);
      const alignedWords: AlignedWordResult[] = editableItems.map(item => {
        if (item.index === targetItem!.index) {
          return {
            index: item.index,
            wordToFill: isMatch ? item.displayClean : singleSpoken,
            isMatch,
          };
        }
        // Preserve all other squares
        const prevVal = existingInputs[item.index] || '';
        return {
          index: item.index,
          wordToFill: prevVal,
          isMatch: Boolean(prevVal && areTokensEquivalent(prevVal, item.clean)),
        };
      });

      const fullAssembledText = editableItems
        .map(item => {
          const found = alignedWords.find(a => a.index === item.index);
          return found?.wordToFill || '';
        })
        .filter(Boolean)
        .join(' ');

      return {
        alignedWords,
        fullAssembledText,
        matchedCount: alignedWords.filter(w => w.isMatch).length,
        totalEditableWords: editableItems.length,
        chosenTranscript: rawTranscript,
        isSingleWordMatch: true,
      };
    }
  }

  // 2. Full sentence hypothesis (from word 0, preserving any already-correct words)
  const fullResult = alignTokensSlice(0, existingInputs);

  // 3. Remainder hypothesis (starting from first not-yet-correct word, preserving existing inputs)
  const firstUncorrectIdx = editableItems.findIndex(item => !isAlreadyCorrect(item));
  let remainderStartIdx = firstUncorrectIdx !== -1 ? firstUncorrectIdx : 0;
  if (activeWordIndex !== undefined && activeWordIndex >= 0) {
    const actIdx = editableItems.findIndex(item => item.index === activeWordIndex);
    if (actIdx !== -1 && !isAlreadyCorrect(editableItems[actIdx])) {
      remainderStartIdx = actIdx;
    }
  }

  const remainderResult = hasPartialProgress
    ? alignTokensSlice(remainderStartIdx, existingInputs)
    : fullResult;

  // Mode decision:
  if (mode === 'full') {
    return {
      alignedWords: fullResult.alignedWords,
      fullAssembledText: fullResult.fullAssembledText,
      matchedCount: fullResult.totalMatched,
      totalEditableWords: editableItems.length,
      chosenTranscript: rawTranscript,
      isSingleWordMatch: false,
      isRemainderMatch: false,
    };
  }

  if (mode === 'remainder') {
    return {
      alignedWords: remainderResult.alignedWords,
      fullAssembledText: remainderResult.fullAssembledText,
      matchedCount: remainderResult.totalMatched,
      totalEditableWords: editableItems.length,
      chosenTranscript: rawTranscript,
      isSingleWordMatch: false,
      isRemainderMatch: true,
    };
  }

  // AUTO Mode: intelligently pick between full phrase or remainder
  // If full phrase matches at least as many words, or remainder didn't match anything new:
  const preferFull = fullResult.newlyMatched >= remainderResult.newlyMatched || remainderResult.newlyMatched === 0;
  const chosenResult = preferFull ? fullResult : remainderResult;

  return {
    alignedWords: chosenResult.alignedWords,
    fullAssembledText: chosenResult.fullAssembledText,
    matchedCount: chosenResult.totalMatched,
    totalEditableWords: editableItems.length,
    chosenTranscript: rawTranscript,
    isSingleWordMatch: false,
    isRemainderMatch: !preferFull,
  };
}

/**
 * Automatically detects whether text is predominantly Russian (Cyrillic) or English (Latin).
 */
export function detectLanguageFromText(text: string): 'ru-RU' | 'en-US' {
  const cyrillic = (text.match(/[\u0400-\u04FF]/g) || []).length;
  const latin = (text.match(/[a-zA-Z]/g) || []).length;
  return cyrillic > latin ? 'ru-RU' : 'en-US';
}

/**
 * Controller class managing Web Speech Recognition session
 * Fast response, interim results, smart silence auto-finalization, and dynamic language support.
 */
export class BrowserSpeechSession {
  private recognition: any = null;
  private isListening = false;
  private currentLanguage = 'en-US';
  private latestTranscript = '';
  private lastInterimDispatched = '';
  private resultDispatched = false;
  private silenceTimer: any = null;
  private safetyTimer: any = null;
  private stopFallbackTimer: any = null;
  private onResultCallback?: (result: SpeechRecognitionResultPayload) => void;
  private onErrorCallback?: (errorMessage: string, isPermissionError: boolean) => void;
  private onEndCallback?: () => void;
  private onStartCallback?: () => void;
  private onInterimCallback?: (interimText: string) => void;

  constructor(lang = 'en-US') {
    this.currentLanguage = lang;
  }

  private clearTimers() {
    if (this.silenceTimer) clearTimeout(this.silenceTimer);
    if (this.safetyTimer) clearTimeout(this.safetyTimer);
    if (this.stopFallbackTimer) clearTimeout(this.stopFallbackTimer);
    this.silenceTimer = null;
    this.safetyTimer = null;
    this.stopFallbackTimer = null;
  }

  private detachAndReleaseRecognition(mode: 'stop' | 'abort') {
    const rec = this.recognition;
    this.recognition = null;
    this.isListening = false;
    if (!rec) return;
    rec.onstart = null;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      if (mode === 'abort') {
        rec.abort();
      } else {
        rec.stop();
      }
    } catch {}
  }

  private dispatchFinalResult() {
    if (this.resultDispatched || !this.latestTranscript.trim()) return;
    this.resultDispatched = true;
    const finalStr = this.latestTranscript.trim();
    this.onResultCallback?.({
      rawTranscript: finalStr,
      alternatives: [finalStr],
      confidence: 0.9,
    });
  }

  public setLanguage(lang: string) {
    this.currentLanguage = lang;
    if (this.recognition) {
      this.recognition.lang = lang;
    }
  }

  public get language(): string {
    return this.currentLanguage;
  }

  public start(callbacks: {
    onStart: () => void;
    onResult: (result: SpeechRecognitionResultPayload) => void;
    onError: (errorMessage: string, isPermissionError: boolean) => void;
    onEnd: () => void;
    onInterim?: (interimText: string) => void;
  }): boolean {
    if (!isSpeechRecognitionSupported()) {
      callbacks.onError('Web Speech API не поддерживается вашим браузером.', false);
      return false;
    }

    // Tear down any previous SpeechRecognition instance completely so OS mic hardware is clean
    this.abort();

    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    const rec = new SpeechRecognition();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.currentLanguage;
    rec.maxAlternatives = 1;

    this.recognition = rec;
    this.onStartCallback = callbacks.onStart;
    this.onResultCallback = callbacks.onResult;
    this.onErrorCallback = callbacks.onError;
    this.onEndCallback = callbacks.onEnd;
    this.onInterimCallback = callbacks.onInterim;
    this.resultDispatched = false;
    this.latestTranscript = '';
    this.lastInterimDispatched = '';

    rec.onstart = () => {
      if (this.recognition !== rec) return;
      this.isListening = true;
      this.resultDispatched = false;
      this.latestTranscript = '';
      this.lastInterimDispatched = '';
      this.onStartCallback?.();

      this.clearTimers();
      this.safetyTimer = setTimeout(() => {
        if (this.recognition === rec && this.isListening && !this.latestTranscript) {
          this.stop();
          this.onErrorCallback?.('Речь не обнаружена. Для голосового ввода используйте Google Chrome.', false);
        }
      }, 10000);
    };

    rec.onresult = (event: any) => {
      if (this.recognition !== rec || !event.results || event.results.length === 0) return;

      let interim = '';
      let finalTranscript = '';

      for (let i = 0; i < event.results.length; i++) {
        const item = event.results[i];
        const piece = (item[0]?.transcript || '').trim();
        if (!piece) continue;
        if (item.isFinal) {
          finalTranscript = finalTranscript ? `${finalTranscript} ${piece}` : piece;
        } else {
          interim = interim ? `${interim} ${piece}` : piece;
        }
      }

      const activeText = (finalTranscript + (interim ? (finalTranscript ? ' ' : '') + interim : '')).trim();
      if (activeText) {
        this.latestTranscript = activeText;
        if (activeText !== this.lastInterimDispatched) {
          this.lastInterimDispatched = activeText;
          // Note: onInterimCallback may synchronously call this.abort() on instant completion
          this.onInterimCallback?.(activeText);
        }

        if (this.recognition !== rec) return;

        clearTimeout(this.safetyTimer);
        clearTimeout(this.silenceTimer);
        this.silenceTimer = setTimeout(() => {
          if (this.recognition !== rec) return;
          this.stop();
        }, 1400);
      }
    };

    rec.onerror = (event: any) => {
      if (this.recognition !== rec) return;
      this.clearTimers();
      const error = event.error;
      this.detachAndReleaseRecognition('abort');

      if (this.latestTranscript && !this.resultDispatched) {
        this.dispatchFinalResult();
        return;
      }

      if (error === 'no-speech') {
        this.onErrorCallback?.('Речь не распознана. Попробуйте сказать фразу ещё раз.', false);
      } else if (error === 'not-allowed') {
        this.onErrorCallback?.('Доступ к микрофону запрещён. Разрешите микрофон в настройках браузера.', true);
      } else if (error === 'service-not-allowed' || error === 'network') {
        this.onErrorCallback?.('Сервис распознавания недоступен в этом браузере. Используйте Google Chrome.', false);
      } else if (error === 'audio-capture') {
        this.onErrorCallback?.('Микрофон не обнаружен. Проверьте подключение микрофона.', false);
      } else if (error === 'aborted') {
        // User cancelled intentionally
      } else {
        this.onErrorCallback?.(`Для голосового ввода используйте Google Chrome (${error || 'попробуйте снова'})`, false);
      }
    };

    rec.onend = () => {
      if (this.recognition !== rec) return;
      this.clearTimers();
      this.recognition = null;
      this.isListening = false;
      if (this.latestTranscript && !this.resultDispatched) {
        this.dispatchFinalResult();
      }
      this.onEndCallback?.();
    };

    try {
      rec.start();
      return true;
    } catch {
      this.detachAndReleaseRecognition('abort');
      callbacks.onError('Не удалось запустить микрофон. Попробуйте ещё раз.', false);
      return false;
    }
  }

  public stop() {
    this.clearTimers();
    const rec = this.recognition;
    if (!rec) {
      this.isListening = false;
      return;
    }
    this.isListening = false;
    try {
      // Call rec.stop() (NOT abort) so Chrome finishes decoding the last spoken syllables and fires onresult + onend
      rec.stop();
    } catch {
      if (this.latestTranscript && !this.resultDispatched) {
        this.dispatchFinalResult();
      }
      this.detachAndReleaseRecognition('abort');
      this.onEndCallback?.();
      return;
    }
    // Safety fallback in case browser does not emit onend promptly after stop()
    this.stopFallbackTimer = setTimeout(() => {
      if (this.recognition === rec) {
        if (this.latestTranscript && !this.resultDispatched) {
          this.dispatchFinalResult();
        }
        this.detachAndReleaseRecognition('abort');
        this.onEndCallback?.();
      }
    }, 650);
  }

  public abort() {
    this.clearTimers();
    this.resultDispatched = true;
    this.latestTranscript = '';
    this.lastInterimDispatched = '';
    this.detachAndReleaseRecognition('abort');
  }

  public get active(): boolean {
    return this.isListening;
  }
}
