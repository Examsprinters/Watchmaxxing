import { DictationSegment, SubtitleCue } from '../types/dictation';

/**
 * Parses time format HH:MM:SS,mmm or HH:MM:SS.mmm into seconds
 */
export function parseTimestamp(timeStr: string): number {
  const cleanStr = timeStr.trim().replace(',', '.');
  const parts = cleanStr.split(':');
  
  if (parts.length === 3) {
    const hours = parseFloat(parts[0]);
    const minutes = parseFloat(parts[1]);
    const seconds = parseFloat(parts[2]);
    return hours * 3600 + minutes * 60 + seconds;
  } else if (parts.length === 2) {
    const minutes = parseFloat(parts[0]);
    const seconds = parseFloat(parts[1]);
    return minutes * 60 + seconds;
  }
  return parseFloat(cleanStr) || 0;
}

/**
 * Strips HTML formatting tags from subtitle text (e.g. <i>, <b>, <font color="...">)
 */
export function stripSubtitleTags(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/\{[^}]*\}/g, '')
    .replace(/[♪♫#*\\]/g, '')
    .replace(/^[\s\-–—>»]+/, '')
    .replace(/[\[\](){}]/g, '')
    .replace(/\r\n/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses SRT format text into raw subtitle cues
 */
export function parseSRT(srtContent: string): SubtitleCue[] {
  const normalized = srtContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n\s*\n/);
  const cues: SubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.trim().split('\n');
    if (lines.length < 2) continue;

    let timeLineIndex = 1;
    if (lines[0].includes('-->')) {
      timeLineIndex = 0;
    }

    const timeLine = lines[timeLineIndex];
    if (!timeLine || !timeLine.includes('-->')) continue;

    const [startStr, endStr] = timeLine.split('-->').map(s => s.trim().split(' ')[0]);
    const startTime = parseTimestamp(startStr);
    const endTime = parseTimestamp(endStr);

    const textLines = lines.slice(timeLineIndex + 1);
    const rawText = stripSubtitleTags(textLines.join(' '));

    if (rawText.length > 0 && endTime > startTime) {
      cues.push({
        id: `cue-${cues.length + 1}`,
        startTime,
        endTime,
        text: rawText,
      });
    }
  }

  return cues;
}

/**
 * Parses WebVTT format text into raw subtitle cues
 */
export function parseVTT(vttContent: string): SubtitleCue[] {
  const normalized = vttContent.replace(/^WEBVTT[^\n]*\n+/i, '').replace(/\r\n/g, '\n');
  return parseSRT(normalized);
}

/**
 * Ensures that no dictation segment ever exceeds 2 lines of text (max 8-10 words).
 * Splits long run-on sentences, monologues, or multiple sentences into bite-sized phrases.
 */
export function normalizeSegmentsToMaxTwoLines(rawSegments: DictationSegment[]): DictationSegment[] {
  if (!rawSegments || rawSegments.length === 0) return [];
  const normalized: DictationSegment[] = [];

  for (const seg of rawSegments) {
    const text = (seg.text || '').trim();
    if (!text) continue;

    const words = text.split(/\s+/).filter(Boolean);
    const hasMultipleSentences = /[.!?]\s+[A-ZА-Я0-9]/.test(text);

    // If segment is already short (<= 10 words, <= 65 chars, and no multiple sentences in one cue), keep it
    if (words.length <= 10 && text.length <= 65 && !hasMultipleSentences) {
      normalized.push({
        ...seg,
        index: normalized.length,
        id: `seg-${normalized.length + 1}`,
      });
      continue;
    }

    // Split into bite-sized 1-2 line chunks (max 7-10 words) respecting punctuation
    const chunks: string[] = [];
    let currentWords: string[] = [];

    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      currentWords.push(w);
      const isSentenceEnd = /[.!?]$/.test(w);
      const isClauseEnd = /[,;:]$/.test(w) && currentWords.length >= 4;
      const isLimit = currentWords.length >= 9;
      const isLast = i === words.length - 1;

      const nextWord = i < words.length - 1 ? words[i + 1].toLowerCase() : '';
      const isConjunctionNext = currentWords.length >= 6 && ['and', 'but', 'or', 'so', 'because', 'when', 'if', 'then', 'that', 'which', 'who', 'while'].includes(nextWord);

      if (isSentenceEnd || isClauseEnd || isLimit || isConjunctionNext || isLast) {
        const joined = currentWords.join(' ').trim();
        if (joined) chunks.push(joined);
        currentWords = [];
      }
    }

    const totalDuration = Math.max(0.8, seg.endTime - seg.startTime);
    const totalChars = chunks.reduce((acc, c) => acc + c.length, 0);
    let currentStart = seg.startTime;

    for (let i = 0; i < chunks.length; i++) {
      const chunkText = chunks[i];
      if (!chunkText) continue;
      const chunkWeight = totalChars > 0 ? chunkText.length / totalChars : 1 / chunks.length;
      const chunkDuration = Math.max(0.6, totalDuration * chunkWeight);
      const chunkEnd = i === chunks.length - 1 ? seg.endTime : Math.min(seg.endTime, currentStart + chunkDuration);

      const start = Math.round(currentStart * 100) / 100;
      const end = Math.round(Math.max(chunkEnd, start + 0.6) * 100) / 100;
      const chunkWords = chunkText.split(/\s+/).filter(Boolean);

      normalized.push({
        id: `seg-${normalized.length + 1}`,
        index: normalized.length,
        startTime: start,
        endTime: end,
        text: chunkText,
        cleanText: chunkText.replace(/[^\w\s']/gi, '').toLowerCase(),
        words: chunkWords,
      });

      currentStart = end;
    }
  }

  return normalized;
}

/**
 * Converts raw subtitle cues into clean, perfectly timed dictation segments.
 * Preserves exact spoken audio boundaries without massive desyncing merges.
 */
export function processCuesIntoDictationSegments(
  cues: SubtitleCue[],
  options: { mergeShortSentences?: boolean; minWordsPerSegment?: number; keepFullSentences?: boolean } = {}
): DictationSegment[] {
  const { mergeShortSentences = false, keepFullSentences = false } = options;
  if (cues.length === 0) return [];

  // Filter out empty or duplicate cues and sort by startTime
  const cleanCues = cues
    .filter(c => c.text && c.text.trim().length > 0 && c.endTime > c.startTime)
    .sort((a, b) => a.startTime - b.startTime);

  if (cleanCues.length === 0) return [];

  let rawResult: DictationSegment[] = [];

  if (!mergeShortSentences) {
    rawResult = cleanCues.map((cue, index) => {
      const clean = cue.text.trim();
      const words = clean.split(/\s+/).filter(Boolean);
      return {
        id: `seg-${index + 1}`,
        index,
        startTime: Math.round(cue.startTime * 100) / 100,
        endTime: Math.round(cue.endTime * 100) / 100,
        text: clean,
        cleanText: clean.replace(/[^\w\s']/gi, '').toLowerCase(),
        words,
      };
    });
  } else {
    const segments: DictationSegment[] = [];
    let currentStart = cleanCues[0].startTime;
    let currentEnd = cleanCues[0].endTime;
    let accumulatedText = cleanCues[0].text.trim();

    for (let i = 1; i < cleanCues.length; i++) {
      const cue = cleanCues[i];
      const timeGap = cue.startTime - currentEnd;
      const isTerminal = /[.!?]$/.test(accumulatedText.trim());

      // Check if duplicate or prefix
      if (cue.text.trim().toLowerCase() === accumulatedText.trim().toLowerCase()) {
        currentEnd = Math.max(currentEnd, cue.endTime);
        continue;
      }
      if (cue.text.trim().startsWith(accumulatedText.trim())) {
        accumulatedText = cue.text.trim();
        currentEnd = Math.max(currentEnd, cue.endTime);
        continue;
      }

      // Merge into full complete sentences unless previous ended with terminal punctuation (.!?) or there is a gap > 1.2s
      const shouldMerge = !isTerminal && timeGap <= 1.2;

      if (shouldMerge) {
        currentEnd = Math.max(currentEnd, cue.endTime);
        accumulatedText += ' ' + cue.text.trim();
      } else {
        const clean = accumulatedText.trim();
        if (clean.length > 0) {
          segments.push({
            id: `seg-${segments.length + 1}`,
            index: segments.length,
            startTime: Math.round(currentStart * 100) / 100,
            endTime: Math.round(currentEnd * 100) / 100,
            text: clean,
            cleanText: clean.replace(/[^\w\s']/gi, '').toLowerCase(),
            words: clean.split(/\s+/).filter(Boolean),
          });
        }

        currentStart = cue.startTime;
        currentEnd = cue.endTime;
        accumulatedText = cue.text.trim();
      }
    }

    if (accumulatedText.trim().length > 0) {
      const clean = accumulatedText.trim();
      segments.push({
        id: `seg-${segments.length + 1}`,
        index: segments.length,
        startTime: Math.round(currentStart * 100) / 100,
        endTime: Math.round(currentEnd * 100) / 100,
        text: clean,
        cleanText: clean.replace(/[^\w\s']/gi, '').toLowerCase(),
        words: clean.split(/\s+/).filter(Boolean),
      });
    }

    rawResult = segments;
  }

  if (keepFullSentences) {
    return rawResult;
  }

  return normalizeSegmentsToMaxTwoLines(rawResult);
}
