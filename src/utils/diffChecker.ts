import { DictationSettings, SegmentEvaluation, TokenDiff } from '../types/dictation';

/**
 * Standard Levenshtein edit distance between two strings
 */
export function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

/**
 * Normalize word for comparison depending on strictness
 */
export function normalizeToken(word: string, settings: Pick<DictationSettings, 'strictPunctuation' | 'strictCapitalization'>): string {
  let res = word.trim();
  if (!settings.strictCapitalization) {
    res = res.toLowerCase();
  }
  if (!settings.strictPunctuation) {
    // Preserve internal apostrophe like don't, it's, but strip surrounding punctuation
    res = res.replace(/^[^\w']+|[^\w']+$/g, '');
  }
  return res;
}

/**
 * Extract spoken words from sentence, properly splitting words separated by punctuation without spaces (e.g. for...guidance -> ['for', 'guidance'])
 */
export function extractSpokenTokens(text: string): string[] {
  const cleaned = text.replace(/\[[^\]]*\]/g, ' ');
  const matches = cleaned.match(/[\w\u0400-\u04FF]+(?:['’][\w\u0400-\u04FF]+)*/g);
  return matches ? matches.filter(Boolean) : [];
}

/**
 * Align expected tokens with user typed tokens and generate diff
 */
export function evaluateTranscription(
  expectedText: string,
  userText: string,
  segmentId: string,
  settings: DictationSettings,
  replaysUsed = 0,
  hintsUsed = 0,
  timeSpentSeconds = 0
): SegmentEvaluation {
  const expectedTokens = extractSpokenTokens(expectedText);
  const userTokens = extractSpokenTokens(userText);

  const diffs: TokenDiff[] = [];
  let correctCount = 0;

  let uIdx = 0;
  for (let eIdx = 0; eIdx < expectedTokens.length; eIdx++) {
    const exp = expectedTokens[eIdx];
    const normExp = normalizeToken(exp, settings);

    if (uIdx >= userTokens.length) {
      diffs.push({
        expected: exp,
        status: 'missing',
      });
      continue;
    }

    const usr = userTokens[uIdx];
    const normUsr = normalizeToken(usr, settings);

    // Exact match according to settings
    if (normExp === normUsr) {
      diffs.push({
        expected: exp,
        actual: usr,
        status: 'correct',
        similarity: 1,
      });
      correctCount++;
      uIdx++;
    } else {
      // Check if user maybe typed a close typo
      const maxLen = Math.max(normExp.length, normUsr.length);
      const dist = levenshteinDistance(normExp, normUsr);
      const similarity = maxLen > 0 ? (maxLen - dist) / maxLen : 0;

      // Check if user skipped current word and next word matches
      const nextUsr = userTokens[uIdx + 1];
      const normNextUsr = nextUsr ? normalizeToken(nextUsr, settings) : null;

      // If next user word matches current expected, current user token might be extra
      // Or if current user matches next expected word, current expected was omitted
      const nextExp = expectedTokens[eIdx + 1];
      const normNextExp = nextExp ? normalizeToken(nextExp, settings) : null;

      if (normNextExp && normUsr === normNextExp) {
        // User skipped `exp`
        diffs.push({
          expected: exp,
          status: 'missing',
        });
      } else if (normNextUsr && normNextUsr === normExp) {
        // User inserted an extra word
        diffs.push({
          expected: `[${usr}]`,
          actual: usr,
          status: 'extra',
        });
        uIdx++;
        // Now check the matched one
        diffs.push({
          expected: exp,
          actual: nextUsr,
          status: 'correct',
          similarity: 1,
        });
        correctCount++;
        uIdx++;
      } else if (similarity >= 0.65 && maxLen >= 3) {
        diffs.push({
          expected: exp,
          actual: usr,
          status: 'typo',
          similarity,
        });
        uIdx++;
      } else {
        diffs.push({
          expected: exp,
          actual: usr,
          status: 'missing',
          similarity,
        });
        uIdx++;
      }
    }
  }

  // Any remaining leftover user tokens are extra
  while (uIdx < userTokens.length) {
    diffs.push({
      expected: '',
      actual: userTokens[uIdx],
      status: 'extra',
    });
    uIdx++;
  }

  const accuracyScore = Math.max(
    0,
    Math.min(100, Math.round((correctCount / Math.max(expectedTokens.length, 1)) * 100))
  );

  const isFullyCorrect = accuracyScore === 100 && diffs.every(d => d.status === 'correct');

  return {
    segmentId,
    userRawInput: userText,
    isFullyCorrect,
    accuracyScore,
    tokenDiffs: diffs,
    replaysUsed,
    hintsUsed,
    timeSpentSeconds,
  };
}
