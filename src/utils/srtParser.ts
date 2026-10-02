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
    .replace(/\{[^}]+\}/g, '')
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
 * Converts raw subtitle cues into clean, perfectly timed dictation segments.
 * Preserves exact spoken audio boundaries without massive desyncing merges.
 */
export function processCuesIntoDictationSegments(
  cues: SubtitleCue[],
  options: { mergeShortSentences?: boolean; minWordsPerSegment?: number } = {}
): DictationSegment[] {
  const { mergeShortSentences = false } = options;
  if (cues.length === 0) return [];

  // Filter out empty or duplicate cues and sort by startTime
  const cleanCues = cues
    .filter(c => c.text && c.text.trim().length > 0 && c.endTime > c.startTime)
    .sort((a, b) => a.startTime - b.startTime);

  if (cleanCues.length === 0) return [];

  if (!mergeShortSentences) {
    return cleanCues.map((cue, index) => {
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
  }

  const segments: DictationSegment[] = [];
  let currentStart = cleanCues[0].startTime;
  let currentEnd = cleanCues[0].endTime;
  let accumulatedText = cleanCues[0].text.trim();

  for (let i = 1; i < cleanCues.length; i++) {
    const cue = cleanCues[i];
    const timeGap = cue.startTime - currentEnd;
    const currentWordCount = accumulatedText.split(/\s+/).filter(Boolean).length;
    
    // Only merge if the previous fragment was a single broken word/fragment,
    // and there is zero pause (continuous speech).
    const shouldMerge = timeGap >= -0.1 && timeGap <= 0.2 && currentWordCount <= 2 && (currentWordCount + cue.text.split(/\s+/).length <= 8);

    if (shouldMerge) {
      currentEnd = cue.endTime;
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

  return segments;
}
