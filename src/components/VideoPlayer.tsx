import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import Hls from 'hls.js';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Volume2, 
  VolumeX, 
  Gauge, 
  CheckCircle2, 
  CornerDownLeft, 
  Lightbulb, 
  Maximize, 
  Minimize,
  Sliders,
  Check,
  Subtitles,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Settings as SettingsIcon,
  X,
  Tv,
  HelpCircle,
  Film,
  BookOpen,
  Languages,
  SkipForward,
  SkipBack,
  Upload,
  Mic,
  Square,
  Loader2,
  Keyboard,
  Headphones,
  MoreHorizontal,
  List,
  Youtube
} from 'lucide-react';
import { QuickSubtitleModal } from './QuickSubtitleModal';
import { DictationSegment, DictationSettings, SegmentEvaluation } from '../types/dictation';
import { evaluateTranscription } from '../utils/diffChecker';
import { PlayerControlsHelpModal } from './PlayerControlsHelpModal';
import { LeftTimecodesPopup } from './LeftTimecodesPopup';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../utils/srtParser';
import { isYouTubeUrl, extractYouTubeId, loadYouTubeIFrameAPI } from '../utils/youtubeService';
import { 
  isSpeechRecognitionSupported, 
  requestMicrophonePermission,
  BrowserSpeechSession, 
  alignTranscriptWithExpected, 
  VoiceState, 
  AlignedWordResult,
  detectLanguageFromText 
} from '../utils/speechRecognition';

export type PlayerMode = 'watch' | 'practice';

interface VideoPlayerProps {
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

type SubtitleSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';

const SUBTITLE_SIZES: SubtitleSize[] = ['sm', 'md', 'lg', 'xl', '2xl'];

const SUBTITLE_SIZE_NAMES: Record<SubtitleSize, string> = {
  sm: 'Мелкий (14px)',
  md: 'Обычный (18px)',
  lg: 'Крупный (22px)',
  xl: 'Большой (26px)',
  '2xl': 'Огромный (30px)',
};

const SUBTITLE_SIZE_CLASSES: Record<SubtitleSize, string> = {
  sm: 'text-sm sm:text-base px-3.5 py-1.5',
  md: 'text-base sm:text-lg px-5 py-2',
  lg: 'text-lg sm:text-xl px-6 py-2.5',
  xl: 'text-xl sm:text-2xl px-7 py-3',
  '2xl': 'text-2xl sm:text-3xl px-8 py-3.5',
};

function formatTime(seconds: number): string {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  }
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const VideoPlayer: React.FC<VideoPlayerProps> = ({
  videoUrl,
  segments,
  russianSegments,
  activeSegmentIndex,
  onSelectSegment,
  evaluations,
  onSaveEvaluation,
  onAdvanceNextSegment,
  playbackSpeed,
  onChangeSpeed,
  settings,
  onUpdateDifficulty,
  onUpdateSettings,
  onClose,
  episodeTitle,
  onNextEpisode,
  onPrevEpisode,
  onUpdateSegments,
  onUpdateRussianSegments,
  onChangeVideoUrl,
  localVideoFile,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const hideControlsTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isInitialSeekDone = useRef<boolean>(false);
  const enSubFileInputRef = useRef<HTMLInputElement | null>(null);
  const ruSubFileInputRef = useRef<HTMLInputElement | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement | null>(null);

  // YouTube integration state & refs
  const isYouTube = useMemo(() => isYouTubeUrl(videoUrl), [videoUrl]);
  const ytVideoId = useMemo(() => extractYouTubeId(videoUrl), [videoUrl]);
  const ytPlayerRef = useRef<any>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const isYtReadyRef = useRef<boolean>(false);
  const [ytEmbedError, setYtEmbedError] = useState<string | null>(null);
  const [ytNativeCaptionsEnabled, setYtNativeCaptionsEnabled] = useState<boolean>(false);
  const [ytNativeControlsEnabled, setYtNativeControlsEnabled] = useState<boolean>(false);
  const [isQuickSubModalOpen, setIsQuickSubModalOpen] = useState<boolean>(false);

  // Player Modes: 'practice' (интерактивный диктант) vs 'watch' (непрерывный просмотр без пауз)
  // If no subtitles are loaded yet, start in 'watch' mode so video plays smoothly
  const [playerMode, setPlayerMode] = useState<PlayerMode>(() => {
    return (segments && segments.length > 0) ? 'practice' : 'watch';
  });

  // Automatically ensure practice mode when segments arrive (unless explicitly in watch mode)
  useEffect(() => {
    if (segments && segments.length > 0) {
      setPlayerMode(prev => {
        if (prev === 'watch') {
          try {
            const saved = localStorage.getItem('dictalearn_player_mode');
            if (saved === 'watch') return 'watch';
          } catch {}
          return 'practice';
        }
        return prev;
      });
    }
  }, [segments]);

  // Explicit tracking for active phrase replay (both 1.0x and 0.75x slow repeat)
  const isReplayingCueRef = useRef<boolean>(false);
  const isReinforcementReplayRef = useRef<boolean>(false);
  const isSeekingToReplayStartRef = useRef<boolean>(false);
  const hasAdvancedCurrentSegmentRef = useRef<boolean>(false);
  const isTransitioningRef = useRef<boolean>(false);
  const replayStartTimeRef = useRef<number>(0);
  const replayEndTimeRef = useRef<number>(0);
  const replayStartedAtRef = useRef<number>(0);
  const autoAdvanceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const completionHoldTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isCompletionHoldRef = useRef<boolean>(false);
  const replayPlayRetryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const micSettleTimerRef = useRef<NodeJS.Timeout | null>(null);
  const lastMicClosedAtRef = useRef<number>(0);
  const currentTimeRef = useRef<number>(0);
  const lastUiTimeUpdateRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      if (completionHoldTimerRef.current) {
        clearTimeout(completionHoldTimerRef.current);
        completionHoldTimerRef.current = null;
      }
      if (replayPlayRetryTimerRef.current) {
        clearTimeout(replayPlayRetryTimerRef.current);
        replayPlayRetryTimerRef.current = null;
      }
      if (micSettleTimerRef.current) {
        clearTimeout(micSettleTimerRef.current);
        micSettleTimerRef.current = null;
      }
    };
  }, []);

  // Secondary Subtitle Track State (Russian)
  const [localRussianSegments, setLocalRussianSegments] = useState<DictationSegment[]>(() => {
    return (russianSegments && russianSegments.length > 0) ? russianSegments : [];
  });

  useEffect(() => {
    if (russianSegments && russianSegments.length > 0) {
      setLocalRussianSegments(russianSegments);
    }
  }, [russianSegments]);

  // Independent Subtitle Checkbox Flags (Default: OFF, persisted in localStorage)
  const [showEnSubtitles, setShowEnSubtitles] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_show_en_subs');
      if (saved === null) return false; // Default: OFF
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [showRuSubtitles, setShowRuSubtitles] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_show_ru_subs');
      if (saved === null) return false; // Default: OFF
      return saved === 'true';
    } catch {
      return false;
    }
  });
  const [isSubtitleMenuOpen, setIsSubtitleMenuOpen] = useState<boolean>(false);
  const [isDraggingSubOverPlayer, setIsDraggingSubOverPlayer] = useState<boolean>(false);

  // User's selected subtitle tracks preference (persisted across sessions and mode switches)
  const selectedSubtracksRef = useRef<{ en: boolean; ru: boolean }>({
    en: (() => {
      try {
        const saved = localStorage.getItem('dictalearn_show_en_subs');
        return saved === 'true';
      } catch {
        return false;
      }
    })(),
    ru: (() => {
      try {
        const saved = localStorage.getItem('dictalearn_show_ru_subs');
        return saved === 'true';
      } catch {
        return false;
      }
    })(),
  });

  // Player Help Modal State (Borderless Liquid Glass)
  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);

  // Autoplay next episode (A key)
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(true);

  // Autopause when leaving tab (P key)
  const [autoPauseOnTabSwitch, setAutoPauseOnTabSwitch] = useState<boolean>(true);

  // Player State
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(1.0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [showSubtitlesCC, setShowSubtitlesCC] = useState<boolean>(false);
  const [hoverScrubTime, setHoverScrubTime] = useState<number | null>(null);
  const [hoverScrubPercent, setHoverScrubPercent] = useState<number>(0);
  const [isDraggingScrubber, setIsDraggingScrubber] = useState<boolean>(false);
  const [playPauseIndicator, setPlayPauseIndicator] = useState<'play' | 'pause' | null>(null);

  // Liquid Glass Settings Menu State
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_subtitle_size') as SubtitleSize;
      if (saved && SUBTITLE_SIZES.includes(saved)) return saved;
    } catch {}
    return 'md';
  });

  // Dictation state per subtitle cue
  const [autoPauseEnabled, setAutoPauseEnabled] = useState<boolean>(true);
  const [replayAfterCorrect, setReplayAfterCorrect] = useState<boolean>(() => {
    return settings.replayAfterCorrect !== undefined ? settings.replayAfterCorrect : true;
  });

  // Sync replayAfterCorrect with external settings updates
  useEffect(() => {
    if (settings.replayAfterCorrect !== undefined) {
      setReplayAfterCorrect(settings.replayAfterCorrect);
    }
  }, [settings.replayAfterCorrect]);

  // Skip already completed cues when rewinding (default true, can be toggled in settings)
  const [skipCompletedOnRewind, setSkipCompletedOnRewind] = useState<boolean>(() => {
    return settings.skipCompletedOnRewind !== undefined ? settings.skipCompletedOnRewind : true;
  });

  useEffect(() => {
    if (settings.skipCompletedOnRewind !== undefined) {
      setSkipCompletedOnRewind(settings.skipCompletedOnRewind);
    }
  }, [settings.skipCompletedOnRewind]);

  const [showPracticeOverlay, setShowPracticeOverlay] = useState<boolean>(false);
  const [userInput, setUserInput] = useState<string>('');
  const userInputRef = useRef<string>(userInput);
  userInputRef.current = userInput;
  const [hintsRevealed, setHintsRevealed] = useState<number>(0);
  const [replaysCount, setReplaysCount] = useState<number>(0);
  const [currentDiff, setCurrentDiff] = useState<SegmentEvaluation | null>(null);
  const [showCheckmark, setShowCheckmark] = useState<boolean>(false);
  const [isReinforcementReplay, setIsReinforcementReplay] = useState<boolean>(false);
  const [isCompletionHold, setIsCompletionHold] = useState<boolean>(false);

  const clearCompletionHold = useCallback(() => {
    if (completionHoldTimerRef.current) {
      clearTimeout(completionHoldTimerRef.current);
      completionHoldTimerRef.current = null;
    }
    isCompletionHoldRef.current = false;
    setIsCompletionHold(false);
  }, []);

  // Voice Mode State (100% local, browser speech recognition)
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [voiceErrorMessage, setVoiceErrorMessage] = useState<string | null>(null);
  const [voiceLanguage, setVoiceLanguage] = useState<'en-US' | 'ru-RU'>('en-US');
  const [interimVoiceText, setInterimVoiceText] = useState<string>('');
  const isLanguageUserOverriddenRef = useRef<boolean>(false);
  const speechSessionRef = useRef<BrowserSpeechSession | null>(null);

  // Practice Input Method: 'type' (Напечатать) or 'voice' (Озвучить)
  const [practiceInputMethod, setPracticeInputMethod] = useState<'type' | 'voice'>('type');
  const practiceInputMethodRef = useRef<'type' | 'voice'>(practiceInputMethod);
  practiceInputMethodRef.current = practiceInputMethod;

  // Subtitle synchronization offset (in seconds, e.g. -0.2s or +0.1s)
  const [subtitleOffset, setSubtitleOffset] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_sub_offset');
      return saved ? parseFloat(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });
  const [syncFeedbackBadge, setSyncFeedbackBadge] = useState<string | null>(null);

  const handleUpdateSubtitleOffset = useCallback((delta: number) => {
    setSubtitleOffset(prev => {
      const next = Math.round((prev + delta) * 10) / 10;
      try {
        localStorage.setItem('dictalearn_sub_offset', next.toString());
      } catch {}
      setSyncFeedbackBadge(`Синхронизация: ${next >= 0 ? '+' : ''}${next.toFixed(1)}с`);
      setTimeout(() => setSyncFeedbackBadge(null), 1500);
      return next;
    });
  }, []);

  const handleResetSubtitleOffset = useCallback(() => {
    setSubtitleOffset(0);
    try {
      localStorage.setItem('dictalearn_sub_offset', '0');
    } catch {}
    setSyncFeedbackBadge('Синхронизация: 0.0с (сброс)');
    setTimeout(() => setSyncFeedbackBadge(null), 1500);
  }, []);

  const phraseEndTailSeconds = settings.phraseEndTailSeconds ?? 0;

  // Compute cue endTime with optional tail padding, capped so it never bleeds into the next phrase
  const getEffectiveCueEndTime = useCallback((segIndex: number): number => {
    const seg = segments[segIndex];
    if (!seg) return 0;
    const rawEnd = seg.endTime + subtitleOffset;
    if (phraseEndTailSeconds <= 0) return rawEnd;
    const nextSeg = segments[segIndex + 1];
    if (nextSeg) {
      const nextStart = nextSeg.startTime + subtitleOffset;
      if (nextStart > rawEnd) {
        return Math.min(rawEnd + phraseEndTailSeconds, Math.max(rawEnd, nextStart - 0.05));
      }
    }
    return rawEnd + phraseEndTailSeconds;
  }, [segments, subtitleOffset, phraseEndTailSeconds]);

  const activeSegment = segments[activeSegmentIndex];
  const isCurrentSegmentCompleted = Boolean(activeSegment && evaluations[activeSegment.id]?.isFullyCorrect);

  // Redo / reset a completed segment if user wishes to re-type it
  const handleRedoSegment = useCallback(() => {
    if (!activeSegment) return;
    onSaveEvaluation({
      segmentId: activeSegment.id,
      userRawInput: '',
      isFullyCorrect: false,
      accuracyScore: 0,
      tokenDiffs: [],
      replaysUsed: 0,
      hintsUsed: 0,
      timeSpentSeconds: 0,
    });
    setUserInput('');
    setWordInputs({});
    setActiveWordIndex(0);
    setRevealedWordIndices(new Set());
    setCurrentDiff(null);
    setHintsRevealed(0);
    setVoiceState('idle');
    setVoiceErrorMessage(null);
    voiceCompletionTriggeredRef.current = false;
    clearCompletionHold();
    speechSessionRef.current?.abort();
    setShowPracticeOverlay(true);
    setSyncFeedbackBadge('Фраза сброшена: введите слова заново');
    setTimeout(() => setSyncFeedbackBadge(null), 1500);
  }, [activeSegment, onSaveEvaluation, clearCompletionHold]);

  // Difficulty level ('easy' shows translucent word squares with first letters and word count)
  const difficulty = settings.difficultyMode || 'easy';

  // Interactive In-Place Word State for Easy Mode
  const [wordInputs, setWordInputs] = useState<Record<number, string>>({});
  const [activeWordIndex, setActiveWordIndex] = useState<number>(0);
  const [revealedWordIndices, setRevealedWordIndices] = useState<Set<number>>(new Set());
  const wordInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const wordInputsRef = useRef<Record<number, string>>(wordInputs);
  wordInputsRef.current = wordInputs;
  const revealedWordIndicesRef = useRef<Set<number>>(revealedWordIndices);
  revealedWordIndicesRef.current = revealedWordIndices;
  const activeWordIndexRef = useRef<number>(activeWordIndex);
  activeWordIndexRef.current = activeWordIndex;

  // Push-to-talk and hotkey tracking refs
  const vKeyDownTimeRef = useRef<number>(0);
  const isPushToTalkRef = useRef<boolean>(false);
  const [voiceTargetMode, setVoiceTargetMode] = useState<'auto' | 'full' | 'remainder'>('auto');
  const voiceTargetModeRef = useRef<'auto' | 'full' | 'remainder'>('auto');
  voiceTargetModeRef.current = voiceTargetMode;
  const voiceBaseInputsRef = useRef<Record<number, string>>({});
  const voiceBaseTextRef = useRef<string>('');
  const voiceCompletionTriggeredRef = useRef<boolean>(false);
  const interimThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cleanly tear down active mic capture and record timestamp so CoreAudio/Bluetooth settles before video replay
  const releaseVoiceMicrophone = useCallback(() => {
    if (interimThrottleTimerRef.current) {
      clearTimeout(interimThrottleTimerRef.current);
      interimThrottleTimerRef.current = null;
    }
    const wasActive = Boolean(speechSessionRef.current?.active);
    if (speechSessionRef.current) {
      speechSessionRef.current.abort();
    }
    if (wasActive) {
      lastMicClosedAtRef.current = Date.now();
    }
    setVoiceState('idle');
    setInterimVoiceText('');
  }, []);

  // Words and punctuation breakdown for in-place typing
  const parsedWords = useMemo(() => {
    if (!activeSegment) return [];

    // Split text into tokens:
    // 1. Bracketed sound annotations like [chuckles] or [car engine revving]
    // 2. Spoken words: letters & digits with internal contractions like couldn't, you've, don't, что-то
    // 3. Quotes, ellipses (...), and other punctuation marks
    const rawTokens: string[] = [];
    const regex = /\[[^\]]*\]|[\w\u0400-\u04FF]+(?:['’][\w\u0400-\u04FF]+)*|[«»"“”‘’\(\)]|\.{2,}|[^\s\w\u0400-\u04FF«»"“”‘’\(\)\[\]]+/g;
    let match;
    while ((match = regex.exec(activeSegment.text.trim())) !== null) {
      if (match[0]) rawTokens.push(match[0]);
    }

    return rawTokens.map((raw, index) => {
      const trimmedRaw = raw.trim();
      const isSoundAnnotation = trimmedRaw.startsWith('[') && trimmedRaw.endsWith(']');
      const isWord = /[\w\u0400-\u04FF]/.test(trimmedRaw) && !isSoundAnnotation;
      const isPunctuation = !isWord && !isSoundAnnotation;

      if (isPunctuation) {
        // Punctuation always gets its own separate frame
        const fixedWidthRem = Math.max(2.2, 1.4 + trimmedRaw.length * 0.55);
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
          fixedWidthRem,
          isSoundAnnotation: false,
          isPunctuation: true,
        };
      }

      if (isSoundAnnotation) {
        const fixedWidthRem = Math.max(3.4, 2.0 + trimmedRaw.length * 0.75);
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
          fixedWidthRem,
          isSoundAnnotation: true,
          isPunctuation: false,
        };
      }

      // Standard spoken word: all punctuation has been cleanly extracted into its own frames
      const clean = trimmedRaw.toLowerCase().replace(/’/g, "'").replace(/[^\w\u0400-\u04FF']/g, '');
      const firstLetter = trimmedRaw[0] || '';
      const remainder = trimmedRaw.slice(1);
      const fixedWidthRem = Math.max(3.4, 2.0 + trimmedRaw.length * 0.75);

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
        fixedWidthRem,
        isSoundAnnotation: false,
        isPunctuation: false,
      };
    });
  }, [activeSegment]);

  const parsedWordsRef = useRef(parsedWords);
  parsedWordsRef.current = parsedWords;

  // Multi-tier focus helper guaranteeing immediate reliable focus on target word
  const focusWordInput = useCallback((index: number, selectAll = true) => {
    if (index < 0) return;
    const targetPw = parsedWordsRef.current[index];
    if (targetPw && (targetPw.isSoundAnnotation || targetPw.isPunctuation)) return;

    const tryFocus = () => {
      const el = wordInputRefs.current[index];
      if (el && document.body.contains(el)) {
        try {
          el.focus({ preventScroll: true });
          if (selectAll) {
            el.select();
          } else {
            el.setSelectionRange(el.value.length, el.value.length);
          }
          return true;
        } catch {
          return false;
        }
      }
      return false;
    };

    // 1. Immediate synchronous attempt
    if (tryFocus()) return;

    // 2. Next animation frame (runs immediately after React paint)
    requestAnimationFrame(() => {
      if (tryFocus()) return;
      // 3. Fallback short timeouts
      setTimeout(() => {
        if (tryFocus()) return;
        setTimeout(tryFocus, 40);
      }, 16);
    });
  }, []);

  // Keep word focus in sync when user is actively in typing mode, without stealing focus in hotkey mode
  useEffect(() => {
    if (!showPracticeOverlay || activeWordIndex < 0) return;
    if (difficulty !== 'easy' && difficulty !== 'medium') return;

    const activeEl = document.activeElement;
    const isCurrentlyTyping = activeEl && activeEl.getAttribute('data-word-input') === 'true';
    if (isCurrentlyTyping) {
      focusWordInput(activeWordIndex, true);
    }
  }, [activeWordIndex, showPracticeOverlay, difficulty, focusWordInput]);

  const isWordCorrect = useCallback((index: number, inputs = wordInputs) => {
    const pw = parsedWords[index];
    if (!pw) return false;
    // Punctuation frames and sound annotations are always considered solved/correct
    if (pw.isPunctuation || pw.isSoundAnnotation) return true;
    if (pw.clean.length === 0) return true;

    // Revealed by hint button or whole segment marked correct: always solved and green
    if (revealedWordIndices.has(index)) return true;
    if (activeSegment && evaluations[activeSegment.id]?.isFullyCorrect) return true;

    const typed = inputs[index];
    if (typed !== undefined) {
      const cleanTyped = typed.trim().toLowerCase().replace(/’/g, "'").replace(/[^\w\u0400-\u04FF']/g, '');
      const cleanExpected = pw.clean.replace(/’/g, "'");
      if (cleanTyped === cleanExpected) return true;
      if (difficulty === 'easy' && pw.firstLetter && (pw.firstLetter.toLowerCase() + cleanTyped) === cleanExpected) return true;
      return false;
    }

    return false;
  }, [parsedWords, wordInputs, difficulty, activeSegment, evaluations, revealedWordIndices]);

  const getAssembledSentence = useCallback((inputs = wordInputs) => {
    if (!activeSegment) return '';
    return parsedWords
      .filter(pw => !pw.isPunctuation && !pw.isSoundAnnotation)
      .map((pw) => {
        const rawVal = (inputs[pw.index] || '').trim();
        if (!rawVal) {
          if (pw.clean.length <= 1 && difficulty === 'easy') return pw.firstLetter;
          return '';
        }
        const cleanVal = rawVal.replace(/[^\w\u0400-\u04FF']/g, '');
        if (difficulty === 'easy') {
          if (cleanVal.toLowerCase().startsWith(pw.firstLetter.toLowerCase())) {
            return cleanVal;
          }
          return pw.firstLetter + cleanVal;
        }
        // In medium mode, the user types the full word without the first letter hint
        return cleanVal;
      }).join(' ');
  }, [activeSegment, parsedWords, wordInputs, difficulty]);

  // Check if any words have already been entered/filled in the current subtitle cue
  const hasPartialProgress = useMemo(() => {
    if (difficulty === 'easy' || difficulty === 'medium') {
      if (!parsedWords || parsedWords.length === 0) return false;
      return parsedWords.some(pw => {
        if (pw.isSoundAnnotation || pw.isPunctuation) return false;
        const val = (wordInputs[pw.index] || '').trim();
        return val.length > 0;
      });
    }
    return userInput.trim().length > 0;
  }, [difficulty, parsedWords, wordInputs, userInput]);

  // Auto-detect speech recognition language based on active subtitle segment
  useEffect(() => {
    if (activeSegment && !isLanguageUserOverriddenRef.current) {
      const detected = detectLanguageFromText(activeSegment.text);
      setVoiceLanguage(detected);
      if (speechSessionRef.current) {
        speechSessionRef.current.setLanguage(detected);
      }
    }
  }, [activeSegment]);

  // Toggle voice recognition language manually (EN <-> RU)
  const handleToggleVoiceLanguage = useCallback(() => {
    isLanguageUserOverriddenRef.current = true;
    setVoiceLanguage(prev => {
      const next = prev === 'en-US' ? 'ru-RU' : 'en-US';
      if (speechSessionRef.current) {
        speechSessionRef.current.setLanguage(next);
      }
      setSyncFeedbackBadge(`Язык микрофона: ${next === 'ru-RU' ? 'Русский (ru-RU)' : 'English (en-US)'}`);
      setTimeout(() => setSyncFeedbackBadge(null), 1800);
      return next;
    });
  }, []);

  // Currently spoken English subtitle (with smooth micro-padding to avoid flicker)
  const currentSpokenSubtitle = useMemo(() => {
    if (!showEnSubtitles || segments.length === 0) return null;
    return segments.find(
      s => currentTime >= (s.startTime + subtitleOffset - 0.05) && currentTime <= (s.endTime + subtitleOffset + 0.1)
    ) || null;
  }, [currentTime, subtitleOffset, showEnSubtitles, segments]);

  // Currently spoken Russian subtitle text from local subtitle file
  const currentRussianCueText = useMemo(() => {
    if (!showRuSubtitles || localRussianSegments.length === 0) return null;
    const match = localRussianSegments.find(
      s => currentTime >= (s.startTime + subtitleOffset - 0.05) && currentTime <= (s.endTime + subtitleOffset + 0.1)
    );
    if (match) return match.text;
    if (activeSegment) {
      const segMatch = localRussianSegments.find(
        s => Math.abs(s.startTime - activeSegment.startTime) < 1.0 || 
             (s.startTime >= activeSegment.startTime - 0.5 && s.endTime <= activeSegment.endTime + 0.5)
      );
      if (segMatch) return segMatch.text;
    }
    return null;
  }, [showRuSubtitles, localRussianSegments, currentTime, subtitleOffset, activeSegment]);

  // Handle uploading English subtitle file (.srt / .vtt)
  const handleUploadEnglishSubtitles = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) return;
      try {
        const isVtt = file.name.toLowerCase().endsWith('.vtt');
        const parsed = isVtt ? parseVTT(content) : parseSRT(content);
        const processed = processCuesIntoDictationSegments(parsed);

        if (processed.length === 0) {
          setSyncFeedbackBadge('Файл не содержит фраз субтитров');
        } else {
          if (onUpdateSegments) {
            onUpdateSegments(processed);
          }
          setShowEnSubtitles(true);
          selectedSubtracksRef.current.en = true;
          setSyncFeedbackBadge(`Английские субтитры добавлены (${processed.length} фраз)`);
        }
        setTimeout(() => setSyncFeedbackBadge(null), 2500);
      } catch (err) {
        setSyncFeedbackBadge('Ошибка чтения файла субтитров');
        setTimeout(() => setSyncFeedbackBadge(null), 2500);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, [onUpdateSegments]);

  // Handle uploading local video file (.mp4, .mkv, .webm, etc.)
  const handleUploadVideoFile = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const title = file.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');
    if (onChangeVideoUrl) {
      onChangeVideoUrl(url, title);
    }
    setSyncFeedbackBadge(`Загружено видео: ${title}`);
    setTimeout(() => setSyncFeedbackBadge(null), 2500);
    e.target.value = '';
  }, [onChangeVideoUrl]);

  // Handle uploading custom subtitle file (.srt / .vtt) for Russian track
  const handleUploadRussianSubtitles = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) return;
      try {
        const isVtt = file.name.toLowerCase().endsWith('.vtt');
        const parsed = isVtt ? parseVTT(content) : parseSRT(content);
        const processed = processCuesIntoDictationSegments(parsed);

        if (processed.length === 0) {
          setSyncFeedbackBadge('Файл не содержит фраз субтитров');
        } else {
          setLocalRussianSegments(processed);
          if (onUpdateRussianSegments) {
            onUpdateRussianSegments(processed);
          }
          setShowRuSubtitles(true);
          selectedSubtracksRef.current.ru = true;
          setSyncFeedbackBadge(`Русские субтитры добавлены (${processed.length} фраз)`);
        }
        setTimeout(() => setSyncFeedbackBadge(null), 2500);
      } catch (err) {
        setSyncFeedbackBadge('Ошибка чтения файла субтитров');
        setTimeout(() => setSyncFeedbackBadge(null), 2500);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }, [onUpdateRussianSegments]);

  // Handle Drag & Drop of subtitle or video files directly onto the VideoPlayer
  const handleDropFilesOnPlayer = useCallback((files: FileList | File[]) => {
    const fileList = Array.from(files);
    let subFile: File | null = null;
    let ruSubFile: File | null = null;
    let videoFile: File | null = null;

    fileList.forEach(file => {
      const name = file.name.toLowerCase();
      if (name.endsWith('.mp4') || name.endsWith('.mkv') || name.endsWith('.webm') || name.endsWith('.mov') || name.endsWith('.avi')) {
        videoFile = file;
      } else if (name.endsWith('.srt') || name.endsWith('.vtt') || name.endsWith('.txt')) {
        if (name.includes('ru') || name.includes('rus') || name.includes('russian')) {
          ruSubFile = file;
        } else {
          subFile = file;
        }
      }
    });

    const currentVideo = videoFile as File | null;
    if (currentVideo && onChangeVideoUrl) {
      const url = URL.createObjectURL(currentVideo);
      const title = currentVideo.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');
      onChangeVideoUrl(url, title);
      setSyncFeedbackBadge(`Загружено видео: ${title}`);
      setTimeout(() => setSyncFeedbackBadge(null), 3000);
    }

    const currentSub = subFile as File | null;
    if (currentSub) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        if (!content) return;
        try {
          const isVtt = currentSub.name.toLowerCase().endsWith('.vtt');
          const parsed = isVtt ? parseVTT(content) : parseSRT(content);
          const processed = processCuesIntoDictationSegments(parsed);
          if (processed.length > 0) {
            if (onUpdateSegments) {
              onUpdateSegments(processed);
            }
            setShowEnSubtitles(true);
            selectedSubtracksRef.current.en = true;
            setSyncFeedbackBadge(`Субтитры успешно загружены (${processed.length} фраз)`);
          } else {
            setSyncFeedbackBadge('Файл не содержит распознанных субтитров');
          }
          setTimeout(() => setSyncFeedbackBadge(null), 3000);
        } catch {
          setSyncFeedbackBadge('Ошибка парсинга субтитров');
          setTimeout(() => setSyncFeedbackBadge(null), 3000);
        }
      };
      reader.readAsText(currentSub);
    }

    const currentRuSub = ruSubFile as File | null;
    if (currentRuSub) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        if (!content) return;
        try {
          const isVtt = currentRuSub.name.toLowerCase().endsWith('.vtt');
          const parsed = isVtt ? parseVTT(content) : parseSRT(content);
          const processed = processCuesIntoDictationSegments(parsed);
          if (processed.length > 0) {
            setLocalRussianSegments(processed);
            if (onUpdateRussianSegments) {
              onUpdateRussianSegments(processed);
            }
            setShowRuSubtitles(true);
            selectedSubtracksRef.current.ru = true;
            setSyncFeedbackBadge(`Русские субтитры загружены (${processed.length} фраз)`);
          }
          setTimeout(() => setSyncFeedbackBadge(null), 3000);
        } catch {
          // ignore
        }
      };
      reader.readAsText(currentRuSub);
    }
  }, [onChangeVideoUrl, onUpdateSegments, onUpdateRussianSegments]);

  // Reliable playback starter for both YouTube IFrame API and HTML5 <video>
  // Waits briefly (~185ms) if the hardware microphone was just released so macOS CoreAudio/Bluetooth
  // switches back from HFP mic mode to stereo A2DP output without dropping video frames or stuttering.
  const startPlaybackAt = useCallback((options: {
    targetTime: number;
    speed: number;
    shouldSeek: boolean;
    shouldContinue?: () => boolean;
  }) => {
    const { targetTime, speed, shouldSeek, shouldContinue } = options;

    if (replayPlayRetryTimerRef.current) {
      clearTimeout(replayPlayRetryTimerRef.current);
      replayPlayRetryTimerRef.current = null;
    }
    if (micSettleTimerRef.current) {
      clearTimeout(micSettleTimerRef.current);
      micSettleTimerRef.current = null;
    }

    if (speechSessionRef.current?.active) {
      releaseVoiceMicrophone();
    }

    const executePlay = () => {
      if (shouldContinue && !shouldContinue()) return;

      if (isYouTube) {
        if (ytPlayerRef.current && isYtReadyRef.current) {
          const curRate = ytPlayerRef.current.getPlaybackRate?.();
          if (typeof curRate !== 'number' || Math.abs(curRate - speed) > 0.01) {
            ytPlayerRef.current.setPlaybackRate?.(speed);
          }
          if (shouldSeek) {
            ytPlayerRef.current.seekTo(targetTime, true);
            currentTimeRef.current = targetTime;
            setCurrentTime(targetTime);
          }
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);

          const ensureYtPlaying = (attempt: number) => {
            if (shouldContinue && !shouldContinue()) return;
            if (!ytPlayerRef.current) return;
            const st = ytPlayerRef.current.getPlayerState?.();
            if (st !== 1) {
              if (st !== 3) {
                ytPlayerRef.current.playVideo();
                setIsPlaying(true);
              }
              if (attempt < 5) {
                replayPlayRetryTimerRef.current = setTimeout(() => ensureYtPlaying(attempt + 1), 160);
              }
            }
          };
          replayPlayRetryTimerRef.current = setTimeout(() => ensureYtPlaying(1), 140);
        }
        return;
      }

      const video = videoRef.current;
      if (!video) return;

      if (Math.abs(video.playbackRate - speed) > 0.01) {
        video.playbackRate = speed;
      }
      if (shouldSeek) {
        video.currentTime = targetTime;
        currentTimeRef.current = targetTime;
        setCurrentTime(targetTime);
        const ensureHtml5Playing = () => {
          if (shouldContinue && !shouldContinue()) return;
          if (video.paused) {
            video.play().then(() => {
              if (!video.paused) setIsPlaying(true);
            }).catch(console.warn);
          }
        };
        video.addEventListener('seeked', ensureHtml5Playing, { once: true });
      }
      video.play().then(() => {
        if (!video.paused) setIsPlaying(true);
      }).catch(console.warn);
    };

    const sinceMicClosed = Date.now() - lastMicClosedAtRef.current;
    if (sinceMicClosed < 185) {
      if (shouldSeek) {
        currentTimeRef.current = targetTime;
        setCurrentTime(targetTime);
      }
      micSettleTimerRef.current = setTimeout(() => {
        micSettleTimerRef.current = null;
        executePlay();
      }, 185 - sinceMicClosed);
    } else {
      executePlay();
    }
  }, [isYouTube, releaseVoiceMicrophone]);

  // Helper: jump to a specific subtitle cue and play it
  const playCue = useCallback((index: number, speed = playbackSpeed, forceSeek = false) => {
    if (index < 0 || index >= segments.length) return;

    const isDifferentSegment = index !== activeSegmentIndex;
    const seg = segments[index];
    onSelectSegment(index);
    if (isDifferentSegment) {
      setUserInput('');
      setWordInputs({});
      setActiveWordIndex(0);
      setRevealedWordIndices(new Set());
      setCurrentDiff(null);
      setHintsRevealed(0);
      setVoiceErrorMessage(null);
      voiceCompletionTriggeredRef.current = false;
      releaseVoiceMicrophone();
    }
    if (playerMode === 'practice') {
      setShowPracticeOverlay(true);
      focusWordOrTextInput();
    }
    clearCompletionHold();
    setShowCheckmark(false);
    setIsReinforcementReplay(false);
    isReinforcementReplayRef.current = false;
    isReplayingCueRef.current = false;
    isSeekingToReplayStartRef.current = false;
    hasAdvancedCurrentSegmentRef.current = false;
    isTransitioningRef.current = false;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }

    const targetStartTime = Math.max(0, seg.startTime + subtitleOffset);
    const targetEndTime = getEffectiveCueEndTime(index);
    const prevSegEndTime = index > 0 
      ? Math.max(0, segments[index - 1].endTime + subtitleOffset) 
      : 0;

    // Check current video position
    const curTime = isYouTube 
      ? (ytPlayerRef.current?.getCurrentTime?.() ?? currentTimeRef.current)
      : (videoRef.current?.currentTime ?? currentTimeRef.current);

    // Continuous playback: if video is currently positioned before or within this phrase (from prev phrase end to this phrase end):
    // Let the audio flow naturally. Seek only if video is far away or already past this phrase!
    const isNaturalFlow = !forceSeek && curTime <= targetEndTime && curTime >= (prevSegEndTime - 0.5);
    const shouldSeek = !isNaturalFlow;

    startPlaybackAt({
      targetTime: targetStartTime,
      speed,
      shouldSeek,
      shouldContinue: () => !isTransitioningRef.current,
    });
  }, [segments, onSelectSegment, playbackSpeed, subtitleOffset, activeSegmentIndex, playerMode, isYouTube, startPlaybackAt, getEffectiveCueEndTime, releaseVoiceMicrophone]);

  // Focus helper: visually highlights the active word box or the first unfilled word box
  const focusWordOrTextInput = useCallback(() => {
    if (difficulty === 'easy' || difficulty === 'medium') {
      const firstEmpty = parsedWordsRef.current.findIndex(pw => {
        if (pw.isSoundAnnotation || pw.isPunctuation) return false;
        const val = wordInputsRef.current[pw.index] ?? '';
        return !val.trim() && !revealedWordIndicesRef.current.has(pw.index);
      });
      const fallbackIdx = parsedWordsRef.current.findIndex(pw => !pw.isSoundAnnotation && !pw.isPunctuation);
      const focusIdx = firstEmpty !== -1 
        ? firstEmpty 
        : (activeWordIndexRef.current >= 0 && !parsedWordsRef.current[activeWordIndexRef.current]?.isPunctuation && !parsedWordsRef.current[activeWordIndexRef.current]?.isSoundAnnotation
          ? activeWordIndexRef.current 
          : (fallbackIdx !== -1 ? fallbackIdx : 0));
      setActiveWordIndex(focusIdx);
      if (focusIdx !== -1) {
        focusWordInput(focusIdx, true);
      }
    } else {
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [difficulty]);

  const handleSelectInputMethod = useCallback((method: 'type' | 'voice') => {
    setPracticeInputMethod(method);
    try {
      localStorage.setItem('dictalearn_input_method', method);
    } catch {}
    if (method === 'voice') {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    } else {
      setTimeout(() => {
        focusWordOrTextInput();
      }, 50);
    }
  }, [focusWordOrTextInput]);

  // Switch between 'watch' and 'practice' (Dictation) mode with automatic subtitle state handling
  const switchPlayerMode = useCallback((newMode: PlayerMode) => {
    if (newMode === playerMode) return;
    const video = videoRef.current;

    if (newMode === 'practice') {
      // 1. Immediately pause video playback
      if (isYouTube) {
        ytPlayerRef.current?.pauseVideo();
        try {
          ytPlayerRef.current?.unloadModule?.('captions');
          ytPlayerRef.current?.setOption?.('captions', 'track', {});
          setYtNativeCaptionsEnabled(false);
        } catch {}
      } else if (video) {
        video.pause();
      }
      setIsPlaying(false);

      // 2. Save current preferences before turning subtitles off for dictation
      if (showEnSubtitles || showRuSubtitles) {
        selectedSubtracksRef.current = {
          en: showEnSubtitles,
          ru: showRuSubtitles,
        };
      }
      // In dictation mode, automatically turn off subtitles so the user can practice listening
      setShowEnSubtitles(false);
      setShowRuSubtitles(false);

      // 3. Seamlessly find the subtitle segment for current video time
      const curTime = video ? video.currentTime : currentTimeRef.current;
      if (segments.length > 0) {
        let segIdx = segments.findIndex(
          s => curTime >= (s.startTime + subtitleOffset - 0.1) && curTime <= (s.endTime + subtitleOffset + 0.3)
        );
        if (segIdx === -1) {
          segIdx = segments.findIndex(s => (s.startTime + subtitleOffset) > curTime);
          if (segIdx === -1) {
            segIdx = segments.length - 1;
          } else if (segIdx > 0) {
            const prevSeg = segments[segIdx - 1];
            if (curTime - (prevSeg.endTime + subtitleOffset) < 4.0) {
              segIdx = segIdx - 1;
            }
          }
        }

        if (segIdx !== -1 && segIdx !== activeSegmentIndex) {
          onSelectSegment(segIdx);
          setUserInput('');
          setWordInputs({});
          setActiveWordIndex(0);
          setRevealedWordIndices(new Set());
          setCurrentDiff(null);
          setHintsRevealed(0);
        }
      }

      // 4. Open practice overlay and focus input immediately
      setShowPracticeOverlay(true);
      setShowCheckmark(false);
      setIsReinforcementReplay(false);
      isReinforcementReplayRef.current = false;
      isReplayingCueRef.current = false;
      isSeekingToReplayStartRef.current = false;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }
      focusWordOrTextInput();

      setSyncFeedbackBadge('Режим диктанта: ввод фразы');
      setTimeout(() => setSyncFeedbackBadge(null), 1500);
    } else if (newMode === 'watch') {
      // 1. Instantly hide input overlay
      setShowPracticeOverlay(false);
      setShowCheckmark(false);
      setIsReinforcementReplay(false);
      isReinforcementReplayRef.current = false;
      isReplayingCueRef.current = false;
      isSeekingToReplayStartRef.current = false;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }

      // 2. Restore only selected subtitle tracks
      const restoreEn = (selectedSubtracksRef.current.en ?? false) && segments.length > 0;
      const restoreRu = (selectedSubtracksRef.current.ru ?? false) && localRussianSegments.length > 0;
      setShowEnSubtitles(restoreEn);
      setShowRuSubtitles(restoreRu);

      // 3. Resume video playback seamlessly
      if (isYouTube) {
        if (ytPlayerRef.current && isYtReadyRef.current) {
          ytPlayerRef.current.setPlaybackRate?.(playbackSpeed);
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);
        }
      } else if (video) {
        video.playbackRate = playbackSpeed;
        video.play().then(() => setIsPlaying(true)).catch(console.warn);
      }

      const label = restoreEn && restoreRu ? 'EN + RU' : restoreEn ? 'EN' : restoreRu ? 'RU' : 'ВЫКЛ';
      setSyncFeedbackBadge(`Режим просмотра: субтитры ${label}`);
      setTimeout(() => setSyncFeedbackBadge(null), 1500);
    }
    setPlayerMode(newMode);
  }, [
    playerMode,
    showEnSubtitles,
    showRuSubtitles,
    segments,
    localRussianSegments.length,
    subtitleOffset,
    activeSegmentIndex,
    onSelectSegment,
    focusWordOrTextInput,
    playbackSpeed,
    isYouTube
  ]);

  // Robust pause helper: pauses video, restores regular playbackSpeed (reverting 0.75x), shows boxes, and focuses input
  const pauseAtCueEnd = useCallback((targetEndTime: number) => {
    clearCompletionHold();
    isReplayingCueRef.current = false;
    isReinforcementReplayRef.current = false;
    isSeekingToReplayStartRef.current = false;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (replayPlayRetryTimerRef.current) {
      clearTimeout(replayPlayRetryTimerRef.current);
      replayPlayRetryTimerRef.current = null;
    }
    if (micSettleTimerRef.current) {
      clearTimeout(micSettleTimerRef.current);
      micSettleTimerRef.current = null;
    }

    if (isYouTube) {
      if (ytPlayerRef.current && isYtReadyRef.current) {
        ytPlayerRef.current.pauseVideo();
        ytPlayerRef.current.setPlaybackRate(playbackSpeed);
        const cur = ytPlayerRef.current.getCurrentTime?.() || 0;
        if (Math.abs(cur - targetEndTime) > 0.8) {
          ytPlayerRef.current.seekTo(targetEndTime, true);
        }
      }
      setIsPlaying(false);
      setShowPracticeOverlay(true);
      focusWordOrTextInput();
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    video.pause();
    video.playbackRate = playbackSpeed; // ALWAYS restore regular playback speed after 0.75x or repeat
    if (Math.abs(video.currentTime - targetEndTime) > 0.8) {
      video.currentTime = targetEndTime;
    }
    setIsPlaying(false);
    setShowPracticeOverlay(true);
    focusWordOrTextInput();
  }, [playbackSpeed, focusWordOrTextInput, isYouTube]);

  // Helper: replay current subtitle cue from its exact startTime (PROGRESS IS PRESERVED & BOXES STAY SHOWN)
  // Replays in 1.0x (original) by default, or 0.75x for slow repeat
  const replayCurrentCue = useCallback((speed = 1.0) => {
    if (!activeSegment) return;

    // Stop any active voice recognition before replaying so mic audio doesn't stall playback
    releaseVoiceMicrophone();

    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    if (replayPlayRetryTimerRef.current) {
      clearTimeout(replayPlayRetryTimerRef.current);
      replayPlayRetryTimerRef.current = null;
    }
    if (micSettleTimerRef.current) {
      clearTimeout(micSettleTimerRef.current);
      micSettleTimerRef.current = null;
    }

    setReplaysCount(prev => prev + 1);
    // In practice mode, keep the word boxes/squares visible during replay so user can follow along and type
    setShowPracticeOverlay(true);
    setTimeout(() => {
      focusWordOrTextInput();
    }, 60);
    clearCompletionHold();
    setShowCheckmark(false);
    setIsReinforcementReplay(false);
    isReinforcementReplayRef.current = false;
    hasAdvancedCurrentSegmentRef.current = false;
    isTransitioningRef.current = false;
    // DO NOT CLEAR wordInputs, activeWordIndex, revealedWordIndices or userInput!

    const targetStartTime = Math.max(0, activeSegment.startTime + subtitleOffset);
    const targetEndTime = getEffectiveCueEndTime(activeSegmentIndex);

    isReplayingCueRef.current = true;
    replayStartTimeRef.current = targetStartTime;
    replayEndTimeRef.current = targetEndTime;
    replayStartedAtRef.current = Date.now();
    isSeekingToReplayStartRef.current = true;

    startPlaybackAt({
      targetTime: targetStartTime,
      speed,
      shouldSeek: true,
      shouldContinue: () => isReplayingCueRef.current,
    });
    currentTimeRef.current = targetStartTime;
    setCurrentTime(targetStartTime);
  }, [activeSegment, activeSegmentIndex, subtitleOffset, startPlaybackAt, getEffectiveCueEndTime, releaseVoiceMicrophone]);

  // Keep video time in sync if activeSegmentIndex changes externally
  const prevIndexRef = useRef(activeSegmentIndex);
  useEffect(() => {
    if (prevIndexRef.current !== activeSegmentIndex) {
      prevIndexRef.current = activeSegmentIndex;
      setUserInput('');
      setWordInputs({});
      setActiveWordIndex(0);
      setRevealedWordIndices(new Set());
      setCurrentDiff(null);
      setHintsRevealed(0);
      setVoiceErrorMessage(null);
      voiceCompletionTriggeredRef.current = false;
      releaseVoiceMicrophone();
      if (playerMode === 'practice') {
        setShowPracticeOverlay(true);
        setTimeout(() => focusWordOrTextInput(), 60);
      } else {
        setShowPracticeOverlay(false);
      }
      setShowCheckmark(false);
      setIsReinforcementReplay(false);
      isReinforcementReplayRef.current = false;
      isReplayingCueRef.current = false;
      isSeekingToReplayStartRef.current = false;
      hasAdvancedCurrentSegmentRef.current = false;
      isTransitioningRef.current = false;
      if (autoAdvanceTimerRef.current) {
        clearTimeout(autoAdvanceTimerRef.current);
        autoAdvanceTimerRef.current = null;
      }

      const targetSeg = segments[activeSegmentIndex];
      const video = videoRef.current;
      if (targetSeg && video) {
        const targetTime = Math.max(0, targetSeg.startTime + subtitleOffset);
        // Only seek if video is paused and past the end of the phrase,
        // but never jump forward over silence when video is before the phrase!
        if (video.paused && (video.currentTime > targetSeg.endTime + subtitleOffset + 1)) {
          video.currentTime = targetTime;
          setCurrentTime(targetTime);
        }
      }
    }
  }, [activeSegmentIndex, segments, subtitleOffset]);

  // Phrase-based rewind: jump backward to previous subtitle phrase or 5 sec back
  const handleSeekPrevCue = useCallback(() => {
    const curTime = isYouTube 
      ? (ytPlayerRef.current?.getCurrentTime?.() ?? currentTimeRef.current)
      : (videoRef.current?.currentTime ?? currentTimeRef.current);

    if (segments.length > 0) {
      const currentIdx = segments.findIndex(
        s => curTime >= (s.startTime + subtitleOffset - 0.2) && curTime <= (s.endTime + subtitleOffset + 0.3)
      );

      if (currentIdx !== -1) {
        const curSeg = segments[currentIdx];
        const cueStart = Math.max(0, curSeg.startTime + subtitleOffset);
        // If we are more than 1.2s past the start of the current cue, jump to its beginning
        if (curTime - cueStart > 1.2) {
          playCue(currentIdx);
          setSyncFeedbackBadge(`Фраза: ${currentIdx + 1} / ${segments.length}`);
          setTimeout(() => setSyncFeedbackBadge(null), 1200);
          return;
        }
        // Otherwise jump to the previous cue
        if (currentIdx > 0) {
          playCue(currentIdx - 1);
          setSyncFeedbackBadge(`Фраза: ${currentIdx} / ${segments.length}`);
          setTimeout(() => setSyncFeedbackBadge(null), 1200);
          return;
        }
      } else {
        // Between cues: find the last cue that started before curTime
        let lastPriorIdx = -1;
        for (let i = 0; i < segments.length; i++) {
          if ((segments[i].startTime + subtitleOffset) < curTime) {
            lastPriorIdx = i;
          } else {
            break;
          }
        }
        if (lastPriorIdx !== -1) {
          playCue(lastPriorIdx);
          setSyncFeedbackBadge(`Фраза: ${lastPriorIdx + 1} / ${segments.length}`);
          setTimeout(() => setSyncFeedbackBadge(null), 1200);
          return;
        }
      }
    }

    // Fallback: 5 seconds back
    const target = Math.max(0, curTime - 5);
    if (isYouTube) {
      ytPlayerRef.current?.seekTo(target, true);
    } else if (videoRef.current) {
      videoRef.current.currentTime = target;
    }
    currentTimeRef.current = target;
    setCurrentTime(target);
    setSyncFeedbackBadge('-5 сек');
    setTimeout(() => setSyncFeedbackBadge(null), 1000);
  }, [segments, subtitleOffset, playCue, isYouTube]);

  // Phrase-based forward: jump forward to next subtitle phrase or 5 sec forward
  const handleSeekNextCue = useCallback(() => {
    const curTime = isYouTube 
      ? (ytPlayerRef.current?.getCurrentTime?.() ?? currentTimeRef.current)
      : (videoRef.current?.currentTime ?? currentTimeRef.current);

    if (segments.length > 0) {
      const nextIdx = segments.findIndex(s => (s.startTime + subtitleOffset) > (curTime + 0.2));
      if (nextIdx !== -1) {
        playCue(nextIdx);
        setSyncFeedbackBadge(`Фраза: ${nextIdx + 1} / ${segments.length}`);
        setTimeout(() => setSyncFeedbackBadge(null), 1200);
        return;
      }
    }

    // Fallback: 5 seconds forward
    const target = Math.min(duration || 99999, curTime + 5);
    if (isYouTube) {
      ytPlayerRef.current?.seekTo(target, true);
    } else if (videoRef.current) {
      videoRef.current.currentTime = target;
    }
    currentTimeRef.current = target;
    setCurrentTime(target);
    setSyncFeedbackBadge('+5 сек');
    setTimeout(() => setSyncFeedbackBadge(null), 1000);
  }, [segments, subtitleOffset, playCue, duration, isYouTube]);

  // Toggle Russian subtitles on demand (T key)
  const handleTranslateCurrentCue = useCallback(() => {
    if (!localRussianSegments || localRussianSegments.length === 0) {
      setSyncFeedbackBadge('Русские субтитры не обнаружены');
      setTimeout(() => setSyncFeedbackBadge(null), 1800);
      return;
    }

    setShowRuSubtitles(prev => {
      const next = !prev;
      selectedSubtracksRef.current.ru = next;
      try {
        localStorage.setItem('dictalearn_show_ru_subs', next ? 'true' : 'false');
      } catch {}
      setSyncFeedbackBadge(`Русские субтитры: ${next ? 'ВКЛ' : 'ВЫКЛ'}`);
      setTimeout(() => setSyncFeedbackBadge(null), 1500);
      return next;
    });
  }, [localRussianSegments]);

  // Cycle subtitle mode: EN -> RU (if available) -> EN + RU -> OFF -> EN (S key)
  const handleCycleSubtitleMode = useCallback(() => {
    const hasRu = localRussianSegments.length > 0;
    const hasEn = segments.length > 0;

    if (!hasEn && !hasRu) {
      setSyncFeedbackBadge('Субтитры отсутствуют');
      setTimeout(() => setSyncFeedbackBadge(null), 1500);
      return;
    }

    if (hasEn && hasRu) {
      if (showEnSubtitles && !showRuSubtitles) {
        setShowEnSubtitles(false);
        setShowRuSubtitles(true);
        selectedSubtracksRef.current = { en: false, ru: true };
        try {
          localStorage.setItem('dictalearn_show_en_subs', 'false');
          localStorage.setItem('dictalearn_show_ru_subs', 'true');
        } catch {}
        setSyncFeedbackBadge('Субтитры: RU (Русские)');
      } else if (!showEnSubtitles && showRuSubtitles) {
        setShowEnSubtitles(true);
        setShowRuSubtitles(true);
        selectedSubtracksRef.current = { en: true, ru: true };
        try {
          localStorage.setItem('dictalearn_show_en_subs', 'true');
          localStorage.setItem('dictalearn_show_ru_subs', 'true');
        } catch {}
        setSyncFeedbackBadge('Субтитры: EN + RU');
      } else if (showEnSubtitles && showRuSubtitles) {
        setShowEnSubtitles(false);
        setShowRuSubtitles(false);
        selectedSubtracksRef.current = { en: false, ru: false };
        try {
          localStorage.setItem('dictalearn_show_en_subs', 'false');
          localStorage.setItem('dictalearn_show_ru_subs', 'false');
        } catch {}
        setSyncFeedbackBadge('Субтитры: ВЫКЛ');
      } else {
        setShowEnSubtitles(true);
        setShowRuSubtitles(false);
        selectedSubtracksRef.current = { en: true, ru: false };
        try {
          localStorage.setItem('dictalearn_show_en_subs', 'true');
          localStorage.setItem('dictalearn_show_ru_subs', 'false');
        } catch {}
        setSyncFeedbackBadge('Субтитры: EN (Английские)');
      }
    } else if (hasEn) {
      setShowEnSubtitles(prev => {
        const next = !prev;
        selectedSubtracksRef.current.en = next;
        try {
          localStorage.setItem('dictalearn_show_en_subs', next ? 'true' : 'false');
        } catch {}
        setSyncFeedbackBadge(`Субтитры: ${next ? 'EN (ВКЛ)' : 'ВЫКЛ'}`);
        return next;
      });
    } else if (hasRu) {
      setShowRuSubtitles(prev => {
        const next = !prev;
        selectedSubtracksRef.current.ru = next;
        try {
          localStorage.setItem('dictalearn_show_ru_subs', next ? 'true' : 'false');
        } catch {}
        setSyncFeedbackBadge(`Субтитры: ${next ? 'RU (ВКЛ)' : 'ВЫКЛ'}`);
        return next;
      });
    }
    setTimeout(() => setSyncFeedbackBadge(null), 1500);
  }, [localRussianSegments, segments, showEnSubtitles, showRuSubtitles]);

  // Toggle YouTube Native CC captions
  const toggleYouTubeNativeCaptions = useCallback((forceState?: boolean) => {
    if (!ytPlayerRef.current || !isYtReadyRef.current) return;
    try {
      const next = forceState !== undefined ? forceState : !ytNativeCaptionsEnabled;
      if (next) {
        ytPlayerRef.current.loadModule?.('captions');
        ytPlayerRef.current.setOption?.('captions', 'reload', true);
        setYtNativeCaptionsEnabled(true);
        setSyncFeedbackBadge('Субтитры YouTube (CC): ВКЛ');
      } else {
        ytPlayerRef.current.unloadModule?.('captions');
        ytPlayerRef.current.setOption?.('captions', 'track', {});
        ytPlayerRef.current.setOption?.('cc', 'track', {});
        setYtNativeCaptionsEnabled(false);
        setSyncFeedbackBadge('Субтитры YouTube (CC): ВЫКЛ');
      }
      setTimeout(() => setSyncFeedbackBadge(null), 1500);
    } catch (err) {
      console.warn('Could not toggle YouTube captions:', err);
    }
  }, [ytNativeCaptionsEnabled]);

  // Adjust playback speed by step (< and > keys)
  const handleAdjustSpeed = useCallback((direction: 'up' | 'down') => {
    const SPEED_STEPS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
    const curIdx = SPEED_STEPS.indexOf(playbackSpeed);
    const safeIdx = curIdx !== -1 ? curIdx : 2;
    const nextIdx = direction === 'up'
      ? Math.min(SPEED_STEPS.length - 1, safeIdx + 1)
      : Math.max(0, safeIdx - 1);
    const nextSpeed = SPEED_STEPS[nextIdx];
    onChangeSpeed(nextSpeed);
    setSyncFeedbackBadge(`Скорость: ${nextSpeed}x`);
    setTimeout(() => setSyncFeedbackBadge(null), 1200);
  }, [playbackSpeed, onChangeSpeed]);

  // Helper: jump to previous subtitle cue
  const jumpPrevCue = useCallback(() => {
    if (activeSegmentIndex > 0) {
      playCue(activeSegmentIndex - 1, playbackSpeed, true);
    } else {
      replayCurrentCue();
    }
  }, [activeSegmentIndex, playCue, replayCurrentCue, playbackSpeed]);

  // Helper: jump to next subtitle cue
  const jumpNextCue = useCallback(() => {
    if (activeSegmentIndex < segments.length - 1) {
      playCue(activeSegmentIndex + 1);
    } else if (onNextEpisode) {
      onNextEpisode();
    }
  }, [activeSegmentIndex, segments.length, playCue, onNextEpisode]);

  // Subtitle size controls with visual toast
  const decreaseSubtitleSize = useCallback(() => {
    setSubtitleSize(prev => {
      const idx = SUBTITLE_SIZES.indexOf(prev);
      const next = idx > 0 ? SUBTITLE_SIZES[idx - 1] : prev;
      try {
        localStorage.setItem('dictalearn_subtitle_size', next);
      } catch {}
      setSyncFeedbackBadge(`Шрифт субтитров: ${SUBTITLE_SIZE_NAMES[next]}`);
      setTimeout(() => setSyncFeedbackBadge(null), 1200);
      return next;
    });
  }, []);

  const increaseSubtitleSize = useCallback(() => {
    setSubtitleSize(prev => {
      const idx = SUBTITLE_SIZES.indexOf(prev);
      const next = idx < SUBTITLE_SIZES.length - 1 ? SUBTITLE_SIZES[idx + 1] : prev;
      try {
        localStorage.setItem('dictalearn_subtitle_size', next);
      } catch {}
      setSyncFeedbackBadge(`Шрифт субтитров: ${SUBTITLE_SIZE_NAMES[next]}`);
      setTimeout(() => setSyncFeedbackBadge(null), 1200);
      return next;
    });
  }, []);

  // Autopause when switching tabs (P key)
  useEffect(() => {
    if (!autoPauseOnTabSwitch) return;
    const handleVisibilityChange = () => {
      if (document.hidden && isPlaying) {
        if (isYouTube) {
          ytPlayerRef.current?.pauseVideo();
        } else {
          videoRef.current?.pause();
        }
        setIsPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [autoPauseOnTabSwitch, isPlaying]);

  // Initialize YouTube IFrame Player
  useEffect(() => {
    if (!isYouTube || !ytVideoId) return;

    let isMounted = true;
    isYtReadyRef.current = false;
    setYtEmbedError(null);

    loadYouTubeIFrameAPI().then((YT) => {
      if (!isMounted || !ytContainerRef.current) return;

      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {}
        ytPlayerRef.current = null;
      }

      ytContainerRef.current.innerHTML = '';
      const mountNode = document.createElement('div');
      mountNode.className = 'w-full h-full';
      ytContainerRef.current.appendChild(mountNode);

      try {
        ytPlayerRef.current = new YT.Player(mountNode, {
          videoId: ytVideoId,
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: 0,
            controls: ytNativeControlsEnabled ? 1 : 0,
            cc_load_policy: 0, // Force disable closed captions by default
            cc_lang_pref: 'none',
            iv_load_policy: 3, // Disable video annotations
            disablekb: ytNativeControlsEnabled ? 0 : 1, // Disable YouTube hotkeys in practice mode so typing word boxes is never interrupted
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            enablejsapi: 1,
            fs: 0, // Custom player handles fullscreen cleanly
          },
          events: {
            onReady: (event: any) => {
              if (!isMounted) return;
              isYtReadyRef.current = true;
              const d = event.target.getDuration?.();
              if (d && d > 0) setDuration(d);
              event.target.setPlaybackRate?.(playbackSpeed);
              if (isMuted) {
                event.target.mute?.();
              } else {
                event.target.unMute?.();
                event.target.setVolume?.(Math.round(volume * 100));
              }

              // Force unload captions module and clear captions
              try {
                event.target.unloadModule?.('captions');
                event.target.setOption?.('captions', 'track', {});
                event.target.setOption?.('cc', 'track', {});
              } catch {}

              if (segments.length > 0 && !isInitialSeekDone.current) {
                const targetSeg = segments[activeSegmentIndex] || segments[0];
                const targetTime = Math.max(0, targetSeg.startTime + subtitleOffset);
                if (targetTime > 0) {
                  event.target.seekTo?.(targetTime, true);
                  setCurrentTime(targetTime);
                  isInitialSeekDone.current = true;
                }
              }
            },
            onStateChange: (event: any) => {
              if (!isMounted) return;
              if (event.data === 1) { // PLAYING
                setIsPlaying(true);
                const d = event.target.getDuration?.();
                if (d && d > 0) setDuration(d);
                // Ensure native captions remain off in dictation mode or when disabled
                if (playerMode === 'practice' || !ytNativeCaptionsEnabled) {
                  try {
                    event.target.unloadModule?.('captions');
                    event.target.setOption?.('captions', 'track', {});
                  } catch {}
                }
              } else if (event.data === 2) { // PAUSED
                if (isReplayingCueRef.current && isSeekingToReplayStartRef.current) {
                  event.target.playVideo?.();
                  setIsPlaying(true);
                } else {
                  setIsPlaying(false);
                }
              } else if (event.data === 0) { // ENDED
                setIsPlaying(false);
              }
            },
            onError: (event: any) => {
              console.warn('YouTube Player error code:', event.data);
              if (event.data === 101 || event.data === 150) {
                setYtEmbedError('Владелец видео запретил встраивание на внешних сайтах.');
              }
            }
          }
        });
      } catch (err) {
        console.warn('Error creating YT.Player:', err);
      }
    }).catch((err) => {
      console.warn('Error loading YouTube API:', err);
    });

    return () => {
      isMounted = false;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {}
        ytPlayerRef.current = null;
      }
    };
  }, [isYouTube, ytVideoId, ytNativeControlsEnabled]);

  // Initialize HLS / Native video
  useEffect(() => {
    if (isYouTube) return;
    const video = videoRef.current;
    if (!video || !videoUrl) return;

    let hls: Hls | null = null;
    isInitialSeekDone.current = false;

    let effectiveUrl = videoUrl;
    if (effectiveUrl.includes('.smil/') && (effectiveUrl.includes('_video.m3u8') || effectiveUrl.includes('.mp4_video.m3u8'))) {
      effectiveUrl = effectiveUrl.replace(/\.smil\/[^?]+/, '.smil/playlist.m3u8');
    }

    if (effectiveUrl.includes('.m3u8')) {
      if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
        });
        hls.loadSource(effectiveUrl);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = effectiveUrl;
      }
    } else {
      video.src = effectiveUrl;
    }

    return () => {
      if (hls) {
        hls.destroy();
      }
    };
  }, [videoUrl]);

  // When metadata loads: cue the video directly to the active subtitle startTime
  const handleLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    setDuration(video.duration);

    if (!isInitialSeekDone.current && segments.length > 0) {
      const targetSeg = segments[activeSegmentIndex] || segments[0];
      const targetTime = Math.max(0, targetSeg.startTime + subtitleOffset);
      if (targetTime > 0) {
        video.currentTime = targetTime;
        setCurrentTime(targetTime);
        isInitialSeekDone.current = true;
      }
    }
  };

  // Sync playback speed reliably across both YouTube iframe and native HTML5 video
  useEffect(() => {
    if (isYouTube) {
      if (ytPlayerRef.current && isYtReadyRef.current) {
        try {
          ytPlayerRef.current.setPlaybackRate?.(playbackSpeed);
        } catch {}
      }
    } else if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, isYouTube]);

  // Fullscreen listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(console.warn);
    } else {
      document.exitFullscreen().catch(console.warn);
    }
  };

  // Autohide controls on inactivity
  const resetControlsTimer = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
    }
    if (isPlaying && !showPracticeOverlay && !isSettingsOpen) {
      hideControlsTimerRef.current = setTimeout(() => {
        setShowControls(false);
      }, 3000);
    }
  }, [isPlaying, showPracticeOverlay, isSettingsOpen]);

  useEffect(() => {
    resetControlsTimer();
    return () => {
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    };
  }, [isPlaying, showPracticeOverlay, isSettingsOpen, resetControlsTimer]);

  // Standard Play/Pause Toggle
  const togglePlay = useCallback(() => {
    if (isYouTube) {
      if (ytPlayerRef.current && isYtReadyRef.current) {
        const state = ytPlayerRef.current.getPlayerState?.();
        if (state === 1) { // playing -> pause
          ytPlayerRef.current.pauseVideo();
          setIsPlaying(false);
          if (playerMode === 'practice') {
            setShowPracticeOverlay(true);
            focusWordOrTextInput();
          }
          setPlayPauseIndicator('pause');
        } else { // paused -> play
          if (activeSegment) {
            const curTime = ytPlayerRef.current.getCurrentTime?.() || 0;
            // Only seek back to start if current time is already at or past the end of the phrase
            if (curTime >= (activeSegment.endTime + subtitleOffset)) {
              ytPlayerRef.current.seekTo(Math.max(0, activeSegment.startTime + subtitleOffset), true);
            }
          }
          if (playerMode === 'practice') {
            setShowPracticeOverlay(true);
            focusWordOrTextInput();
          } else {
            setShowPracticeOverlay(false);
          }
          ytPlayerRef.current.playVideo();
          setIsPlaying(true);
          setPlayPauseIndicator('play');
        }
        setTimeout(() => setPlayPauseIndicator(null), 500);
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    if (video.paused) {
      if (activeSegment && (video.currentTime >= (activeSegment.endTime + subtitleOffset))) {
        video.currentTime = Math.max(0, activeSegment.startTime + subtitleOffset);
      }
      if (playerMode === 'practice') {
        setShowPracticeOverlay(true);
        focusWordOrTextInput();
      } else {
        setShowPracticeOverlay(false);
      }
      video.play().then(() => {
        setIsPlaying(true);
        setPlayPauseIndicator('play');
        setTimeout(() => setPlayPauseIndicator(null), 500);
      }).catch(console.warn);
    } else {
      video.pause();
      setIsPlaying(false);
      if (playerMode === 'practice') {
        setShowPracticeOverlay(true);
        focusWordOrTextInput();
      }
      setPlayPauseIndicator('pause');
      setTimeout(() => setPlayPauseIndicator(null), 500);
    }
  }, [activeSegment, subtitleOffset, playerMode, isYouTube, focusWordOrTextInput]);

  // HIGH-PRECISION SUBTITLE BOUNDARY MONITOR (60fps animation frame loop)
  useEffect(() => {
    let animId: number;

    const checkCueBoundary = () => {
      let time = 0;
      let isPlayingNow = false;

      if (isYouTube) {
        if (ytPlayerRef.current && isYtReadyRef.current) {
          const ytState = ytPlayerRef.current.getPlayerState?.();
          isPlayingNow = ytState === 1; // 1 = playing
          time = ytPlayerRef.current.getCurrentTime?.() || 0;
        }
      } else {
        const video = videoRef.current;
        if (video) {
          isPlayingNow = !video.paused;
          time = video.currentTime;
        }
      }

      if (isPlayingNow) {
        currentTimeRef.current = time;
        const nowMs = performance.now();
        if (nowMs - lastUiTimeUpdateRef.current >= 80) {
          lastUiTimeUpdateRef.current = nowMs;
          setCurrentTime(time);
        }

        if (activeSegment) {
          const effectiveEndTime = getEffectiveCueEndTime(activeSegmentIndex);
          const cueStartTime = activeSegment.startTime + subtitleOffset;
          const minPlayDuration = Math.min(0.2, Math.max(0.05, (activeSegment.endTime - activeSegment.startTime) * 0.4));

          // 1. If actively transitioning to another segment, ignore boundary checks until new segment begins
          if (isTransitioningRef.current) {
            animId = requestAnimationFrame(checkCueBoundary);
            return;
          }

          // 2. REPLAY / REINFORCEMENT REPLAY COMPLETION CHECK
          if (isReplayingCueRef.current || isReinforcementReplayRef.current) {
            // Guard while seeking back to targetStartTime of the replay
            if (isSeekingToReplayStartRef.current) {
              const arrivedAtStart = Math.abs(time - replayStartTimeRef.current) <= 0.4 || time <= (cueStartTime + 0.2);
              if (arrivedAtStart) {
                isSeekingToReplayStartRef.current = false;
              } else {
                if (Date.now() - replayStartedAtRef.current < 1500) {
                  animId = requestAnimationFrame(checkCueBoundary);
                  return;
                }
                isSeekingToReplayStartRef.current = false;
              }
            }

            // Check if replay reached the end of the segment
            if (time >= replayEndTimeRef.current || time >= effectiveEndTime) {
              if (isReinforcementReplayRef.current) {
                // Reinforcement replay completed -> advance to next segment EXACTLY ONCE
                if (hasAdvancedCurrentSegmentRef.current) {
                  animId = requestAnimationFrame(checkCueBoundary);
                  return;
                }
                hasAdvancedCurrentSegmentRef.current = true;
                isTransitioningRef.current = true;

                isReplayingCueRef.current = false;
                isReinforcementReplayRef.current = false;
                setIsReinforcementReplay(false);
                setShowCheckmark(false);
                setShowPracticeOverlay(false);

                if (activeSegmentIndex < segments.length - 1) {
                  const nextSeg = segments[activeSegmentIndex + 1];
                  const nextStart = Math.max(0, nextSeg.startTime + subtitleOffset);
                  const nextEnd = nextSeg.endTime + subtitleOffset;
                  const needSeekToNext = time < (nextStart - 1.2) || time >= (nextEnd - 0.15);

                  // Advance to next segment and ensure it autoplays cleanly until its end
                  onAdvanceNextSegment();
                  startPlaybackAt({
                    targetTime: nextStart,
                    speed: playbackSpeed,
                    shouldSeek: needSeekToNext,
                  });
                } else {
                  pauseAtCueEnd(effectiveEndTime);
                  setShowPracticeOverlay(true);
                  focusWordOrTextInput();
                }
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              } else {
                // Manual replay completed -> pause cleanly at cue boundary, do NOT advance
                isReplayingCueRef.current = false;
                pauseAtCueEnd(effectiveEndTime);
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              }
            }

            // While replaying, NEVER execute anti-drift or outside-cue logic
            animId = requestAnimationFrame(checkCueBoundary);
            return;
          }

          // 3. In practice mode during manual seeking/scrubbing: if current time is genuinely outside active cue progression
          if (playerMode === 'practice' && !isReplayingCueRef.current && !isReinforcementReplayRef.current && segments.length > 0) {
            const prevCueEndTime = activeSegmentIndex > 0
              ? Math.max(0, segments[activeSegmentIndex - 1].endTime + subtitleOffset)
              : 0;

            // During normal forward playback, time naturally moves from prevCueEndTime through cueStartTime to effectiveEndTime.
            // Only re-match if the user seeked/scrubbed significantly before the previous cue or past the current cue.
            if (time < (prevCueEndTime - 0.5) || time > (effectiveEndTime + 0.6)) {
              const matchingIndex = segments.findIndex(
                s => time >= (s.startTime + subtitleOffset - 0.1) && time <= (s.endTime + subtitleOffset + 0.2)
              );
              if (matchingIndex !== -1 && matchingIndex !== activeSegmentIndex) {
                onSelectSegment(matchingIndex);
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              }
            }
          }

          // 4. Initial segment playback boundary in practice mode
          if (time >= effectiveEndTime && time > cueStartTime + minPlayDuration) {
            // Completed segment review: when rewinding to an already completed phrase, seamlessly continue watching
            if (isCurrentSegmentCompleted && skipCompletedOnRewind && !isReplayingCueRef.current && !isReinforcementReplayRef.current) {
              if (hasAdvancedCurrentSegmentRef.current) {
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              }
              hasAdvancedCurrentSegmentRef.current = true;
              isTransitioningRef.current = true;

              if (activeSegmentIndex < segments.length - 1) {
                onAdvanceNextSegment();
                if (isYouTube) {
                  if (ytPlayerRef.current && isYtReadyRef.current) {
                    ytPlayerRef.current.setPlaybackRate?.(playbackSpeed);
                    ytPlayerRef.current.playVideo();
                    setIsPlaying(true);
                  }
                } else {
                  const video = videoRef.current;
                  if (video) {
                    video.playbackRate = playbackSpeed;
                    if (video.paused) {
                      video.play().catch(console.warn);
                    }
                    setIsPlaying(true);
                  }
                }
              } else {
                setShowPracticeOverlay(true);
                focusWordOrTextInput();
              }
              animId = requestAnimationFrame(checkCueBoundary);
              return;
            }

            // Normal practice mode -> pause video so user can type
            if (playerMode === 'practice' && autoPauseEnabled) {
              pauseAtCueEnd(effectiveEndTime);
              animId = requestAnimationFrame(checkCueBoundary);
              return;
            }
          }
        }

        // When in watch mode OR auto-pause is disabled, track currently spoken segment in real time without stopping
        if ((playerMode === 'watch' || !autoPauseEnabled) && !showPracticeOverlay && segments.length > 0) {
          const matchingIndex = segments.findIndex(
            s => time >= (s.startTime + subtitleOffset) && time <= (s.endTime + subtitleOffset)
          );
          if (matchingIndex !== -1 && matchingIndex !== activeSegmentIndex) {
            onSelectSegment(matchingIndex);
          }
        }
      }
      animId = requestAnimationFrame(checkCueBoundary);
    };

    animId = requestAnimationFrame(checkCueBoundary);
    return () => cancelAnimationFrame(animId);
  }, [
    playerMode,
    activeSegment, 
    activeSegmentIndex, 
    segments, 
    autoPauseEnabled, 
    isReinforcementReplay, 
    showPracticeOverlay, 
    difficulty,
    subtitleOffset,
    onAdvanceNextSegment, 
    onSelectSegment,
    playbackSpeed,
    pauseAtCueEnd,
    isCurrentSegmentCompleted,
    skipCompletedOnRewind,
    isYouTube,
    focusWordOrTextInput,
    startPlaybackAt,
    getEffectiveCueEndTime
  ]);

  // Time update handler for video element to keep UI progress in sync when paused/seeked
  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const curTime = e.currentTarget.currentTime;
    currentTimeRef.current = curTime;
    if (e.currentTarget.paused) {
      setCurrentTime(curTime);
    }
  };

  // Timeline Scrubber Calculations
  const calculateScrubTime = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = scrubberRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return 0;
    const clickX = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, clickX / rect.width));
    return percent * duration;
  };

  const handleScrubberMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsDraggingScrubber(true);
    const targetTime = calculateScrubTime(e);
    if (segments.length > 0) {
      const exactIdx = segments.findIndex(s => targetTime >= (s.startTime + subtitleOffset) && targetTime <= (s.endTime + subtitleOffset));
      const chosenIdx = exactIdx !== -1 ? exactIdx : segments.findIndex(s => (s.startTime + subtitleOffset) >= targetTime);
      const safeIdx = chosenIdx !== -1 ? chosenIdx : 0;
      playCue(safeIdx, playbackSpeed, true);
    } else {
      if (isYouTube) {
        ytPlayerRef.current?.seekTo(targetTime, true);
      } else if (videoRef.current) {
        videoRef.current.currentTime = targetTime;
      }
      setCurrentTime(targetTime);
    }
  };

  const handleScrubberMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = scrubberRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return;
    const clickX = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(1, clickX / rect.width));
    setHoverScrubPercent(percent);
    setHoverScrubTime(percent * duration);
    if (isDraggingScrubber) {
      const targetTime = percent * duration;
      if (isYouTube) {
        ytPlayerRef.current?.seekTo(targetTime, true);
      } else if (videoRef.current) {
        videoRef.current.currentTime = targetTime;
      }
      setCurrentTime(targetTime);
    }
  };

  const handleScrubberMouseLeave = () => {
    setHoverScrubTime(null);
    setIsDraggingScrubber(false);
  };

  // Jump directly to a pasted chapter/timecode from the left popup
  const handleSeekToChapterTime = useCallback((rawSeconds: number, chapterTitle?: string) => {
    const targetTime = Math.max(0, duration > 0 ? Math.min(rawSeconds, duration) : rawSeconds);

    clearCompletionHold();
    setShowCheckmark(false);
    setIsReinforcementReplay(false);
    isReinforcementReplayRef.current = false;
    isReplayingCueRef.current = false;
    isSeekingToReplayStartRef.current = false;
    hasAdvancedCurrentSegmentRef.current = false;
    isTransitioningRef.current = false;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }

    if (segments.length > 0) {
      const nextSegIdx = segments.findIndex(
        (s) => (s.endTime + subtitleOffset) > targetTime + 0.15
      );
      if (nextSegIdx !== -1) {
        onSelectSegment(nextSegIdx);
      } else if (playerMode === 'practice') {
        switchPlayerMode('watch');
      }
    }

    if (isYouTube) {
      if (ytPlayerRef.current && isYtReadyRef.current) {
        ytPlayerRef.current.setPlaybackRate?.(playbackSpeed);
        ytPlayerRef.current.seekTo(targetTime, true);
        ytPlayerRef.current.playVideo();
        setIsPlaying(true);
      }
    } else if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
      videoRef.current.currentTime = targetTime;
      videoRef.current.play().then(() => setIsPlaying(true)).catch(console.warn);
    }

    setCurrentTime(targetTime);
    const label = chapterTitle ? `${formatTime(targetTime)} · ${chapterTitle}` : formatTime(targetTime);
    setSyncFeedbackBadge(label);
    setTimeout(() => setSyncFeedbackBadge(null), 1600);
  }, [duration, segments, subtitleOffset, onSelectSegment, playerMode, switchPlayerMode, isYouTube, playbackSpeed]);

  // CHECK TRANSCRIPTION & SHOW COMPARISON RESULT
  const handleCheckTranscription = useCallback((overrideText?: string, forceReplay = false) => {
    if (!activeSegment) return;
    if (isCompletionHoldRef.current || isReinforcementReplayRef.current) return;

    const textToCheck = overrideText ?? ((difficulty === 'easy' || difficulty === 'medium') ? getAssembledSentence() : userInput);
    if (!textToCheck.trim()) return;

    const evalResult = evaluateTranscription(
      activeSegment.text,
      textToCheck,
      activeSegment.id,
      settings,
      replaysCount,
      revealedWordIndices.size
    );

    setCurrentDiff(evalResult);
    onSaveEvaluation(evalResult);

    const launchReplayOrAdvance = (seg: DictationSegment, segIndex: number) => {
      if (replayAfterCorrect || forceReplay || difficulty === 'normal') {
        if (autoAdvanceTimerRef.current) {
          clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = null;
        }

        setShowCheckmark(true);
        setIsReinforcementReplay(true);
        isReinforcementReplayRef.current = true;
        isReplayingCueRef.current = true;
        hasAdvancedCurrentSegmentRef.current = false;
        isTransitioningRef.current = false;

        const startTarget = Math.max(0, seg.startTime + subtitleOffset);
        const targetEndTime = getEffectiveCueEndTime(segIndex);

        replayStartTimeRef.current = startTarget;
        replayEndTimeRef.current = targetEndTime;
        replayStartedAtRef.current = Date.now();
        isSeekingToReplayStartRef.current = true;

        startPlaybackAt({
          targetTime: startTarget,
          speed: playbackSpeed,
          shouldSeek: true,
          shouldContinue: () => isReplayingCueRef.current,
        });
      } else {
        setIsReinforcementReplay(false);
        isReinforcementReplayRef.current = false;
        isReplayingCueRef.current = false;
        setShowCheckmark(false);

        if (hasAdvancedCurrentSegmentRef.current) return;
        hasAdvancedCurrentSegmentRef.current = true;
        isTransitioningRef.current = true;

        onAdvanceNextSegment();

        if (segIndex < segments.length - 1) {
          playCue(segIndex + 1, playbackSpeed, true);
        } else {
          setShowPracticeOverlay(true);
          focusWordOrTextInput();
        }
      }
    };

    if (evalResult.isFullyCorrect) {
      voiceCompletionTriggeredRef.current = true;
      releaseVoiceMicrophone();

      // Lock all editable words cleanly into their green display state
      if (difficulty === 'easy' || difficulty === 'medium') {
        const solvedInputs: Record<number, string> = {};
        parsedWordsRef.current.forEach((pw) => {
          if (!pw.isPunctuation && !pw.isSoundAnnotation) {
            solvedInputs[pw.index] = pw.displayClean;
          }
        });
        setWordInputs(solvedInputs);
        wordInputsRef.current = solvedInputs;
      }

      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        if (
          document.activeElement.getAttribute('data-word-input') === 'true' ||
          document.activeElement.id === 'normal-dictation-input'
        ) {
          document.activeElement.blur();
        }
      }

      // Hold for 0.4s (400ms) showing all words green + "Всё ок" badge, then start repeat
      if (completionHoldTimerRef.current) {
        clearTimeout(completionHoldTimerRef.current);
      }
      isCompletionHoldRef.current = true;
      setIsCompletionHold(true);

      const capturedSeg = activeSegment;
      const capturedIdx = activeSegmentIndex;
      completionHoldTimerRef.current = setTimeout(() => {
        completionHoldTimerRef.current = null;
        isCompletionHoldRef.current = false;
        setIsCompletionHold(false);
        launchReplayOrAdvance(capturedSeg, capturedIdx);
      }, 400);
      return;
    }

    // Normal mode when user pressed "Готово" / Enter with an incorrect answer:
    // Immediately replay showing user's wrong answer above the green correct subtitle
    if (difficulty === 'normal') {
      voiceCompletionTriggeredRef.current = true;
      releaseVoiceMicrophone();
      launchReplayOrAdvance(activeSegment, activeSegmentIndex);
    }
  }, [
    activeSegment, 
    difficulty, 
    getAssembledSentence, 
    userInput, 
    settings, 
    replaysCount, 
    revealedWordIndices.size, 
    onSaveEvaluation, 
    replayAfterCorrect, 
    activeSegmentIndex, 
    segments, 
    subtitleOffset, 
    onAdvanceNextSegment, 
    onSelectSegment,
    playCue,
    playbackSpeed,
    focusWordOrTextInput,
    isYouTube,
    startPlaybackAt,
    getEffectiveCueEndTime,
    releaseVoiceMicrophone,
  ]);

  // Check if ALL words in the current phrase are correct/green (from voice, typing, hints or all together!)
  const checkAndTriggerCompletion = useCallback((inputsToCheck?: Record<number, string>) => {
    if (!activeSegment || parsedWords.length === 0) return false;
    if (isReinforcementReplayRef.current || isCompletionHoldRef.current || voiceCompletionTriggeredRef.current) return true;
    if (evaluations[activeSegment.id]?.isFullyCorrect) return true;

    const currentInputs = inputsToCheck ?? wordInputsRef.current;
    const editableWords = parsedWords.filter(pw => !pw.isPunctuation && !pw.isSoundAnnotation);
    if (editableWords.length === 0) return false;

    // Check if every single editable word in the phrase is green
    const allGreen = editableWords.every(pw => isWordCorrect(pw.index, currentInputs));

    if (allGreen) {
      voiceCompletionTriggeredRef.current = true;
      const assembledText = getAssembledSentence(currentInputs) || activeSegment.text;
      handleCheckTranscription(assembledText, true);
      return true;
    }
    return false;
  }, [activeSegment, parsedWords, evaluations, isWordCorrect, getAssembledSentence, handleCheckTranscription]);

  // Helper to combine previous Normal-mode text with newly spoken speech without duplicating prefix
  const combineNormalVoiceText = useCallback((baseText: string, spokenText: string): string => {
    const base = baseText.trim();
    const spoken = spokenText.trim();
    if (!base) return spoken;
    if (!spoken) return base;
    const normBase = base.toLowerCase().replace(/[^\w\u0400-\u04FF\s']/g, '').trim();
    const normSpoken = spoken.toLowerCase().replace(/[^\w\u0400-\u04FF\s']/g, '').trim();
    const baseFirstWords = normBase.split(/\s+/).slice(0, 2).join(' ');
    // If user restarted speaking from the beginning of the phrase, replace instead of duplicating
    if (normSpoken.startsWith(normBase) || (baseFirstWords.length >= 2 && normSpoken.startsWith(baseFirstWords))) {
      return spoken;
    }
    return `${base} ${spoken}`;
  }, []);

  // Voice Mode: Finalize partial or full voice utterance cleanly across Easy, Medium, and Normal modes
  const applyVoiceResultImmediately = useCallback((
    alignedWords: AlignedWordResult[],
    rawSpokenText: string
  ) => {
    setVoiceState('idle');
    if (isReinforcementReplayRef.current || isCompletionHoldRef.current || voiceCompletionTriggeredRef.current) return;

    if (difficulty === 'easy' || difficulty === 'medium') {
      // Preserve locked green words from previous attempts AND keep newly spoken words visible
      const nextInputs: Record<number, string> = {};
      parsedWordsRef.current.forEach((pw) => {
        if (pw.isSoundAnnotation || pw.isPunctuation) return;
        if (isWordCorrect(pw.index, voiceBaseInputsRef.current)) {
          nextInputs[pw.index] = pw.displayClean;
        }
      });

      alignedWords.forEach((wordResult) => {
        const pw = parsedWordsRef.current[wordResult.index];
        if (!pw || pw.isSoundAnnotation || pw.isPunctuation) return;
        if (nextInputs[wordResult.index]) return; // already locked green
        if (wordResult.wordToFill) {
          nextInputs[wordResult.index] = wordResult.wordToFill;
        }
      });

      setWordInputs(nextInputs);
      wordInputsRef.current = nextInputs;

      // If all words are now green, show 0.4s green completion state and replay!
      if (checkAndTriggerCompletion(nextInputs)) {
        return;
      }

      // Partial progress: move active slot to first remaining unsolved blank
      const nextUnfilled = parsedWordsRef.current.findIndex(
        (pw) => !pw.isSoundAnnotation && !pw.isPunctuation && !isWordCorrect(pw.index, nextInputs)
      );
      if (nextUnfilled !== -1) {
        setActiveWordIndex(nextUnfilled);
        activeWordIndexRef.current = nextUnfilled;
      }
    } else {
      // Normal difficulty mode: merge spoken text into input box
      const combined = combineNormalVoiceText(voiceBaseTextRef.current, rawSpokenText);
      setUserInput(combined);
      userInputRef.current = combined;

      // Auto-complete immediately ONLY if 100% correct; otherwise leave in input box so user can Repeat & continue or press Готово
      if (activeSegment && combined.trim()) {
        const check = evaluateTranscription(
          activeSegment.text,
          combined,
          activeSegment.id,
          settings,
          replaysCount,
          0
        );
        if (check.isFullyCorrect) {
          handleCheckTranscription(combined, true);
        }
      }
    }
  }, [difficulty, isWordCorrect, checkAndTriggerCompletion, combineNormalVoiceText, activeSegment, settings, replaysCount, handleCheckTranscription]);

  // Start local speech recognition session via Web Speech API
  const handleStartVoiceInput = useCallback((mode: 'auto' | 'full' | 'remainder' = 'auto') => {
    if (!activeSegment) return;
    clearCompletionHold();
    if (micSettleTimerRef.current) {
      clearTimeout(micSettleTimerRef.current);
      micSettleTimerRef.current = null;
    }
    if (replayPlayRetryTimerRef.current) {
      clearTimeout(replayPlayRetryTimerRef.current);
      replayPlayRetryTimerRef.current = null;
    }
    isReplayingCueRef.current = false;
    isReinforcementReplayRef.current = false;
    setIsReinforcementReplay(false);
    setShowCheckmark(false);

    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      if (document.activeElement.getAttribute('data-word-input') === 'true') {
        document.activeElement.blur();
      }
    }

    if (isYouTube) {
      ytPlayerRef.current?.pauseVideo();
      setIsPlaying(false);
    } else if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    setShowPracticeOverlay(true);
    setVoiceErrorMessage(null);
    setInterimVoiceText('');
    voiceCompletionTriggeredRef.current = false;

    setVoiceTargetMode(mode);
    voiceTargetModeRef.current = mode;

    if (mode === 'full') {
      setWordInputs({});
      wordInputsRef.current = {};
      setUserInput('');
      userInputRef.current = '';
      setActiveWordIndex(0);
      setRevealedWordIndices(new Set());
      voiceBaseInputsRef.current = {};
      voiceBaseTextRef.current = '';
    } else {
      // Keep only already-correct green slots as the locked base; wipe any stale partial typo noise
      const cleanBase: Record<number, string> = {};
      parsedWordsRef.current.forEach((pw) => {
        if (!pw.isSoundAnnotation && !pw.isPunctuation && isWordCorrect(pw.index, wordInputsRef.current)) {
          cleanBase[pw.index] = pw.displayClean;
        }
      });
      voiceBaseInputsRef.current = cleanBase;
      wordInputsRef.current = cleanBase;
      setWordInputs(cleanBase);
      voiceBaseTextRef.current = userInputRef.current;

      // Ensure activeWordIndex points to the first unsolved blank so remainder alignment lands cleanly
      const firstUnsolved = parsedWordsRef.current.findIndex(
        (pw) => !pw.isSoundAnnotation && !pw.isPunctuation && !cleanBase[pw.index]
      );
      if (firstUnsolved !== -1) {
        setActiveWordIndex(firstUnsolved);
        activeWordIndexRef.current = firstUnsolved;
      }
    }

    if (!isSpeechRecognitionSupported()) {
      setVoiceState('error');
      setVoiceErrorMessage('Web Speech API не поддерживается вашим браузером.');
      return;
    }

    const activeLang = isLanguageUserOverriddenRef.current
      ? voiceLanguage
      : detectLanguageFromText(activeSegment.text);
    setVoiceLanguage(activeLang);

    if (!speechSessionRef.current) {
      speechSessionRef.current = new BrowserSpeechSession(activeLang);
    } else {
      speechSessionRef.current.setLanguage(activeLang);
    }

    const applyInterimToUI = (interimText: string) => {
      if (!interimText.trim() || voiceCompletionTriggeredRef.current || isCompletionHoldRef.current || isReinforcementReplayRef.current) return;

      if (difficulty === 'normal') {
        const combined = combineNormalVoiceText(voiceBaseTextRef.current, interimText);
        setUserInput(combined);
        userInputRef.current = combined;

        const check = evaluateTranscription(
          activeSegment.text,
          combined,
          activeSegment.id,
          settings,
          replaysCount,
          0
        );
        if (check.isFullyCorrect) {
          releaseVoiceMicrophone();
          handleCheckTranscription(combined, true);
        }
        return;
      }

      const liveAlignment = alignTranscriptWithExpected(
        interimText,
        parsedWordsRef.current,
        voiceBaseInputsRef.current,
        activeWordIndexRef.current,
        voiceTargetModeRef.current
      );

      // Draw every recognized word progressively in real time as the user speaks, skipping already-green words
      const liveInputs: Record<number, string> = { ...voiceBaseInputsRef.current };
      liveAlignment.alignedWords.forEach((w) => {
        const pw = parsedWordsRef.current[w.index];
        if (!pw || pw.isSoundAnnotation || pw.isPunctuation) return;
        if (liveInputs[w.index]) return; // already locked green from prior attempt
        if (w.wordToFill) {
          liveInputs[w.index] = w.wordToFill;
        }
      });

      setWordInputs(liveInputs);
      wordInputsRef.current = liveInputs;

      // Instant auto-completion: as soon as every blank turns green, release mic, show 0.4s green hold, then replay!
      const editableWords = parsedWordsRef.current.filter(pw => !pw.isPunctuation && !pw.isSoundAnnotation);
      if (editableWords.length > 0 && editableWords.every(pw => isWordCorrect(pw.index, liveInputs))) {
        releaseVoiceMicrophone();
        checkAndTriggerCompletion(liveInputs);
      }
    };

    const session = speechSessionRef.current;
    const started = session.start({
      onStart: () => {
        setVoiceState('listening');
        setVoiceErrorMessage(null);
        setInterimVoiceText('');
      },
      onInterim: (interimText) => {
        applyInterimToUI(interimText);
      },
      onResult: (result) => {
        if (voiceCompletionTriggeredRef.current || isReinforcementReplayRef.current) return;
        lastMicClosedAtRef.current = Date.now();
        setInterimVoiceText('');
        const rawTranscript = result.rawTranscript;
        if (!rawTranscript) {
          setVoiceState('idle');
          return;
        }

        const bestAlignment = alignTranscriptWithExpected(
          rawTranscript,
          parsedWordsRef.current,
          voiceBaseInputsRef.current,
          activeWordIndexRef.current,
          voiceTargetModeRef.current
        );

        applyVoiceResultImmediately(bestAlignment.alignedWords, rawTranscript);
      },
      onError: (errMsg, isPermissionError) => {
        lastMicClosedAtRef.current = Date.now();
        if (interimThrottleTimerRef.current) {
          clearTimeout(interimThrottleTimerRef.current);
          interimThrottleTimerRef.current = null;
        }
        setInterimVoiceText('');
        setVoiceState('error');
        if (isPermissionError) {
          setVoiceErrorMessage('Доступ к микрофону заблокирован. Разрешите микрофон в браузере (иконка 🔒 или настроек сайта в строке адреса).');
        } else {
          setVoiceErrorMessage(errMsg);
        }
      },
      onEnd: () => {
        lastMicClosedAtRef.current = Date.now();
        if (interimThrottleTimerRef.current) {
          clearTimeout(interimThrottleTimerRef.current);
          interimThrottleTimerRef.current = null;
        }
        setInterimVoiceText('');
        setVoiceState(prev => (prev === 'listening' || prev === 'processing' ? 'idle' : prev));
      },
    });

    if (!started) {
      setVoiceState('error');
      setVoiceErrorMessage('Не удалось запустить микрофон. Проверьте разрешения в браузере.');
    }
  }, [activeSegment, isYouTube, voiceLanguage, applyVoiceResultImmediately, difficulty, isWordCorrect, combineNormalVoiceText, settings, replaysCount, releaseVoiceMicrophone, handleCheckTranscription, checkAndTriggerCompletion]);

  // Stop listening and process audio immediately
  const handleStopVoiceInput = useCallback(() => {
    if (interimThrottleTimerRef.current) {
      clearTimeout(interimThrottleTimerRef.current);
      interimThrottleTimerRef.current = null;
    }
    setInterimVoiceText('');
    if (speechSessionRef.current && speechSessionRef.current.active) {
      lastMicClosedAtRef.current = Date.now();
      speechSessionRef.current.stop();
      setVoiceState('idle');
    } else {
      setVoiceState('idle');
    }
  }, []);

  // Helper to render the Voice Mode button across both Easy/Medium and Normal practice views
  const renderVoiceButton = () => {
    if (voiceState === 'listening') {
      return (
        <button
          onClick={handleStopVoiceInput}
          className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-[0_0_30px_rgba(244,63,94,0.85)] cursor-pointer animate-pulse transition-all"
          title="Слушаю... Нажмите, чтобы остановить запись и проверить фразу (V)"
        >
          <Square className="w-5 h-5 fill-current" />
        </button>
      );
    }

    if (voiceState === 'processing') {
      return (
        <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-black/60 border border-sky-400/40 text-sky-300 flex items-center justify-center shadow-lg">
          <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
        </div>
      );
    }

    if (voiceState === 'revealing') {
      return (
        <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 flex items-center justify-center shadow-lg animate-pulse">
          <Languages className="w-6 h-6 text-sky-300" />
        </div>
      );
    }

    return (
      <div className="relative inline-flex items-center justify-center">
        <button
          onClick={() => handleStartVoiceInput('auto')}
          className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-rose-500 hover:bg-rose-400 active:scale-95 text-white flex items-center justify-center shadow-[0_0_25px_rgba(244,63,94,0.6)] cursor-pointer transition-all group"
          title="Голосовой режим: произнесите фразу в микрофон (V)"
        >
          <Mic className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
        </button>

        {hasPartialProgress && (
          <button
            onClick={() => {
              setWordInputs({});
              setUserInput('');
              setActiveWordIndex(0);
              setRevealedWordIndices(new Set());
            }}
            className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-black/80 hover:bg-black text-white/70 hover:text-white border border-white/20 text-[10px] shadow-md transition-all cursor-pointer"
            title="Очистить и начать фразу заново (Shift+V)"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        )}
      </div>
    );
  };

  const renderVoiceStatusBanner = () => {
    if (voiceState === 'error' && voiceErrorMessage) {
      const isPermissionDenied = voiceErrorMessage.includes('Доступ к микрофону') || voiceErrorMessage.includes('заблокирован') || voiceErrorMessage.includes('разрешени');
      return (
        <div className="mb-2.5 px-4 py-2 rounded-2xl bg-rose-950/90 border border-rose-500/50 text-rose-100 text-xs shadow-xl backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-2 animate-in fade-in duration-150">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="leading-snug">{voiceErrorMessage}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
            <button
              onClick={() => handleStartVoiceInput('auto')}
              className="px-2.5 py-1 bg-rose-700 hover:bg-rose-600 active:scale-95 text-white font-medium rounded-lg text-xs shadow transition-all cursor-pointer"
            >
              {isPermissionDenied ? 'Включить микрофон' : 'Повторить'}
            </button>
            <button
              onClick={() => {
                setVoiceState('idle');
                setVoiceErrorMessage(null);
              }}
              className="p-1 hover:text-white text-rose-400 cursor-pointer"
              title="Закрыть"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      );
    }

    return null;
  };

  // Interactive Word Event Handlers for Easy Mode
  const getNextEditableIndex = (fromIndex: number, direction: 1 | -1 = 1): number => {
    let curr = fromIndex + direction;
    while (curr >= 0 && curr < parsedWords.length) {
      if (!parsedWords[curr].isSoundAnnotation && !parsedWords[curr].isPunctuation) {
        return curr;
      }
      curr += direction;
    }
    return -1;
  };

  const handleWordChange = (index: number, val: string) => {
    // If user typed space, advance to next word
    if (val.includes(' ')) {
      const trimmed = val.replace(/\s+/g, '');
      const newInputs = { ...wordInputs, [index]: trimmed };
      setWordInputs(newInputs);
      wordInputsRef.current = newInputs;

      if (checkAndTriggerCompletion(newInputs)) return;

      const nextIdx = getNextEditableIndex(index, 1);
      if (nextIdx !== -1) {
        setActiveWordIndex(nextIdx);
        focusWordInput(nextIdx, true);
      } else {
        handleCheckTranscription(getAssembledSentence(newInputs));
      }
      return;
    }

    const newInputs = { ...wordInputs, [index]: val };
    setWordInputs(newInputs);
    wordInputsRef.current = newInputs;

    // When all letters/words are green (voice, typing, hints or all together), replay turns on immediately!
    if (checkAndTriggerCompletion(newInputs)) {
      return;
    }

    // If this word is now fully matched, auto-advance to next unsolved word
    const pw = parsedWords[index];
    if (pw && pw.clean.length > 0) {
      const cleanTyped = val.toLowerCase().replace(/[^\w\u0400-\u04FF']/g, '');
      const isMatch = cleanTyped === pw.clean || (difficulty === 'easy' && pw.firstLetter && (pw.firstLetter.toLowerCase() + cleanTyped) === pw.clean);

      if (isMatch) {
        const nextUnfilled = parsedWords.findIndex((p, i) => i > index && !p.isPunctuation && !p.isSoundAnnotation && !isWordCorrect(i, newInputs));
        const nextIdx = nextUnfilled !== -1 ? nextUnfilled : getNextEditableIndex(index, 1);
        if (nextIdx !== -1) {
          setActiveWordIndex(nextIdx);
          focusWordInput(nextIdx, true);
        } else {
          // Last word reached!
          setTimeout(() => {
            if (!checkAndTriggerCompletion(newInputs)) {
              handleCheckTranscription(getAssembledSentence(newInputs));
            }
          }, 100);
        }
      }
    }
  };

  const handleWordKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const isAtStart = input.selectionStart === 0 && input.selectionEnd === 0;
    const isAtEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;

    // Escape key: exit typing mode and return to Single-Key Hotkey Mode
    if (e.key === 'Escape') {
      e.preventDefault();
      input.blur();
      setSyncFeedbackBadge('Горячие клавиши: [A/D] Фраза • [V] Голос • [R] Повтор • [H] Подсказка');
      setTimeout(() => setSyncFeedbackBadge(null), 2000);
      return;
    }

    // Shift+A / Alt+A -> Previous Phrase
    if ((e.shiftKey || e.altKey) && (e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф')) {
      e.preventDefault();
      handleGoToPreviousCue();
      return;
    }

    // Shift+D / Alt+D -> Next Phrase
    if ((e.shiftKey || e.altKey) && (e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В')) {
      e.preventDefault();
      handleSkipOrContinue();
      return;
    }

    // Shift+V / Alt+V / Ctrl+Space -> Voice Record
    if (((e.ctrlKey || e.metaKey) && e.code === 'Space') || ((e.shiftKey || e.altKey) && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М'))) {
      e.preventDefault();
      if (voiceState === 'listening') {
        handleStopVoiceInput();
      } else {
        handleStartVoiceInput(e.shiftKey ? 'full' : 'auto');
      }
      return;
    }

    // Shift+R / Alt+R -> Replay
    if ((e.shiftKey || e.altKey) && (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К')) {
      e.preventDefault();
      replayCurrentCue(1.0);
      return;
    }

    // Shift+H / Alt+H -> Hint
    if ((e.shiftKey || e.altKey) && (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р')) {
      e.preventDefault();
      handleShowNextHint();
      return;
    }

    // Alt+T: translate cue while focused
    if (e.altKey && (e.key === 't' || e.key === 'T' || e.key === 'е' || e.key === 'Е')) {
      e.preventDefault();
      handleTranslateCurrentCue();
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        const prevIdx = getNextEditableIndex(index, -1);
        const targetIdx = prevIdx !== -1 ? prevIdx : index;
        setActiveWordIndex(targetIdx);
        focusWordInput(targetIdx, true);
      } else {
        const nextIdx = getNextEditableIndex(index, 1);
        const targetIdx = nextIdx !== -1 ? nextIdx : index;
        setActiveWordIndex(targetIdx);
        focusWordInput(targetIdx, true);
      }
    } else if (e.key === 'ArrowRight') {
      // Only switch word if at the end of current word
      if (isAtEnd) {
        e.preventDefault();
        const nextIdx = getNextEditableIndex(index, 1);
        if (nextIdx !== -1) {
          setActiveWordIndex(nextIdx);
          focusWordInput(nextIdx, false);
        }
      }
    } else if (e.key === 'ArrowLeft') {
      // Only switch word if at the start of current word
      if (isAtStart) {
        e.preventDefault();
        const prevIdx = getNextEditableIndex(index, -1);
        if (prevIdx !== -1) {
          setActiveWordIndex(prevIdx);
          focusWordInput(prevIdx, false);
        }
      }
    } else if (e.key === ' ') {
      e.preventDefault();
      // Space enters current word and moves to next word; if last, checks transcription
      const nextIdx = getNextEditableIndex(index, 1);
      if (nextIdx !== -1) {
        setActiveWordIndex(nextIdx);
        focusWordInput(nextIdx, true);
      } else {
        handleCheckTranscription();
      }
    } else if (e.key === 'Backspace' && isAtStart && input.value.length === 0) {
      const prevIdx = getNextEditableIndex(index, -1);
      if (prevIdx !== -1) {
        e.preventDefault();
        setActiveWordIndex(prevIdx);
        focusWordInput(prevIdx, false);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const areAllWordsFilled = parsedWords.every((pw, i) => {
        if (pw.isSoundAnnotation || pw.isPunctuation) return true;
        const val = (wordInputs[i] || '').trim();
        return val.length > 0;
      });

      if (areAllWordsFilled) {
        handleCheckTranscription();
      } else {
        // Accidental Enter: jump to next editable word instead of checking and spoiling answers
        const nextUnfilled = parsedWords.findIndex((pw, i) => i > index && !pw.isSoundAnnotation && !pw.isPunctuation && !(wordInputs[i] || '').trim());
        const nextIdx = nextUnfilled !== -1 ? nextUnfilled : getNextEditableIndex(index, 1);
        if (nextIdx !== -1) {
          setActiveWordIndex(nextIdx);
          focusWordInput(nextIdx, true);
        }
      }
    }
  };

  // Click or tap on any word square makes it active for typing immediately
  const handleWordClick = useCallback((index: number, forceSelectAll = false) => {
    const targetPw = parsedWords[index];
    if (!targetPw || targetPw.isSoundAnnotation || targetPw.isPunctuation) return;
    if (isYouTube) {
      ytPlayerRef.current?.pauseVideo();
      setIsPlaying(false);
    } else if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
      setIsPlaying(false);
    }
    setShowPracticeOverlay(true);

    const isSwitchingWord = activeWordIndex !== index;

    // If word input is empty but word was marked correct or revealed, prefill it for editing
    if (wordInputs[index] === undefined) {
      if (evaluations[activeSegment?.id || '']?.isFullyCorrect || revealedWordIndices.has(index) || isWordCorrect(index)) {
        setWordInputs(prev => ({
          ...prev,
          [index]: targetPw.displayClean,
        }));
      }
    }

    setActiveWordIndex(index);
    focusWordInput(index, isSwitchingWord || forceSelectAll);
  }, [parsedWords, wordInputs, activeSegment, evaluations, revealedWordIndices, isWordCorrect, focusWordInput, activeWordIndex]);

  // Floating Hint button reveals next unsolved word and advances cursor
  const handleShowNextHint = () => {
    if (parsedWords.length === 0) return;

    // Prefer current active word if not yet solved and is an actual word
    let targetIndex = (activeWordIndex >= 0 && !parsedWords[activeWordIndex]?.isPunctuation && !parsedWords[activeWordIndex]?.isSoundAnnotation && !isWordCorrect(activeWordIndex)) 
      ? activeWordIndex 
      : -1;

    // Otherwise find the first unsolved word
    if (targetIndex === -1) {
      targetIndex = parsedWords.findIndex((pw, idx) => !pw.isPunctuation && !pw.isSoundAnnotation && !isWordCorrect(idx));
    }

    if (targetIndex === -1) return;

    const pw = parsedWords[targetIndex];
    setRevealedWordIndices(prev => new Set(prev).add(targetIndex));
    setWordInputs(prev => {
      const updated = {
        ...prev,
        [targetIndex]: pw.displayClean,
      };
      wordInputsRef.current = updated;
      const allDone = parsedWords.every((p, idx) =>
        idx === targetIndex ? true : (p.isSoundAnnotation || p.isPunctuation || isWordCorrect(idx, updated))
      );
      if (allDone) {
        setTimeout(() => checkAndTriggerCompletion(updated), 50);
      }
      return updated;
    });

    setHintsRevealed(prev => prev + 1);

    // Advance to next editable word
    const nextIdx = getNextEditableIndex(targetIndex, 1);
    const finalNextIdx = nextIdx !== -1 ? nextIdx : targetIndex;
    setActiveWordIndex(finalNextIdx);
    focusWordInput(finalNextIdx, true);
  };

  // Return to previous subtitle cue to retry / improve score
  const handleGoToPreviousCue = useCallback(() => {
    if (!segments || segments.length === 0) return;
    const curIdx = activeSegmentIndex >= 0 ? activeSegmentIndex : 0;
    if (curIdx <= 0) {
      setSyncFeedbackBadge('Это первая фраза');
      setTimeout(() => setSyncFeedbackBadge(null), 1200);
      return;
    }
    const prevIdx = curIdx - 1;
    clearCompletionHold();
    setShowCheckmark(false);
    setIsReinforcementReplay(false);
    isReinforcementReplayRef.current = false;
    isReplayingCueRef.current = false;
    isSeekingToReplayStartRef.current = false;
    hasAdvancedCurrentSegmentRef.current = false;
    isTransitioningRef.current = false;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    playCue(prevIdx, playbackSpeed, true);
  }, [segments, activeSegmentIndex, playCue, playbackSpeed]);

  // Skip / Continue to next subtitle cue
  const handleSkipOrContinue = useCallback(() => {
    clearCompletionHold();
    setShowCheckmark(false);
    setIsReinforcementReplay(false);
    isReinforcementReplayRef.current = false;
    isReplayingCueRef.current = false;
    isSeekingToReplayStartRef.current = false;
    hasAdvancedCurrentSegmentRef.current = false;
    isTransitioningRef.current = false;
    if (autoAdvanceTimerRef.current) {
      clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
    jumpNextCue();
  }, [jumpNextCue]);

  // KEYBOARD NAVIGATION
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInputActive = activeEl && (
        activeEl.tagName === 'INPUT' || 
        activeEl.tagName === 'TEXTAREA' || 
        activeEl.tagName === 'SELECT' ||
        (activeEl as HTMLElement).isContentEditable ||
        activeEl.getAttribute('contenteditable') === 'true'
      );

      // If user is typing in ANY input field:
      if (isInputActive) {
        const isDictationInput = activeEl?.getAttribute('data-word-input') === 'true' || activeEl?.id === 'normal-dictation-input';

        // If typing in a modal, search bar, or general input (NOT a dictation box), DO NOT intercept hotkeys!
        if (!isDictationInput) {
          return;
        }

        // Inside player dictation input box:
        if (e.altKey && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М')) {
          e.preventDefault();
          if (voiceState === 'listening') {
            handleStopVoiceInput();
          } else {
            handleStartVoiceInput(e.shiftKey ? 'full' : 'auto');
          }
          return;
        }

        if (activeEl.getAttribute('data-word-input') === 'true') {
          return; // handled by handleWordKeyDown on the inline input
        }

        // Normal difficulty single input box:
        if (e.key === 'Enter') {
          e.preventDefault();
          handleCheckTranscription();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          replayCurrentCue(1.0);
        } else if (e.key === 'ArrowLeft' && (e.altKey || (inputRef.current?.selectionStart === 0 && inputRef.current?.selectionEnd === 0))) {
          e.preventDefault();
          replayCurrentCue(1.0);
        } else if (e.key === 'Escape') {
          (activeEl as HTMLElement).blur();
        }
        return;
      }

      // If any modal/dialog overlay is open on the screen, ignore video player hotkeys completely
      const isModalOpenOnPage = isHelpOpen || isSettingsOpen || isSubtitleMenuOpen || Boolean(document.querySelector('.fixed.inset-0'));
      if (isModalOpenOnPage) {
        if (e.key === 'Escape') {
          if (isHelpOpen) setIsHelpOpen(false);
          if (isSettingsOpen) setIsSettingsOpen(false);
          if (isSubtitleMenuOpen) setIsSubtitleMenuOpen(false);
        }
        return;
      }

      // Outside input (Hotkey & Voice Navigation Mode):
      if (showPracticeOverlay) {
        // Previous Phrase (A / Ф / ←)
        if (e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф') {
          if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            handleGoToPreviousCue();
            return;
          }
        }

        // Next Phrase / Skip (D / В / →)
        if (e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В') {
          if (!e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            handleSkipOrContinue();
            return;
          }
        }

        // Voice Mode (V / М)
        if (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М') {
          if (e.repeat) {
            e.preventDefault();
            return;
          }
          e.preventDefault();
          vKeyDownTimeRef.current = Date.now();
          if (voiceState === 'listening') {
            handleStopVoiceInput();
          } else {
            isPushToTalkRef.current = true;
            handleStartVoiceInput(e.shiftKey ? 'full' : 'auto');
          }
          return;
        }

        // Replay cue audio at 1.0x (original) on Space, Tab, or R
        if (e.code === 'Space' || e.key === 'Tab' || e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
          e.preventDefault();
          replayCurrentCue(1.0);
          return;
        }

        // Hint (H / Р)
        if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
          e.preventDefault();
          handleShowNextHint();
          return;
        }

        // Enter: enter text typing mode on active word or check full transcription
        if (e.key === 'Enter') {
          e.preventDefault();
          const areAllWordsFilled = parsedWords.every((pw, i) => {
            if (pw.isSoundAnnotation || pw.isPunctuation) return true;
            const val = (wordInputs[i] || '').trim();
            return val.length > 0;
          });
          if (areAllWordsFilled) {
            handleCheckTranscription();
          } else {
            const nextUnfilled = parsedWords.findIndex((pw, i) => !pw.isSoundAnnotation && !pw.isPunctuation && !(wordInputs[i] || '').trim());
            const targetIdx = nextUnfilled !== -1 ? nextUnfilled : (activeWordIndex >= 0 ? activeWordIndex : 0);
            setActiveWordIndex(targetIdx);
            focusWordInput(targetIdx, true);
          }
          return;
        }

        if ((difficulty === 'easy' || difficulty === 'medium') && parsedWords.length > 0) {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            const nextIdx = getNextEditableIndex(activeWordIndex, 1);
            if (nextIdx !== -1) {
              setActiveWordIndex(nextIdx);
            }
            return;
          }
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            const prevIdx = getNextEditableIndex(activeWordIndex, -1);
            if (prevIdx !== -1) {
              setActiveWordIndex(prevIdx);
            }
            return;
          }
          if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
            const targetIdx = activeWordIndex >= 0 && !parsedWords[activeWordIndex]?.isPunctuation && !parsedWords[activeWordIndex]?.isSoundAnnotation
              ? activeWordIndex
              : parsedWords.findIndex(pw => !pw.isPunctuation && !pw.isSoundAnnotation && !isWordCorrect(pw.index));
            
            if (targetIdx !== -1) {
              e.preventDefault();
              setActiveWordIndex(targetIdx);
              focusWordInput(targetIdx, false);
              const currentVal = wordInputs[targetIdx] || '';
              handleWordChange(targetIdx, currentVal + e.key);
              return;
            }
          }
        }
      }

      if (e.key === 'Escape') {
        if (isHelpOpen) {
          setIsHelpOpen(false);
          return;
        }
        if (isSettingsOpen) {
          setIsSettingsOpen(false);
          return;
        }
        if (isSubtitleMenuOpen) {
          setIsSubtitleMenuOpen(false);
          return;
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.shiftKey) {
          handleUpdateSubtitleOffset(-0.1);
        } else {
          handleSeekPrevCue();
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.shiftKey) {
          handleUpdateSubtitleOffset(0.1);
        } else {
          handleSeekNextCue();
        }
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
        e.preventDefault();
        if (showPracticeOverlay || playerMode === 'practice') {
          handleShowNextHint();
        } else {
          setIsHelpOpen(prev => !prev);
        }
      } else if (e.key === 't' || e.key === 'T' || e.key === 'е' || e.key === 'Е') {
        e.preventDefault();
        handleTranslateCurrentCue();
      } else if (e.key === 's' || e.key === 'S' || e.key === 'ы' || e.key === 'Ы') {
        e.preventDefault();
        handleCycleSubtitleMode();
      } else if (e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф') {
        e.preventDefault();
        if (showPracticeOverlay || playerMode === 'practice') {
          handleGoToPreviousCue();
        } else {
          setAutoPlayNext(prev => {
            const next = !prev;
            setSyncFeedbackBadge(`Автовоспроизведение: ${next ? 'ВКЛ' : 'ВЫКЛ'}`);
            setTimeout(() => setSyncFeedbackBadge(null), 1500);
            return next;
          });
        }
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В') {
        e.preventDefault();
        if (showPracticeOverlay || playerMode === 'practice') {
          handleSkipOrContinue();
        } else {
          switchPlayerMode('practice');
        }
      } else if (e.key === 'p' || e.key === 'P' || e.key === 'з' || e.key === 'З') {
        e.preventDefault();
        setAutoPauseOnTabSwitch(prev => {
          const next = !prev;
          setSyncFeedbackBadge(`Автопауза вкладки: ${next ? 'ВКЛ' : 'ВЫКЛ'}`);
          setTimeout(() => setSyncFeedbackBadge(null), 1500);
          return next;
        });
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'с' || e.key === 'С') {
        e.preventDefault();
        if (showEnSubtitles || showRuSubtitles) {
          // Save currently selected tracks before turning off
          selectedSubtracksRef.current = {
            en: showEnSubtitles,
            ru: showRuSubtitles,
          };
          setShowEnSubtitles(false);
          setShowRuSubtitles(false);
          try {
            localStorage.setItem('dictalearn_show_en_subs', 'false');
            localStorage.setItem('dictalearn_show_ru_subs', 'false');
          } catch {}
          setSyncFeedbackBadge('Субтитры: ВЫКЛ');
        } else {
          // Turn ON only the selected subtitles!
          let targetEn = (selectedSubtracksRef.current.en ?? false) && segments.length > 0;
          let targetRu = (selectedSubtracksRef.current.ru ?? false) && localRussianSegments.length > 0;

          // If neither was active, fallback to available subtitles
          if (!targetEn && !targetRu) {
            targetEn = segments.length > 0;
            targetRu = !targetEn && localRussianSegments.length > 0;
          }

          setShowEnSubtitles(targetEn);
          setShowRuSubtitles(targetRu);
          selectedSubtracksRef.current = { en: targetEn, ru: targetRu };
          try {
            localStorage.setItem('dictalearn_show_en_subs', targetEn ? 'true' : 'false');
            localStorage.setItem('dictalearn_show_ru_subs', targetRu ? 'true' : 'false');
          } catch {}
          const label = targetEn && targetRu ? 'EN + RU' : targetEn ? 'EN' : targetRu ? 'RU' : 'ВКЛ';
          setSyncFeedbackBadge(`Субтитры: ${label}`);
        }
        setTimeout(() => setSyncFeedbackBadge(null), 1200);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        decreaseSubtitleSize();
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        increaseSubtitleSize();
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'с' || e.key === 'С') {
        if (isYouTube) {
          e.preventDefault();
          toggleYouTubeNativeCaptions();
        }
      } else if (e.key === '1') {
        e.preventDefault();
        if (segments.length > 0) {
          setShowEnSubtitles(prev => {
            const next = !prev;
            selectedSubtracksRef.current.en = next;
            try {
              localStorage.setItem('dictalearn_show_en_subs', next ? 'true' : 'false');
            } catch {}
            setSyncFeedbackBadge(`Английские субтитры: ${next ? 'ВКЛ' : 'ВЫКЛ'}`);
            setTimeout(() => setSyncFeedbackBadge(null), 1200);
            return next;
          });
        }
      } else if (e.key === '2') {
        e.preventDefault();
        if (localRussianSegments.length > 0) {
          setShowRuSubtitles(prev => {
            const next = !prev;
            selectedSubtracksRef.current.ru = next;
            try {
              localStorage.setItem('dictalearn_show_ru_subs', next ? 'true' : 'false');
            } catch {}
            setSyncFeedbackBadge(`Русские субтитры: ${next ? 'ВКЛ' : 'ВЫКЛ'}`);
            setTimeout(() => setSyncFeedbackBadge(null), 1200);
            return next;
          });
        } else {
          setSyncFeedbackBadge('Русские субтитры не добавлены');
          setTimeout(() => setSyncFeedbackBadge(null), 1500);
        }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        replayCurrentCue(1.0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume(v => {
          const next = Math.min(1, v + 0.1);
          if (isYouTube && ytPlayerRef.current) {
            ytPlayerRef.current.unMute?.();
            ytPlayerRef.current.setVolume?.(Math.round(next * 100));
          } else if (videoRef.current) {
            videoRef.current.volume = next;
          }
          return next;
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setVolume(v => {
          const next = Math.max(0, v - 0.1);
          if (isYouTube && ytPlayerRef.current) {
            ytPlayerRef.current.setVolume?.(Math.round(next * 100));
            if (next === 0) ytPlayerRef.current.mute?.();
          } else if (videoRef.current) {
            videoRef.current.volume = next;
          }
          return next;
        });
      } else if (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') {
        e.preventDefault();
        setIsMuted(m => {
          const next = !m;
          if (isYouTube && ytPlayerRef.current) {
            if (next) ytPlayerRef.current.mute?.();
            else ytPlayerRef.current.unMute?.();
          } else if (videoRef.current) {
            videoRef.current.muted = next;
          }
          return next;
        });
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === '[') {
        e.preventDefault();
        handleUpdateSubtitleOffset(-0.1);
      } else if (e.key === ']') {
        e.preventDefault();
        handleUpdateSubtitleOffset(0.1);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М') {
        if (isPushToTalkRef.current) {
          isPushToTalkRef.current = false;
          const duration = Date.now() - vKeyDownTimeRef.current;
          // If held for 250ms or longer, this was a Push-To-Talk hold: stop listening immediately!
          if (duration >= 250) {
            handleStopVoiceInput();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    togglePlay, 
    replayCurrentCue, 
    jumpNextCue, 
    handleCheckTranscription, 
    handleStartVoiceInput,
    handleStopVoiceInput,
    voiceState,
    playbackSpeed,
    isHelpOpen,
    isSettingsOpen,
    isSubtitleMenuOpen,
    showPracticeOverlay,
    difficulty,
    activeWordIndex,
    parsedWords,
    handleUpdateSubtitleOffset,
    handleSeekPrevCue,
    handleSeekNextCue,
    handleTranslateCurrentCue,
    handleCycleSubtitleMode,
    decreaseSubtitleSize,
    increaseSubtitleSize,
    handleAdjustSpeed,
    toggleFullscreen
  ]);

  return (
    <div
      ref={containerRef}
      onMouseMove={resetControlsTimer}
      onClick={resetControlsTimer}
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingSubOverPlayer(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingSubOverPlayer(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingSubOverPlayer(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDraggingSubOverPlayer(false);
        if (e.dataTransfer?.files?.length) {
          handleDropFilesOnPlayer(e.dataTransfer.files);
        }
      }}
      className={`group/player relative w-full overflow-hidden bg-black flex flex-col justify-between select-none ${
        isFullscreen ? 'h-screen w-screen' : 'aspect-video max-h-[78vh] rounded-2xl shadow-2xl border border-stone-800'
      }`}
    >
      {/* Drag & Drop Subtitles Overlay for Player */}
      {isDraggingSubOverPlayer && (
        <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-150 border-4 border-dashed border-amber-400 pointer-events-none">
          <div className="p-4 rounded-full bg-amber-500/20 text-amber-400 mb-3 scale-125">
            <Upload className="w-10 h-10 animate-bounce" />
          </div>
          <span className="text-xl sm:text-2xl font-bold text-white tracking-wide">
            Отпустите субтитры здесь
          </span>
          <span className="text-sm text-amber-300 font-medium mt-1.5 max-w-md">
            Файл (.srt или .vtt) мгновенно загрузится в плеер и автоматически разобьется на фразы для тренировки
          </span>
        </div>
      )}
      {/* Top Right Close Button */}
      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-40 p-2 sm:p-2.5 rounded-full bg-black/40 hover:bg-black/60 active:scale-95 text-white/70 hover:text-white backdrop-blur-md shadow-lg transition-all border border-white/10 flex items-center justify-center cursor-pointer"
          title="Закрыть плеер и вернуться к сериалу"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
        </button>
      )}

      {/* Top Left Badges (Only shown for non-YouTube local videos if needed; YouTube top header is completely clean) */}
      {!isYouTube && segments.length === 0 && (
        <div className="absolute top-4 left-4 z-30 flex flex-wrap items-center gap-2 max-w-[85%]">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsQuickSubModalOpen(true)}
              className="px-3.5 py-1.5 rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 backdrop-blur-md text-white text-xs font-bold shadow-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-sky-500/25 animate-pulse"
              title="Распознать речь через Whisper или добавить субтитры"
            >
              <Languages className="w-3.5 h-3.5" />
              <span>Whisper / Субтитры</span>
            </button>
            <button
              onClick={() => enSubFileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-full bg-black/75 hover:bg-black/90 backdrop-blur-md border border-white/20 hover:border-white/40 text-white/80 hover:text-white text-xs font-semibold shadow-lg transition-all flex items-center gap-1.5 cursor-pointer"
              title="Загрузить субтитры (.srt / .vtt) с компьютера"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Файл .srt / .vtt</span>
            </button>
          </div>
        </div>
      )}

      {/* Sync Offset Toast Badge */}
      {syncFeedbackBadge && (
        <div className="absolute top-5 left-1/2 -translate-x-1/2 z-40 pointer-events-none animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="px-4 py-2 rounded-2xl bg-black/85 backdrop-blur-xl border border-sky-400/50 text-sky-300 font-mono text-xs font-semibold shadow-2xl flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
            <span>{syncFeedbackBadge}</span>
          </div>
        </div>
      )}

      {/* 1. Video Canvas */}
      <div 
        className="relative w-full h-full flex items-center justify-center cursor-pointer overflow-hidden bg-black select-none"
        onClick={(e) => {
          if ((e.target as HTMLElement).tagName === 'VIDEO' || (e.target as HTMLElement).classList.contains('video-tap-area')) {
            if (isSettingsOpen) {
              setIsSettingsOpen(false);
            } else {
              togglePlay();
            }
          }
        }}
        onDoubleClick={toggleFullscreen}
      >
        {isYouTube ? (
          <div className="w-full h-full relative flex items-center justify-center bg-black overflow-hidden">
            <div 
              ref={ytContainerRef}
              id="youtube-player-mount"
              className="w-full h-full pointer-events-auto"
            />
            {/* Click overlay for play/pause and fullscreen - only when native controls are off */}
            {!ytNativeControlsEnabled && (
              <div 
                className="video-tap-area absolute inset-0 z-10 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isSettingsOpen) {
                    setIsSettingsOpen(false);
                  } else {
                    togglePlay();
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  toggleFullscreen();
                }}
              />
            )}



            {ytEmbedError && (
              <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-6 text-center z-20">
                <Youtube className="w-12 h-12 text-red-500 mb-3" />
                <p className="text-base font-bold text-white mb-1">Воспроизведение ограничено автором</p>
                <p className="text-xs text-slate-300 max-w-md mb-4">{ytEmbedError}</p>
                <a
                  href={`https://www.youtube.com/watch?v=${ytVideoId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition-all shadow-md cursor-pointer"
                >
                  Смотреть на YouTube
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="w-full h-full relative flex items-center justify-center">
            <video
              ref={videoRef}
              playsInline
              muted={isMuted}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onTimeUpdate={handleVideoTimeUpdate}
              onLoadedMetadata={handleLoadedMetadata}
              className="w-full h-full object-contain"
            />

          </div>
        )}

        <div className="video-tap-area absolute inset-0 z-0" />

        {/* Play/Pause Animation Center Indicator */}
        {playPauseIndicator && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 animate-out fade-out zoom-out-95 duration-500">
            <div className="p-5 rounded-full bg-black/60 text-white backdrop-blur-md shadow-2xl border border-white/20">
              {playPauseIndicator === 'play' ? (
                <Play className="w-12 h-12 fill-current" />
              ) : (
                <Pause className="w-12 h-12 fill-current" />
              )}
            </div>
          </div>
        )}

        {/* Subtitles Overlay (Live Dual/Single Subtitles or Reinforcement Replay — frameless translucent, zero GPU backdrop-blur stutter) */}
        {((isReinforcementReplay || showCheckmark) && activeSegment) ? (
          <div className="absolute bottom-24 sm:bottom-28 left-4 right-4 flex justify-center pointer-events-none z-20">
            <div className={`bg-black/55 font-medium text-center shadow-[0_4px_24px_rgba(0,0,0,0.45)] max-w-3xl leading-relaxed rounded-xl flex flex-col gap-1.5 ${SUBTITLE_SIZE_CLASSES[subtitleSize]}`}>
              {difficulty === 'normal' && currentDiff && !currentDiff.isFullyCorrect && currentDiff.userRawInput && (
                <div className="text-rose-300/95 line-through decoration-rose-400/70 font-normal drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {currentDiff.userRawInput}
                </div>
              )}
              <div className="text-emerald-300 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">{activeSegment.text}</div>
              {showRuSubtitles && currentRussianCueText && (
                <div className="text-amber-300 font-medium drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {currentRussianCueText}
                </div>
              )}
            </div>
          </div>
        ) : (!showPracticeOverlay && (currentSpokenSubtitle || (showRuSubtitles && currentRussianCueText))) ? (
          <div className="absolute bottom-24 sm:bottom-28 left-4 right-4 flex justify-center pointer-events-none z-20">
            <div className={`bg-black/55 text-center shadow-[0_4px_24px_rgba(0,0,0,0.45)] max-w-3xl leading-relaxed rounded-xl flex flex-col gap-1.5 ${SUBTITLE_SIZE_CLASSES[subtitleSize]}`}>
              {currentSpokenSubtitle && (
                <div className={`font-medium drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)] ${evaluations[currentSpokenSubtitle.id]?.isFullyCorrect ? 'text-emerald-300' : 'text-white'}`}>
                  {currentSpokenSubtitle.text}
                </div>
              )}
              {showRuSubtitles && currentRussianCueText && (
                <div className="text-amber-300 font-medium drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  {currentRussianCueText}
                </div>
              )}
            </div>
          </div>
        ) : null}

        {/* 2. ULTRA-LIGHTWEIGHT FRAMELESS FLOATING WORD SQUARES (NO BIG FRAME) */}
        {showPracticeOverlay && activeSegment && !showCheckmark && !isReinforcementReplay && (
          (difficulty === 'easy' || difficulty === 'medium') ? (
            <div 
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-20 sm:bottom-24 flex flex-col items-center justify-center z-35 pointer-events-auto animate-in fade-in duration-200 w-full max-w-5xl sm:max-w-6xl px-2 sm:px-4"
            >
              {/* Optional live subtitle cue in practice mode if enabled */}
              {showRuSubtitles && currentRussianCueText && (
                <div className="mb-4 px-4 py-1.5 rounded-full bg-black/40 backdrop-blur-md border border-white/10 text-white/70 text-xs sm:text-sm font-normal text-center shadow-lg max-w-2xl animate-in fade-in duration-150">
                  {currentRussianCueText}
                </div>
              )}

              {/* Voice mode status banner */}
              {renderVoiceStatusBanner()}

              {/* Central Sentence Area with Left & Right Circular Ghost Navigation */}
              <div className="relative flex items-center justify-between w-full max-w-5xl sm:max-w-6xl px-1 sm:px-3">
                {/* 0.4s Green Completion Pill ("Всё ок") — positioned absolutely so zero layout shift occurs */}
                {isCompletionHold && (
                  <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
                    <div className="px-3.5 py-1 rounded-full bg-emerald-950/90 border border-emerald-400/50 text-emerald-300 text-xs sm:text-sm font-semibold shadow-[0_4px_20px_rgba(16,185,129,0.3)] flex items-center gap-1.5 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.75]" />
                      <span>Всё ок</span>
                    </div>
                  </div>
                )}

                {/* Left Ghost Navigation (Назад) */}
                <div className="flex flex-col items-center gap-1.5 shrink-0 select-none">
                  <button
                    onClick={handleGoToPreviousCue}
                    disabled={activeSegmentIndex <= 0}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/70 hover:text-white disabled:opacity-0 disabled:pointer-events-none transition-colors flex items-center justify-center border border-white/[0.08] cursor-pointer shadow-lg group"
                    title="Предыдущая фраза (A / ←)"
                  >
                    <ChevronLeft className="w-5 h-5 group-hover:-translate-x-0.5 transition-transform" />
                  </button>
                  <div className="flex flex-col items-center text-center">
                    <span className="text-[11px] text-white/60 font-medium leading-tight">Назад</span>
                    <span className="text-[9px] text-white/35 font-mono">A</span>
                  </div>
                </div>

                {/* Central Sentence Area (Frameless feathered radial vignette — zero GPU backdrop-blur stutter) */}
                <div className="relative flex-1 mx-2 sm:mx-4 px-4 sm:px-10 py-3.5 sm:py-5 flex flex-wrap items-baseline justify-center gap-x-3 sm:gap-x-5 gap-y-3 sm:gap-y-4 max-w-4xl sm:max-w-5xl leading-relaxed text-center select-none">
                  <div 
                    className="absolute -inset-x-10 -inset-y-5 sm:-inset-x-14 sm:-inset-y-6 -z-10 pointer-events-none bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.72)_0%,rgba(0,0,0,0.44)_54%,transparent_88%)]" 
                  />

                  {parsedWords.map((pw) => {
                    // Punctuation marks (no box, natural inline typography)
                    if (pw.isPunctuation) {
                      return (
                        <span
                          key={pw.index}
                          className="text-white/60 font-mono text-xl sm:text-3xl font-normal select-none self-center drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]"
                        >
                          {pw.displayClean}
                        </span>
                      );
                    }

                    const isCorrect = isCompletionHold || isWordCorrect(pw.index);
                    const isActive = pw.index === activeWordIndex;
                    const showActiveHighlight = isActive && !isCorrect && voiceState !== 'listening' && !isCompletionHold;
                    const isRevealed = revealedWordIndices.has(pw.index);
                    const rawVal = wordInputs[pw.index];
                    const currentVal = isCorrect
                      ? pw.displayClean
                      : rawVal !== undefined 
                      ? rawVal 
                      : (evaluations[activeSegment?.id || '']?.isFullyCorrect 
                          ? pw.displayClean 
                          : (revealedWordIndices.has(pw.index) 
                              ? pw.displayClean 
                              : ''));

                    // Unified fixed-geometry word slot across blank, typing, speaking, and green-correct states (0.0px jitter!)
                    return (
                      <div
                        key={pw.index}
                        onPointerDown={(e) => {
                          if (pw.isSoundAnnotation || pw.isPunctuation || isCompletionHold) return;
                          if ((e.target as HTMLElement).tagName !== 'INPUT') {
                            e.preventDefault();
                            handleWordClick(pw.index, true);
                          }
                        }}
                        onClick={() => {
                          if (!pw.isSoundAnnotation && !pw.isPunctuation && !isCompletionHold) {
                            handleWordClick(pw.index);
                          }
                        }}
                        className={`relative inline-flex items-baseline justify-center transition-colors duration-150 select-none ${
                          pw.isSoundAnnotation
                            ? 'px-1 text-white/40 font-mono text-xs sm:text-sm cursor-default'
                            : showActiveHighlight
                            ? 'px-1.5 py-0.5 rounded-xl border border-rose-500/85 bg-rose-500/10 shadow-[0_0_16px_rgba(244,63,94,0.3)] z-10 cursor-pointer'
                            : 'px-1.5 py-0.5 rounded-xl border border-transparent hover:bg-white/[0.04] cursor-pointer'
                        }`}
                        title={
                          pw.isSoundAnnotation
                            ? 'Звуковое обозначение (пропускается)'
                            : isCorrect
                            ? 'Правильно!'
                            : 'Нажмите, чтобы ввести слово'
                        }
                      >
                        <div className="flex items-baseline justify-center font-mono text-xl sm:text-3xl whitespace-nowrap">
                          {/* Prefix punctuation */}
                          {pw.prefixPunct && (
                            <span className="text-white/40 font-mono text-base sm:text-xl mr-0.5 select-none">{pw.prefixPunct}</span>
                          )}

                          {/* Word content */}
                          {pw.isSoundAnnotation ? (
                            <span className="font-mono text-xs sm:text-sm font-medium text-white/40 tracking-tight">
                              [{pw.displayClean}]
                            </span>
                          ) : (
                            <div className="relative inline-flex items-baseline justify-center">
                              {/* Transparent functional input overlaid on the word */}
                              <input
                                ref={el => { wordInputRefs.current[pw.index] = el; }}
                                data-word-input="true"
                                data-word-index={pw.index}
                                type="text"
                                readOnly={isCorrect}
                                autoCapitalize="none"
                                autoComplete="off"
                                autoCorrect="off"
                                spellCheck={false}
                                tabIndex={isCorrect ? -1 : 0}
                                maxLength={pw.displayClean.length + 2}
                                value={currentVal ?? ''}
                                onChange={e => {
                                  if (!isCorrect) handleWordChange(pw.index, e.target.value);
                                }}
                                onKeyDown={e => handleWordKeyDown(pw.index, e)}
                                onFocus={() => {
                                  if (isCompletionHoldRef.current) return;
                                  setShowPracticeOverlay(true);
                                  setActiveWordIndex(pw.index);
                                  if (wordInputs[pw.index] === undefined) {
                                    if (evaluations[activeSegment?.id || '']?.isFullyCorrect || revealedWordIndices.has(pw.index) || isWordCorrect(pw.index)) {
                                      setWordInputs(prev => ({
                                        ...prev,
                                        [pw.index]: pw.displayClean,
                                      }));
                                    }
                                  }
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!isCompletionHold) handleWordClick(pw.index);
                                }}
                                className={`absolute inset-0 w-full h-full opacity-0 z-20 ${isCorrect ? 'pointer-events-none' : 'cursor-text'}`}
                              />

                              {/* Fixed-width character cells: identical pixel width in blank, white, and green states */}
                              <div className="relative z-10 flex items-baseline gap-0.5 sm:gap-1 select-none font-mono text-xl sm:text-3xl">
                                {Array.from({ length: pw.displayClean.length }).map((_, charIdx) => {
                                  const isTyped = !isCorrect && charIdx < currentVal.length;
                                  const typedChar = currentVal[charIdx];
                                  const isFirstLetterHint = !isCorrect && charIdx === 0 && !isTyped && difficulty === 'easy';
                                  const isGreenChar = isCorrect || isRevealed;

                                  const charToDisplay = isGreenChar
                                    ? pw.displayClean[charIdx]
                                    : isTyped 
                                    ? typedChar 
                                    : (isFirstLetterHint ? pw.firstLetter : '');

                                  return (
                                    <span 
                                      key={charIdx} 
                                      className="inline-flex flex-col items-center justify-end w-[1.08ch] sm:w-[1.18ch]"
                                    >
                                      <span 
                                        className={`font-mono text-xl sm:text-3xl leading-none text-center select-none not-italic transition-colors duration-100 ${
                                          isGreenChar
                                            ? 'text-emerald-400 font-semibold drop-shadow-[0_2px_10px_rgba(16,185,129,0.45)]'
                                            : isTyped 
                                            ? 'text-white font-semibold drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]' 
                                            : isFirstLetterHint 
                                            ? 'text-white/35 font-normal not-italic select-none' 
                                            : 'text-transparent'
                                        }`}
                                      >
                                        {charToDisplay || '·'}
                                      </span>

                                      {/* Underline dash (kept at identical 2px height when green with bg-transparent so row height never shifts) */}
                                      <span 
                                        className={`w-full h-[2px] rounded-full mt-1 sm:mt-1.5 transition-colors duration-100 ${
                                          isGreenChar
                                            ? 'bg-transparent'
                                            : showActiveHighlight 
                                            ? 'bg-rose-400 shadow-[0_0_8px_rgba(244,63,94,0.6)]' 
                                            : isTyped
                                            ? 'bg-white/80 shadow-[0_0_6px_rgba(255,255,255,0.4)]'
                                            : isFirstLetterHint
                                            ? 'bg-white/25'
                                            : 'bg-white/30'
                                        }`} 
                                      />
                                    </span>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Suffix punctuation */}
                          {pw.punct && (
                            <span className="text-white/60 font-mono text-base sm:text-xl ml-0.5 select-none">{pw.punct}</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Right Ghost Navigation (Далее) */}
                <div className="flex flex-col items-center gap-1.5 shrink-0 select-none">
                  <button
                    onClick={handleSkipOrContinue}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/70 hover:text-white transition-colors flex items-center justify-center border border-white/[0.08] cursor-pointer shadow-lg group"
                    title="Следующая фраза (D / →)"
                  >
                    <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                  <div className="flex flex-col items-center text-center">
                    <span className="text-[11px] text-white/60 font-medium leading-tight">Далее</span>
                    <span className="text-[9px] text-white/35 font-mono">D</span>
                  </div>
                </div>
              </div>

              {/* Action Controls Row (Placed underneath the sentence) */}
              <div className="flex items-center justify-center gap-5 sm:gap-7 mt-5 sm:mt-6 select-none">
                {/* Primary: 🎙 Озвучить */}
                <div className="flex flex-col items-center gap-1.5">
                  {renderVoiceButton()}
                  <span className="text-xs text-white/90 font-medium">
                    {voiceState === 'listening' ? 'Слушаю...' : 'Озвучить'}
                  </span>
                </div>

                {/* Secondary: ↻ Повтор 1.0x (Оригинал) */}
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    onClick={() => replayCurrentCue(1.0)}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/80 hover:text-white transition-colors border border-white/[0.08] flex items-center justify-center shadow-lg cursor-pointer group"
                    title="Слушать отрывок сначала со скоростью 1.0x (оригинал) [R / Tab]"
                  >
                    <RotateCcw className="w-5 h-5 group-hover:-rotate-45 transition-transform" />
                  </button>
                  <span className="text-xs text-white/60 font-medium">Повтор</span>
                </div>

                {/* Secondary: 0.75× Быстрый замедленный повтор */}
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    onClick={() => replayCurrentCue(0.75)}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/80 hover:text-white transition-colors border border-white/[0.08] flex items-center justify-center shadow-lg cursor-pointer group font-mono"
                    title="Замедленный повтор фразы (0.75x)"
                  >
                    <span className="text-xs sm:text-sm font-semibold tracking-tight">0.75×</span>
                  </button>
                  <span className="text-xs text-white/60 font-mono">0.75x медл.</span>
                </div>

                {/* Tertiary: 💡 Подсказка */}
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    onClick={handleShowNextHint}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-amber-300 hover:text-amber-200 transition-colors border border-amber-400/20 hover:border-amber-400/40 flex items-center justify-center shadow-lg cursor-pointer group"
                    title="Подсказать следующее слово (H)"
                  >
                    <Lightbulb className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
                  </button>
                  <span className="text-xs text-amber-300/80 font-medium">Подсказка</span>
                </div>
              </div>
            </div>
          ) : (
            /* NORMAL DIFFICULTY MODE: Minimalist Translucent Area with Ghost Navigation */
            <div 
              onClick={(e) => e.stopPropagation()}
              className="absolute inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-20 sm:bottom-24 flex flex-col items-center justify-center z-35 pointer-events-auto animate-in fade-in duration-200 w-full max-w-3xl sm:max-w-4xl px-2 sm:px-4"
            >
              {/* Optional live subtitle cue in practice mode if enabled */}
              {showRuSubtitles && currentRussianCueText && (
                <div className="mb-4 px-4 py-1.5 rounded-full bg-black/30 backdrop-blur-md border border-white/[0.06] text-white/70 text-xs sm:text-sm font-normal text-center shadow-lg max-w-xl animate-in fade-in duration-150">
                  {currentRussianCueText}
                </div>
              )}

              {/* Voice mode status banner */}
              {renderVoiceStatusBanner()}

              {/* Sound Annotations in Normal mode */}
              {parsedWords.some(pw => pw.isSoundAnnotation) && (
                <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2.5">
                  {parsedWords.filter(pw => pw.isSoundAnnotation).map(pw => (
                    <span 
                      key={pw.index}
                      className="px-2.5 py-0.5 rounded-full bg-white/[0.05] border border-white/10 text-white/50 font-mono text-xs backdrop-blur-md"
                    >
                      [{pw.displayClean}]
                    </span>
                  ))}
                </div>
              )}

              {/* Input Row with Left & Right Circular Ghost Navigation */}
              <div className="relative flex items-center justify-between w-full gap-3">
                {/* 0.4s Green Completion Pill ("Всё ок") in Normal mode */}
                {isCompletionHold && (
                  <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
                    <div className="px-3.5 py-1 rounded-full bg-emerald-950/90 border border-emerald-400/50 text-emerald-300 text-xs sm:text-sm font-semibold shadow-[0_4px_20px_rgba(16,185,129,0.3)] flex items-center gap-1.5 whitespace-nowrap">
                      <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.75]" />
                      <span>Всё ок</span>
                    </div>
                  </div>
                )}

                {/* Left Ghost Navigation (Назад) */}
                <div className="flex flex-col items-center gap-1.5 shrink-0 select-none">
                  <button
                    onClick={handleGoToPreviousCue}
                    disabled={activeSegmentIndex <= 0}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/70 hover:text-white disabled:opacity-0 disabled:pointer-events-none transition-colors flex items-center justify-center border border-white/[0.08] cursor-pointer shadow-lg group"
                    title="Предыдущая фраза (A / ←)"
                  >
                    <ChevronLeft className="w-5 h-5 group-hover:-translate-x-0.5 transition-transform" />
                  </button>
                  <div className="flex flex-col items-center text-center">
                    <span className="text-[11px] text-white/60 font-medium leading-tight">Назад</span>
                    <span className="text-[9px] text-white/35 font-mono">A</span>
                  </div>
                </div>

                <div className={`relative flex-1 flex items-center gap-2 rounded-2xl border p-1.5 sm:p-2 shadow-xl transition-colors ${
                  isCompletionHold
                    ? 'bg-emerald-950/55 border-emerald-400/60'
                    : 'bg-black/55 border-white/[0.1] focus-within:border-rose-500/70 focus-within:ring-2 focus-within:ring-rose-500/20'
                }`}>
                  <input
                    id="normal-dictation-input"
                    ref={inputRef}
                    type="text"
                    readOnly={isCompletionHold}
                    value={userInput ?? ''}
                    onChange={(e) => setUserInput(e.target.value)}
                    placeholder="Напишите услышанное..."
                    className={`w-full bg-transparent placeholder:text-white/30 text-sm sm:text-base px-3 py-1.5 focus:outline-none font-mono transition-colors ${
                      isCompletionHold ? 'text-emerald-300 font-semibold' : 'text-white'
                    }`}
                  />
                  <div className="text-white/30 text-xs font-mono hidden sm:flex items-center gap-1 pointer-events-none pr-1">
                    <span>Enter</span>
                    <CornerDownLeft className="w-3 h-3" />
                  </div>
                  <button
                    onClick={() => handleCheckTranscription()}
                    disabled={!userInput.trim() || isCompletionHold}
                    className="px-4 py-2 bg-white/10 hover:bg-white/20 active:scale-95 disabled:opacity-20 disabled:pointer-events-none text-white font-medium text-xs rounded-xl shadow-md transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Готово</span>
                  </button>
                </div>

                {/* Right Ghost Navigation (Далее) */}
                <div className="flex flex-col items-center gap-1.5 shrink-0 select-none">
                  <button
                    onClick={handleSkipOrContinue}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/70 hover:text-white transition-colors flex items-center justify-center border border-white/[0.08] cursor-pointer shadow-lg group"
                    title="Следующая фраза (D / →)"
                  >
                    <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                  <div className="flex flex-col items-center text-center">
                    <span className="text-[11px] text-white/60 font-medium leading-tight">Далее</span>
                    <span className="text-[9px] text-white/35 font-mono">D</span>
                  </div>
                </div>
              </div>

              {/* Action Controls Row underneath input in Normal Mode */}
              <div className="flex items-center justify-center gap-5 sm:gap-7 mt-5 sm:mt-6 select-none">
                <div className="flex flex-col items-center gap-1.5">
                  {renderVoiceButton()}
                  <span className="text-xs text-white/90 font-medium">
                    {voiceState === 'listening' ? 'Слушаю...' : 'Озвучить'}
                  </span>
                </div>

                {/* Secondary: ↻ Повтор 1.0x (Оригинал) */}
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    onClick={() => replayCurrentCue(1.0)}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/[0.06] hover:bg-white/[0.14] active:scale-95 text-white/80 hover:text-white transition-all backdrop-blur-md border border-white/[0.08] flex items-center justify-center shadow-lg cursor-pointer group"
                    title="Слушать отрывок сначала со скоростью 1.0x (оригинал) [R / Tab]"
                  >
                    <RotateCcw className="w-5 h-5 group-hover:-rotate-45 transition-transform" />
                  </button>
                  <span className="text-xs text-white/60 font-medium">Повтор</span>
                </div>

                {/* Secondary: 0.75× Быстрый замедленный повтор */}
                <div className="flex flex-col items-center gap-1.5">
                  <button
                    onClick={() => replayCurrentCue(0.75)}
                    className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/[0.06] hover:bg-white/[0.14] active:scale-95 text-white/80 hover:text-white transition-all backdrop-blur-md border border-white/[0.08] flex items-center justify-center shadow-lg cursor-pointer group font-mono"
                    title="Замедленный повтор фразы (0.75x)"
                  >
                    <span className="text-xs sm:text-sm font-semibold tracking-tight">0.75×</span>
                  </button>
                  <span className="text-xs text-white/60 font-mono">0.75x медл.</span>
                </div>

                {isCurrentSegmentCompleted && (
                  <div className="flex flex-col items-center gap-1.5">
                    <button
                      onClick={handleRedoSegment}
                      className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/[0.06] hover:bg-white/[0.14] active:scale-95 text-emerald-400 hover:text-emerald-300 transition-all backdrop-blur-md border border-emerald-400/20 flex items-center justify-center shadow-lg cursor-pointer group"
                      title="Сбросить прогресс и ввести фразу заново"
                    >
                      <RotateCcw className="w-5 h-5 group-hover:-rotate-45 transition-transform" />
                    </button>
                    <span className="text-xs text-emerald-400 font-medium">Заново</span>
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>

      {/* Outside Click Catcher for Settings Menu */}
      {isSettingsOpen && (
        <div 
          onClick={() => {
            setIsSettingsOpen(false);
          }}
          className="absolute inset-0 z-38 bg-transparent"
        />
      )}

      {/* 3. LIQUID GLASS SETTINGS MENU POPUP (Darkened, semi-transparent Telegram aesthetic) */}
      {isSettingsOpen && (
        <div 
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-16 sm:bottom-20 right-3 sm:right-6 z-40 w-[calc(100%-1.5rem)] sm:w-[350px] bg-stone-950/70 sm:bg-black/65 backdrop-blur-2xl border border-white/15 rounded-3xl shadow-2xl p-4 sm:p-5 text-stone-100 select-none animate-in fade-in zoom-in-95 duration-200"
        >
          {/* Frosted specular top rim highlight */}
          <div className="absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none" />

          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-xl bg-white/10 text-white/90 border border-white/10">
                <SettingsIcon className="w-4 h-4" />
              </div>
              <span className="font-semibold text-sm text-white tracking-wide">Настройки</span>
            </div>
            <button
              onClick={() => setIsSettingsOpen(false)}
              className="p-1.5 rounded-full hover:bg-white/10 text-white/60 hover:text-white transition-colors cursor-pointer"
              title="Закрыть"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Settings Body */}
          <div className="space-y-4 pt-3.5 text-xs">
            {/* SUBTITLE TIMING SYNC */}
            <div className="flex items-center justify-between">
              <div>
                <span className="font-medium text-white/90">Синхронизация субтитров</span>
                <p className="text-[11px] text-white/40 mt-0.5">
                  {subtitleOffset === 0 ? '0.0 сек (точно)' : `${subtitleOffset > 0 ? '+' : ''}${subtitleOffset.toFixed(1)} сек (${subtitleOffset > 0 ? 'позже' : 'раньше'})`}
                </p>
              </div>
              <div className="flex items-center gap-1 bg-white/10 border border-white/15 rounded-xl p-0.5">
                <button
                  onClick={() => handleUpdateSubtitleOffset(-0.1)}
                  className="px-2 py-1 rounded-lg hover:bg-white/20 text-white font-mono text-xs transition-colors cursor-pointer"
                  title="Субтитры раньше (-0.1 сек)"
                >
                  -0.1s
                </button>
                {subtitleOffset !== 0 && (
                  <button
                    onClick={handleResetSubtitleOffset}
                    className="px-1.5 py-1 rounded-lg hover:bg-white/20 text-white/60 hover:text-white font-mono text-[10px] transition-colors cursor-pointer"
                    title="Сбросить синхронизацию"
                  >
                    0
                  </button>
                )}
                <button
                  onClick={() => handleUpdateSubtitleOffset(0.1)}
                  className="px-2 py-1 rounded-lg hover:bg-white/20 text-white font-mono text-xs transition-colors cursor-pointer"
                  title="Субтитры позже (+0.1 сек)"
                >
                  +0.1s
                </button>
              </div>
            </div>

            <div className="h-[1px] bg-white/10" />

            {/* AUTOPLAY NEXT EPISODE (A key) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1">
                <div className="font-medium text-white/90">Автовоспроизведение серий (A)</div>
                <p className="text-[11px] text-white/40 mt-0.5 leading-tight">
                  Автоматически переходить к следующей серии в конце
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAutoPlayNext(!autoPlayNext)}
                className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                  autoPlayNext ? 'bg-sky-500' : 'bg-white/15'
                }`}
                title={autoPlayNext ? 'Включено' : 'Выключено'}
              >
                <div
                  className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                    autoPlayNext ? 'translate-x-5.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="h-[1px] bg-white/10" />

            {/* REPLAY AFTER CORRECT TOGGLE (Telegram iOS-style smooth toggle switch) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1">
                <div className="font-medium text-white/90">Проигрывать после правильного ответа</div>
                <p className="text-[11px] text-white/40 mt-0.5 leading-tight">
                  Повтор фразы с субтитрами для закрепления на слух
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextVal = !replayAfterCorrect;
                  setReplayAfterCorrect(nextVal);
                  if (onUpdateSettings) {
                    onUpdateSettings({ ...settings, replayAfterCorrect: nextVal });
                  }
                }}
                className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                  replayAfterCorrect ? 'bg-sky-500' : 'bg-white/15'
                }`}
                title={replayAfterCorrect ? 'Включено' : 'Выключено'}
              >
                <div
                  className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                    replayAfterCorrect ? 'translate-x-5.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="h-[1px] bg-white/10" />

            {/* SKIP COMPLETED ON REWIND TOGGLE (Telegram iOS-style smooth toggle switch) */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1">
                <div className="font-medium text-white/90">Просмотр пройденных фраз</div>
                <p className="text-[11px] text-white/40 mt-0.5 leading-tight">
                  При перемотке назад не повторять диктант для уже выполненных предложений
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextVal = !skipCompletedOnRewind;
                  setSkipCompletedOnRewind(nextVal);
                  if (onUpdateSettings) {
                    onUpdateSettings({ ...settings, skipCompletedOnRewind: nextVal });
                  }
                  setSyncFeedbackBadge(nextVal ? 'Просмотр пройденных: ВКЛ' : 'Просмотр пройденных: ВЫКЛ');
                  setTimeout(() => setSyncFeedbackBadge(null), 1500);
                }}
                className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                  skipCompletedOnRewind ? 'bg-sky-500' : 'bg-white/15'
                }`}
                title={skipCompletedOnRewind ? 'Включено (по умолчанию)' : 'Выключено'}
              >
                <div
                  className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                    skipCompletedOnRewind ? 'translate-x-5.5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="h-[1px] bg-white/10" />

            {/* PHRASE END TAIL PADDING */}
            <div>
              <div className="font-medium text-white/90 mb-1">Хвост в конце фразы</div>
              <p className="text-[11px] text-white/40 mb-2 leading-tight">
                Доигрывает концовку, не смещая начало субтитров
              </p>
              <div className="flex bg-black/40 p-1 rounded-2xl border border-white/10 w-full gap-0.5">
                {[0, 0.2, 0.4, 0.6].map((tail) => {
                  const isActive = phraseEndTailSeconds === tail;
                  return (
                    <button
                      key={tail}
                      type="button"
                      onClick={() => {
                        if (onUpdateSettings) {
                          onUpdateSettings({ ...settings, phraseEndTailSeconds: tail });
                        }
                        setSyncFeedbackBadge(tail === 0 ? 'Хвост фразы: 0с (выкл)' : `Хвост фразы: +${tail}с`);
                        setTimeout(() => setSyncFeedbackBadge(null), 1500);
                      }}
                      className={`flex-1 py-1.5 rounded-xl text-xs font-mono font-medium transition-all cursor-pointer ${
                        isActive
                          ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40 shadow-sm font-semibold'
                          : 'text-white/50 hover:text-white'
                      }`}
                    >
                      {tail === 0 ? '0с' : `+${tail}с`}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="h-[1px] bg-white/10" />

            {/* DIFFICULTY SEGMENTED CONTROL (Telegram / iOS style) */}
            <div>
              <div className="font-medium text-white/90 mb-1.5">Сложность диктанта</div>
              <p className="text-[11px] text-white/40 mb-2 leading-tight">
                {difficulty === 'easy'
                  ? 'Простой: квадраты слов с первой буквой и пунктуацией'
                  : difficulty === 'medium'
                  ? 'Средний: без первой буквы, вся пунктуация сохранена'
                  : 'Обычный: свободный ввод текста без подсказок'}
              </p>
              <div className="flex bg-black/40 p-1 rounded-2xl border border-white/10 w-full gap-0.5">
                <button
                  onClick={() => onUpdateDifficulty?.('easy')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    difficulty === 'easy'
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40 shadow-sm font-semibold'
                      : 'text-white/50 hover:text-white'
                  }`}
                >
                  Простой
                </button>
                <button
                  onClick={() => onUpdateDifficulty?.('medium')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    difficulty === 'medium'
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40 shadow-sm font-semibold'
                      : 'text-white/50 hover:text-white'
                  }`}
                >
                  Средний
                </button>
                <button
                  onClick={() => onUpdateDifficulty?.('normal')}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    difficulty === 'normal'
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40 shadow-sm font-semibold'
                      : 'text-white/50 hover:text-white'
                  }`}
                >
                  Обычный
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Controls & Clean Timeline Bar */}
      <div 
        onClick={(e) => e.stopPropagation()}
        className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 py-3 sm:px-6 sm:py-4 flex flex-col gap-2 transition-opacity duration-300 z-30 pointer-events-none ${
          showControls || !isPlaying || isSettingsOpen ? 'opacity-100' : 'opacity-0'
        }`}
      >
        {/* Subtle Brand Link directly above controls - hidden in practice mode to keep view clean and prevent overlap */}
        {!showPracticeOverlay && (
          <div className="flex items-center justify-end px-1 pb-0.5 pointer-events-auto">
            <a
              href="https://t.me/ilialenskikh"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium text-white/40 hover:text-sky-300 transition-all duration-200 select-none py-0.5 px-2 rounded-lg hover:bg-white/10 group/brand"
              title="Запись на уроки в Telegram: @ilialenskikh"
            >
              <span className="opacity-75 group-hover/brand:opacity-100 group-hover/brand:underline underline-offset-2 transition-opacity">
                Английский с Ильёй Ленских · @ilialenskikh
              </span>
            </a>
          </div>
        )}

        {/* Clean Timeline Scrubber */}
        <div 
          ref={scrubberRef}
          onMouseDown={handleScrubberMouseDown}
          onMouseMove={handleScrubberMouseMove}
          onMouseLeave={handleScrubberMouseLeave}
          className="group relative h-1.5 hover:h-2.5 bg-white/20 hover:bg-white/30 rounded-full cursor-pointer transition-all flex items-center pointer-events-auto"
          title="Перемотка фильма"
        >
          {/* Elapsed Progress Bar (Clean cyan/sky gradient) */}
          <div
            className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-sky-400 to-cyan-300 rounded-full pointer-events-none transition-[width] duration-75"
            style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
          />

          {/* Scrubber Thumb Handle */}
          <div
            className="absolute -top-1 w-3 h-3 bg-white rounded-full shadow-md scale-0 group-hover:scale-100 transition-transform pointer-events-none -ml-1.5"
            style={{ left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
          />

          {/* Hover Time Tooltip */}
          {hoverScrubTime !== null && (
            <div
              className="absolute -top-8 px-2 py-0.5 rounded bg-black/90 text-white text-[11px] font-mono pointer-events-none -translate-x-1/2 shadow-xl border border-white/20"
              style={{ left: `${hoverScrubPercent * 100}%` }}
            >
              {formatTime(hoverScrubTime)}
            </div>
          )}
        </div>

        {/* Clean Buttons Row */}
        <div className="flex items-center justify-between text-xs text-stone-200 pt-1 pointer-events-auto">
          {/* Left Controls */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {/* Play / Pause */}
            <button
              onClick={togglePlay}
              className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white transition-all flex items-center justify-center cursor-pointer"
              title={isPlaying ? 'Пауза (Space)' : 'Воспроизведение (Space)'}
            >
              {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>

            {/* Phrase Seek: Backward (←) */}
            <button
              onClick={handleSeekPrevCue}
              className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer"
              title="Предыдущая фраза / -5 сек (←)"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            {/* Phrase Seek: Forward (→) */}
            <button
              onClick={handleSeekNextCue}
              className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer"
              title="Следующая фраза / +5 сек (→)"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            {/* Volume Control */}
            <div className="flex items-center gap-1.5 px-1 py-1 text-white/70 hover:text-white ml-0.5">
              <button
                onClick={() => {
                  const newMuted = !isMuted;
                  setIsMuted(newMuted);
                  if (isYouTube && ytPlayerRef.current) {
                    if (newMuted) {
                      ytPlayerRef.current.mute?.();
                    } else {
                      ytPlayerRef.current.unMute?.();
                      if (volume === 0) {
                        setVolume(1);
                        ytPlayerRef.current.setVolume?.(100);
                      }
                    }
                  } else if (videoRef.current) {
                    videoRef.current.muted = newMuted;
                    if (!newMuted && videoRef.current.volume === 0) {
                      videoRef.current.volume = 1;
                      setVolume(1);
                    }
                  }
                }}
                className="text-white/70 hover:text-white transition-colors cursor-pointer"
                title={isMuted ? 'Включить звук (M)' : 'Выключить звук (M)'}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                )}
              </button>

              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : (volume ?? 1)}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setVolume(val);
                  setIsMuted(val === 0);
                  if (isYouTube && ytPlayerRef.current) {
                    ytPlayerRef.current.setVolume?.(Math.round(val * 100));
                    if (val === 0) ytPlayerRef.current.mute?.();
                    else ytPlayerRef.current.unMute?.();
                  } else if (videoRef.current) {
                    videoRef.current.volume = val;
                    videoRef.current.muted = val === 0;
                  }
                }}
                className="w-12 sm:w-16 h-1 accent-sky-400 bg-white/20 rounded-full cursor-pointer"
                title={`Громкость: ${Math.round((isMuted ? 0 : (volume ?? 1)) * 100)}%`}
              />
            </div>

            {/* Timestamp */}
            <div className="flex items-center gap-1.5 ml-1 sm:ml-2 font-mono text-xs text-white/60">
              <span className="text-white/80">{formatTime(currentTime)}</span>
              <span className="text-white/30 hidden sm:inline">/</span>
              <span className="text-white/50 hidden sm:inline">{formatTime(duration)}</span>
            </div>

            {/* Next Episode Button */}
            {onNextEpisode && (
              <button
                onClick={onNextEpisode}
                className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full text-white/70 hover:text-white text-xs hover:bg-white/10 transition-colors cursor-pointer ml-1"
                title="Следующая серия"
              >
                <span>Вперед</span>
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Center Mode Switcher: Watch (Просмотр) vs Dictation (Диктант) */}
          <div className="flex items-center bg-white/[0.08] backdrop-blur-md rounded-full p-0.5 border border-white/[0.08]">
            <button
              onClick={() => switchPlayerMode('watch')}
              className={`px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                playerMode === 'watch'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : 'text-white/60 hover:text-white'
              }`}
              title="Режим просмотра (видео идет непрерывно, субтитры включены) (D)"
            >
              <Film className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Просмотр</span>
            </button>
            <button
              onClick={() => switchPlayerMode('practice')}
              className={`px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                playerMode === 'practice'
                  ? 'bg-sky-500 text-white shadow-xs'
                  : 'text-white/60 hover:text-white'
              }`}
              title="Режим диктанта (интерактивная пауза для ввода текста) (D)"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Диктант</span>
            </button>
          </div>

          {/* Right Controls: Help [?], Settings gear, Subtitles [en+ru], Fullscreen */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {/* Help Button [?] */}
            <button
              onClick={() => setIsHelpOpen(true)}
              className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/50 hover:text-white transition-all cursor-pointer"
              title="Возможности и горячие клавиши плеера (H)"
            >
              <HelpCircle className="w-4 h-4 text-sky-300" />
            </button>

            {/* Subtitles Button & Dropdown with Independent Track Checkboxes */}
            <div className="relative">
              {/* Hidden file input for uploading English subtitles */}
              <input
                type="file"
                ref={enSubFileInputRef}
                accept=".srt,.vtt,.txt"
                className="hidden"
                onChange={handleUploadEnglishSubtitles}
              />

              {/* Hidden file input for uploading secondary Russian subtitles */}
              <input
                type="file"
                ref={ruSubFileInputRef}
                accept=".srt,.vtt,.txt"
                className="hidden"
                onChange={handleUploadRussianSubtitles}
              />

              {/* Hidden file input for opening video from computer */}
              <input
                type="file"
                ref={videoFileInputRef}
                accept="video/*,.mkv,.mp4,.webm,.mov,.avi"
                className="hidden"
                onChange={handleUploadVideoFile}
              />

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setIsSubtitleMenuOpen(prev => !prev);
                  if (isSettingsOpen) setIsSettingsOpen(false);
                }}
                className={`px-2.5 py-1 rounded-full text-xs font-mono transition-all cursor-pointer flex items-center gap-1.5 ${
                  (showEnSubtitles || showRuSubtitles)
                    ? 'bg-sky-500/25 border border-sky-400/40 text-sky-200'
                    : 'text-white/70 hover:text-white hover:bg-white/10'
                }`}
                title="Субтитры (S, 1, 2, C)"
              >
                <Subtitles className="w-3.5 h-3.5" />
                <span>
                  {showEnSubtitles && showRuSubtitles 
                    ? 'EN + RU' 
                    : showEnSubtitles 
                      ? 'EN' 
                      : showRuSubtitles 
                        ? 'RU' 
                        : 'ВЫКЛ'}
                </span>
              </button>

              {/* Subtitle Dropdown Menu with Checkboxes */}
              {isSubtitleMenuOpen && (
                <>
                  <div 
                    className="fixed inset-0 z-40 bg-transparent"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsSubtitleMenuOpen(false);
                    }}
                  />
                  <div 
                    onClick={(e) => e.stopPropagation()}
                    className="absolute bottom-full mb-2 right-0 z-50 w-64 bg-stone-950/95 sm:bg-black/90 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl p-2.5 flex flex-col gap-2 select-none animate-in fade-in zoom-in-95 duration-150"
                  >
                    <div className="text-[10px] font-semibold text-white/40 uppercase tracking-wider px-1 pb-1 border-b border-white/10 flex items-center justify-between">
                      <span>Субтитры</span>
                      <Languages className="w-3 h-3 text-sky-400" />
                    </div>

                    <div className="space-y-1.5">
                      {/* Checkbox 1: English (EN) */}
                      <label 
                        className={`flex items-center justify-between p-2 rounded-xl border transition-colors cursor-pointer ${
                          segments.length === 0
                            ? 'opacity-60 border-dashed border-white/15 hover:bg-white/5'
                            : showEnSubtitles
                              ? 'bg-sky-500/20 border-sky-400/35 text-white'
                              : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            disabled={segments.length === 0}
                            checked={Boolean(showEnSubtitles)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setShowEnSubtitles(checked);
                              selectedSubtracksRef.current.en = checked;
                              try {
                                localStorage.setItem('dictalearn_show_en_subs', checked ? 'true' : 'false');
                              } catch {}
                            }}
                            className="w-4 h-4 rounded accent-sky-500 cursor-pointer"
                          />
                          <span className="text-xs font-medium">Английские</span>
                        </div>
                        <span className="text-[10px] text-white/30 font-mono">[1]</span>
                      </label>

                      {/* Checkbox 2: Russian (RU) */}
                      <label 
                        className={`flex items-center justify-between p-2 rounded-xl border transition-colors ${
                          localRussianSegments.length === 0
                            ? 'opacity-60 border-dashed border-white/15 hover:bg-white/5'
                            : showRuSubtitles
                              ? 'bg-sky-500/20 border-sky-400/35 text-white cursor-pointer'
                              : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            disabled={localRussianSegments.length === 0}
                            checked={Boolean(showRuSubtitles)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setShowRuSubtitles(checked);
                              selectedSubtracksRef.current.ru = checked;
                              try {
                                localStorage.setItem('dictalearn_show_ru_subs', checked ? 'true' : 'false');
                              } catch {}
                            }}
                            className="w-4 h-4 rounded accent-sky-500 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <span className="text-xs font-medium">Русские</span>
                        </div>
                        <span className="text-[10px] text-white/30 font-mono">[2]</span>
                      </label>



                      {/* Tool 4: YouTube Native CC (if YouTube) */}
                      {isYouTube && (
                        <div 
                          onClick={() => toggleYouTubeNativeCaptions()}
                          className={`flex items-center justify-between p-2 rounded-xl border transition-colors cursor-pointer ${
                            ytNativeCaptionsEnabled
                              ? 'bg-sky-500/20 border-sky-400/35 text-sky-200'
                              : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold ${
                              ytNativeCaptionsEnabled ? 'bg-sky-400 text-black' : 'bg-white/20 text-white/60'
                            }`}>
                              {ytNativeCaptionsEnabled ? '✓' : ''}
                            </div>
                            <div>
                              <span className="text-xs font-medium block">Субтитры YouTube (CC)</span>
                              <span className="text-[9px] text-white/40 block">Встроенные автосубтитры</span>
                            </div>
                          </div>
                          <span className="text-[10px] text-white/30 font-mono">[C]</span>
                        </div>
                      )}
                      {/* Quick Subtitle / Whisper AI Manager Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setIsSubtitleMenuOpen(false);
                          setIsQuickSubModalOpen(true);
                        }}
                        className="w-full flex items-center justify-between p-2 rounded-xl border border-sky-400/30 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 transition-colors cursor-pointer text-left"
                        title="Распознать речь через Whisper AI или отредактировать субтитры"
                      >
                        <div className="flex items-center gap-2">
                          <Languages className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <span className="text-xs font-medium">Whisper / Субтитры</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-sky-400/70" />
                      </button>
                    </div>

                    {/* Subtitle Size Adjuster directly in Subtitles menu */}
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                      <div className="flex flex-col">
                        <span className="text-xs font-medium text-white/90">Размер текста</span>
                        <span className="text-[10px] text-white/45">{SUBTITLE_SIZE_NAMES[subtitleSize]}</span>
                      </div>
                      <div className="flex items-center bg-white/10 border border-white/15 rounded-xl p-0.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            decreaseSubtitleSize();
                          }}
                          className="px-2.5 py-1 rounded-lg hover:bg-white/20 active:scale-95 text-white font-semibold text-xs transition-all cursor-pointer"
                          title="Уменьшить шрифт субтитров"
                        >
                          A-
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            increaseSubtitleSize();
                          }}
                          className="px-2.5 py-1 rounded-lg hover:bg-white/20 active:scale-95 text-white font-semibold text-xs transition-all cursor-pointer"
                          title="Увеличить шрифт субтитров"
                        >
                          A+
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Settings Button (Gear Icon - Toggles Liquid Glass Settings Popup) */}
            <button
              onClick={() => {
                setIsSettingsOpen(!isSettingsOpen);
                if (isSubtitleMenuOpen) setIsSubtitleMenuOpen(false);
              }}
              className={`p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer ${
                isSettingsOpen ? 'bg-white/15 text-white' : ''
              }`}
              title="Настройки плеера"
            >
              <SettingsIcon className={`w-4 h-4 transition-transform duration-300 ${isSettingsOpen ? 'rotate-90 text-white' : ''}`} />
            </button>

            {/* Fullscreen Button */}
            <button
              onClick={toggleFullscreen}
              className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer"
              title={isFullscreen ? 'Выйти из полноэкранного режима (Enter/F)' : 'Во весь экран (Enter/F)'}
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Liquid Glass Help Modal (Borderless, triggered by [?] or H key) */}
      <PlayerControlsHelpModal 
        isOpen={isHelpOpen} 
        onClose={() => setIsHelpOpen(false)} 
      />

      {/* Quick Subtitle Modal (Paste SRT/VTT, split video by time chunks, or upload) */}
      <QuickSubtitleModal
        isOpen={isQuickSubModalOpen}
        onClose={() => setIsQuickSubModalOpen(false)}
        videoDuration={duration}
        initialFile={localVideoFile}
        onSaveSegments={(enSegs, ruSegs) => {
          onUpdateSegments?.(enSegs);
          if (ruSegs && ruSegs.length > 0 && onUpdateRussianSegments) {
            onUpdateRussianSegments(ruSegs);
            setShowRuSubtitles(true);
          }
          setPlayerMode('practice');
          setShowPracticeOverlay(true);
          setSyncFeedbackBadge(`Субтитры добавлены (${enSegs.length} фраз)!`);
          setTimeout(() => setSyncFeedbackBadge(null), 2500);
        }}
      />

      {/* Left-edge hover popup for pasting timecodes & titles to click through the video */}
      <LeftTimecodesPopup
        videoKey={ytVideoId || (videoUrl && !videoUrl.startsWith('blob:') ? videoUrl : episodeTitle) || videoUrl || 'default'}
        currentTime={currentTime}
        onSeekToTime={handleSeekToChapterTime}
        fullscreenContainer={containerRef.current}
        isFullscreen={isFullscreen}
      />
    </div>
  );
};
