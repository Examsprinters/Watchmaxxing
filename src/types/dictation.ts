export interface SubtitleCue {
  id: string;
  startTime: number; // in seconds
  endTime: number;   // in seconds
  text: string;
}

export interface WordTiming {
  word: string;
  punctuatedWord?: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: number;
}

export interface DictationSegment {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
  cleanText: string;
  words: string[];
  wordTimings?: WordTiming[];
  speaker?: number;
}

export interface Lesson {
  id: string;
  title: string;
  speaker: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Master';
  accent: string;
  category: 'Conversation' | 'Narrative' | 'Speech' | 'Science & Tech' | 'Documentary';
  durationSeconds: number;
  videoUrl: string;
  thumbnailUrl?: string;
  description: string;
  segments: DictationSegment[];
  russianSegments?: DictationSegment[];
  subtitleUrl?: string;
  ruSubtitleUrl?: string;
  hasLocalSubtitles?: boolean;
  isLocalVideo?: boolean;
  isYouTube?: boolean;
  youtubeId?: string;
  subtitlesSourceType?: 'url' | 'file';
  videoSourceType?: 'url' | 'file';
  seriesId?: string;
  seriesTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
}

export interface Series {
  id: string;
  title: string;
  originalTitle?: string;
  creator?: string;
  description: string;
  posterBadge: string;
  posterUrl: string;
  backdropUrl?: string;
  category: string;
  genres: string[];
  year: number | string;
  rating: string;
  accent: 'British' | 'American' | 'International';
  level: string;
  country?: string;
  status?: string;
  likes?: number;
  dislikes?: number;
  totalEpisodes: number;
  totalSeasons: number;
  isAvailable: boolean;
  episodes: Lesson[];
  mediaType?: 'series' | 'movie';
  hasLocalFiles?: boolean;
  originalSeriesId?: string;
  imdbId?: string;
}

export type TokenStatus = 'correct' | 'typo' | 'missing' | 'extra' | 'punctuation-diff';

export interface TokenDiff {
  expected: string;
  actual?: string;
  status: TokenStatus;
  similarity?: number;
}

export interface SegmentEvaluation {
  segmentId: string;
  userRawInput: string;
  isFullyCorrect: boolean;
  accuracyScore: number; // 0 - 100
  tokenDiffs: TokenDiff[];
  replaysUsed: number;
  hintsUsed: number;
  timeSpentSeconds: number;
}

export interface UserDictationState {
  currentSegmentIndex: number;
  completedSegments: Record<string, SegmentEvaluation>;
  isReviewMode: boolean;
}

export interface DictationSettings {
  playbackSpeed: number; // 0.5, 0.75, 1.0, 1.25, 1.5, 2.0
  isExplicitSpeedSelected?: boolean;
  difficultyMode: 'easy' | 'medium' | 'normal';
  autoReplayOnWrong: boolean;
  replayAfterCorrect?: boolean; // Replay phrase with subtitles after correct answer
  skipCompletedOnRewind?: boolean; // When rewinding in dictation mode, just watch completed cues without re-doing
  strictPunctuation: boolean;
  strictCapitalization: boolean;
  autoAdvanceOnSuccess: boolean;
  playbackLoopCount: number; // how many times to replay automatically before wait
  phraseEndTailSeconds?: number; // extra tail time (seconds) after cue endTime before pausing
}
