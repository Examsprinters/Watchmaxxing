import { DictationSegment, DictationSettings, SegmentEvaluation } from '../../types/dictation';

export type PlayerMode = 'watch' | 'practice';

export type SubtitleSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';

export const SUBTITLE_SIZES: SubtitleSize[] = ['sm', 'md', 'lg', 'xl', '2xl'];

export const SUBTITLE_SIZE_NAMES: Record<SubtitleSize, string> = {
  sm: 'Мелкий (14px)',
  md: 'Обычный (18px)',
  lg: 'Крупный (22px)',
  xl: 'Большой (26px)',
  '2xl': 'Огромный (30px)',
};

export const SUBTITLE_SIZE_CLASSES: Record<SubtitleSize, string> = {
  sm: 'text-sm sm:text-base px-3.5 py-1.5',
  md: 'text-base sm:text-lg px-5 py-2',
  lg: 'text-lg sm:text-xl px-6 py-2.5',
  xl: 'text-xl sm:text-2xl px-7 py-3',
  '2xl': 'text-2xl sm:text-3xl px-8 py-3.5',
};

export interface ParsedWordItem {
  index: number;
  raw: string;
  clean: string;
  displayClean: string;
  firstLetter: string;
  remainder: string;
  punct: string;
  prefixPunct: string;
  totalChars: number;
  fixedWidthRem: number;
  isSoundAnnotation: boolean;
  isPunctuation: boolean;
}

export interface VideoPlayerProps {
  videoUrl: string;
  segments: DictationSegment[];
  russianSegments?: DictationSegment[];
  activeSegmentIndex: number;
  onSelectSegment: (index: number) => void;
  evaluations: Record<string, SegmentEvaluation>;
  onSaveEvaluation: (evaluation: SegmentEvaluation) => void;
  onAdvanceNextSegment: () => void;
  playbackSpeed: number;
  onChangeSpeed: (speed: number) => void;
  settings: DictationSettings;
  onUpdateDifficulty?: (mode: 'easy' | 'medium' | 'normal') => void;
  onUpdateSettings?: (settings: DictationSettings) => void;
  onClose?: () => void;
  episodeTitle?: string;
  onNextEpisode?: () => void;
  onPrevEpisode?: () => void;
  onUpdateSegments?: (newSegments: DictationSegment[]) => void;
  onUpdateRussianSegments?: (newRuSegments: DictationSegment[]) => void;
  onChangeVideoUrl?: (newUrl: string, title?: string) => void;
  localVideoFile?: File | null;
}

export function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  }
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Splits a subtitle cue into word, contraction, sound annotation, and punctuation tokens.
 */
export function parseSegmentWords(segment?: DictationSegment): ParsedWordItem[] {
  if (!segment) return [];

  const rawTokens: string[] = [];
  const regex = /\[[^\]]*\]|[\w\u0400-\u04FF]+(?:['’][\w\u0400-\u04FF]+)*|[«»"“”‘’\(\)]|\.{2,}|[^\s\w\u0400-\u04FF«»"“”‘’\(\)\[\]]+/g;
  let match;
  while ((match = regex.exec(segment.text.trim())) !== null) {
    if (match[0]) rawTokens.push(match[0]);
  }

  return rawTokens.map((raw, index) => {
    const trimmedRaw = raw.trim();
    const isSoundAnnotation = trimmedRaw.startsWith('[') && trimmedRaw.endsWith(']');
    const isWord = /[\w\u0400-\u04FF]/.test(trimmedRaw) && !isSoundAnnotation;
    const isPunctuation = !isWord && !isSoundAnnotation;

    if (isPunctuation) {
      return {
        index,
        raw,
        clean: '',
        displayClean: trimmedRaw,
        firstLetter: '',
        remainder: '',
        punct: '',
        prefixPunct: '',
        totalChars: trimmedRaw.length,
        fixedWidthRem: Math.max(2.2, 1.4 + trimmedRaw.length * 0.55),
        isSoundAnnotation: false,
        isPunctuation: true,
      };
    }

    if (isSoundAnnotation) {
      return {
        index,
        raw,
        clean: '',
        displayClean: trimmedRaw,
        firstLetter: '',
        remainder: '',
        punct: '',
        prefixPunct: '',
        totalChars: trimmedRaw.length,
        fixedWidthRem: Math.max(3.4, 2.0 + trimmedRaw.length * 0.75),
        isSoundAnnotation: true,
        isPunctuation: false,
      };
    }

    const clean = trimmedRaw.toLowerCase().replace(/’/g, "'").replace(/[^\w\u0400-\u04FF']/g, '');
    const firstLetter = trimmedRaw[0] || '';
    const remainder = trimmedRaw.slice(1);

    return {
      index,
      raw,
      clean,
      displayClean: trimmedRaw,
      firstLetter,
      remainder,
      punct: '',
      prefixPunct: '',
      totalChars: trimmedRaw.length,
      fixedWidthRem: Math.max(3.4, 2.0 + trimmedRaw.length * 0.75),
      isSoundAnnotation: false,
      isPunctuation: false,
    };
  });
}
