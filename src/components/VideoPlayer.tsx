import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { Play, Pause, Upload, Languages, X, Youtube } from 'lucide-react';
import { QuickSubtitleModal } from './QuickSubtitleModal';
import { DictationSegment, SegmentEvaluation } from '../types/dictation';
import { evaluateTranscription } from '../utils/diffChecker';
import { PlayerControlsHelpModal } from './PlayerControlsHelpModal';
import { LeftTimecodesPopup } from './LeftTimecodesPopup';
import { isYouTubeUrl, extractYouTubeId } from '../utils/youtubeService';
import { BrowserSpeechSession, VoiceState } from '../utils/speechRecognition';
import {
  PlayerMode,
  SubtitleSize,
  SUBTITLE_SIZES,
  SUBTITLE_SIZE_NAMES,
  VideoPlayerProps,
  formatTime,
  parseSegmentWords,
} from './player/playerTypes';
import { SubtitleDisplayOverlay } from './player/SubtitleDisplayOverlay';
import { PracticeWordSlotsOverlay } from './player/PracticeWordSlotsOverlay';
import { NormalDictationOverlay } from './player/NormalDictationOverlay';
import { PlayerSettingsPopover } from './player/PlayerSettingsPopover';
import { SubtitleMenuPopover } from './player/SubtitleMenuPopover';
import { PlayerControlsBar } from './player/PlayerControlsBar';
import { useVoiceDictation } from './player/useVoiceDictation';
import { usePlayerHotkeys } from './player/usePlayerHotkeys';
import { useMediaFileDrop } from './player/useMediaFileDrop';
import { useYouTubeAndMediaInit } from './player/useYouTubeAndMediaInit';

export type { PlayerMode };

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
  const feedbackTimerRef = useRef<NodeJS.Timeout | null>(null);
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
  const [ytNativeControlsEnabled] = useState<boolean>(false);
  const [isQuickSubModalOpen, setIsQuickSubModalOpen] = useState<boolean>(false);

  const [playerMode, setPlayerMode] = useState<PlayerMode>(() =>
    segments && segments.length > 0 ? 'practice' : 'watch'
  );

  useEffect(() => {
    if (segments && segments.length > 0) {
      setPlayerMode((prev) => {
        if (prev === 'watch') {
          try {
            if (localStorage.getItem('dictalearn_player_mode') === 'watch') return 'watch';
          } catch {}
          return 'practice';
        }
        return prev;
      });
    }
  }, [segments]);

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
      if (autoAdvanceTimerRef.current) clearTimeout(autoAdvanceTimerRef.current);
      if (completionHoldTimerRef.current) clearTimeout(completionHoldTimerRef.current);
      if (replayPlayRetryTimerRef.current) clearTimeout(replayPlayRetryTimerRef.current);
      if (micSettleTimerRef.current) clearTimeout(micSettleTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const [localRussianSegments, setLocalRussianSegments] = useState<DictationSegment[]>(() =>
    russianSegments && russianSegments.length > 0 ? russianSegments : []
  );

  useEffect(() => {
    if (russianSegments && russianSegments.length > 0) {
      setLocalRussianSegments(russianSegments);
    }
  }, [russianSegments]);

  const [showEnSubtitles, setShowEnSubtitles] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dictalearn_show_en_subs') === 'true';
    } catch {
      return false;
    }
  });
  const [showRuSubtitles, setShowRuSubtitles] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dictalearn_show_ru_subs') === 'true';
    } catch {
      return false;
    }
  });
  const [isSubtitleMenuOpen, setIsSubtitleMenuOpen] = useState<boolean>(false);
  const [isDraggingSubOverPlayer, setIsDraggingSubOverPlayer] = useState<boolean>(false);

  const selectedSubtracksRef = useRef<{ en: boolean; ru: boolean }>({
    en: (() => {
      try {
        return localStorage.getItem('dictalearn_show_en_subs') === 'true';
      } catch {
        return false;
      }
    })(),
    ru: (() => {
      try {
        return localStorage.getItem('dictalearn_show_ru_subs') === 'true';
      } catch {
        return false;
      }
    })(),
  });

  const [isHelpOpen, setIsHelpOpen] = useState<boolean>(false);
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(true);
  const [autoPauseOnTabSwitch, setAutoPauseOnTabSwitch] = useState<boolean>(true);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(1.0);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showControls, setShowControls] = useState<boolean>(true);
  const [hoverScrubTime, setHoverScrubTime] = useState<number | null>(null);
  const [hoverScrubPercent, setHoverScrubPercent] = useState<number>(0);
  const [isDraggingScrubber, setIsDraggingScrubber] = useState<boolean>(false);
  const [playPauseIndicator, setPlayPauseIndicator] = useState<'play' | 'pause' | null>(null);

  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [subtitleSize, setSubtitleSize] = useState<SubtitleSize>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_subtitle_size') as SubtitleSize;
      if (saved && SUBTITLE_SIZES.includes(saved)) return saved;
    } catch {}
    return 'md';
  });

  const [autoPauseEnabled] = useState<boolean>(true);
  const [replayAfterCorrect, setReplayAfterCorrect] = useState<boolean>(() =>
    settings.replayAfterCorrect !== undefined ? settings.replayAfterCorrect : true
  );
  useEffect(() => {
    if (settings.replayAfterCorrect !== undefined) setReplayAfterCorrect(settings.replayAfterCorrect);
  }, [settings.replayAfterCorrect]);

  const [skipCompletedOnRewind, setSkipCompletedOnRewind] = useState<boolean>(() =>
    settings.skipCompletedOnRewind !== undefined ? settings.skipCompletedOnRewind : true
  );
  useEffect(() => {
    if (settings.skipCompletedOnRewind !== undefined) setSkipCompletedOnRewind(settings.skipCompletedOnRewind);
  }, [settings.skipCompletedOnRewind]);

  const [showPracticeOverlay, setShowPracticeOverlay] = useState<boolean>(false);
  const [userInput, setUserInput] = useState<string>('');
  const userInputRef = useRef<string>(userInput);
  userInputRef.current = userInput;
  const [, setHintsRevealed] = useState<number>(0);
  const [replaysCount, setReplaysCount] = useState<number>(0);
  const [currentDiff, setCurrentDiff] = useState<SegmentEvaluation | null>(null);
  const [showCheckmark, setShowCheckmark] = useState<boolean>(false);
  const [isReinforcementReplay, setIsReinforcementReplay] = useState<boolean>(false);
  const [isCompletionHold, setIsCompletionHold] = useState<boolean>(false);

  // Voice refs & core state kept at top so playback/reset callbacks can safely release mic
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [voiceErrorMessage, setVoiceErrorMessage] = useState<string | null>(null);
  const speechSessionRef = useRef<BrowserSpeechSession | null>(null);
  const voiceCompletionTriggeredRef = useRef<boolean>(false);
  const interimThrottleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
  }, []);

  const clearCompletionHold = useCallback(() => {
    if (completionHoldTimerRef.current) {
      clearTimeout(completionHoldTimerRef.current);
      completionHoldTimerRef.current = null;
    }
    isCompletionHoldRef.current = false;
    setIsCompletionHold(false);
  }, []);

  const [subtitleOffset, setSubtitleOffset] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_sub_offset');
      return saved ? parseFloat(saved) || 0 : 0;
    } catch {
      return 0;
    }
  });
  const [syncFeedbackBadge, setSyncFeedbackBadge] = useState<string | null>(null);

  const showFeedback = useCallback((msg: string, durationMs = 1500) => {
    setSyncFeedbackBadge(msg);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      setSyncFeedbackBadge(null);
    }, durationMs);
  }, []);

  const handleUpdateSubtitleOffset = useCallback(
    (delta: number) => {
      setSubtitleOffset((prev) => {
        const next = Math.round((prev + delta) * 10) / 10;
        try {
          localStorage.setItem('dictalearn_sub_offset', next.toString());
        } catch {}
        showFeedback(`Синхронизация: ${next >= 0 ? '+' : ''}${next.toFixed(1)}с`, 1500);
        return next;
      });
    },
    [showFeedback]
  );

  const handleResetSubtitleOffset = useCallback(() => {
    setSubtitleOffset(0);
    try {
      localStorage.setItem('dictalearn_sub_offset', '0');
    } catch {}
    showFeedback('Синхронизация: 0.0с (сброс)', 1500);
  }, [showFeedback]);

  const phraseEndTailSeconds = settings.phraseEndTailSeconds ?? 0;

  const getEffectiveCueEndTime = useCallback(
    (segIndex: number): number => {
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
    },
    [segments, subtitleOffset, phraseEndTailSeconds]
  );

  const activeSegment = segments[activeSegmentIndex];
  const isCurrentSegmentCompleted = Boolean(activeSegment && evaluations[activeSegment.id]?.isFullyCorrect);
  const difficulty = settings.difficultyMode || 'easy';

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
    showFeedback('Фраза сброшена: введите слова заново', 1500);
  }, [activeSegment, onSaveEvaluation, clearCompletionHold, showFeedback]);

  const parsedWords = useMemo(() => parseSegmentWords(activeSegment), [activeSegment]);
  const parsedWordsRef = useRef(parsedWords);
  parsedWordsRef.current = parsedWords;

  const focusWordInput = useCallback((index: number, selectAll = true) => {
    if (index < 0) return;
    const targetPw = parsedWordsRef.current[index];
    if (targetPw && (targetPw.isSoundAnnotation || targetPw.isPunctuation)) return;

    const tryFocus = () => {
      const el = wordInputRefs.current[index];
      if (el && document.body.contains(el)) {
        try {
          el.focus({ preventScroll: true });
          if (selectAll) el.select();
          else el.setSelectionRange(el.value.length, el.value.length);
          return true;
        } catch {
          return false;
        }
      }
      return false;
    };

    if (tryFocus()) return;
    requestAnimationFrame(() => {
      if (tryFocus()) return;
      setTimeout(() => {
        if (tryFocus()) return;
        setTimeout(tryFocus, 40);
      }, 16);
    });
  }, []);

  const focusWordOrTextInput = useCallback(() => {
    if (difficulty === 'easy' || difficulty === 'medium') {
      const firstEmpty = parsedWordsRef.current.findIndex((pw) => {
        if (pw.isSoundAnnotation || pw.isPunctuation) return false;
        const val = wordInputsRef.current[pw.index] ?? '';
        return !val.trim() && !revealedWordIndicesRef.current.has(pw.index);
      });
      const fallbackIdx = parsedWordsRef.current.findIndex((pw) => !pw.isSoundAnnotation && !pw.isPunctuation);
      const focusIdx =
        firstEmpty !== -1
          ? firstEmpty
          : activeWordIndexRef.current >= 0 &&
            !parsedWordsRef.current[activeWordIndexRef.current]?.isPunctuation &&
            !parsedWordsRef.current[activeWordIndexRef.current]?.isSoundAnnotation
          ? activeWordIndexRef.current
          : fallbackIdx !== -1
          ? fallbackIdx
          : 0;
      setActiveWordIndex(focusIdx);
      if (focusIdx !== -1) focusWordInput(focusIdx, true);
    } else {
      setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 20);
    }
  }, [difficulty, focusWordInput]);

  useEffect(() => {
    if (!showPracticeOverlay || activeWordIndex < 0) return;
    if (difficulty !== 'easy' && difficulty !== 'medium') return;
    const activeEl = document.activeElement;
    if (activeEl && activeEl.getAttribute('data-word-input') === 'true') {
      focusWordInput(activeWordIndex, true);
    }
  }, [activeWordIndex, showPracticeOverlay, difficulty, focusWordInput]);

  const isWordCorrect = useCallback(
    (index: number, inputs = wordInputs) => {
      const pw = parsedWords[index];
      if (!pw) return false;
      if (pw.isPunctuation || pw.isSoundAnnotation) return true;
      if (pw.clean.length === 0) return true;
      if (revealedWordIndices.has(index)) return true;
      if (activeSegment && evaluations[activeSegment.id]?.isFullyCorrect) return true;

      const typed = inputs[index];
      if (typed !== undefined) {
        const cleanTyped = typed.trim().toLowerCase().replace(/’/g, "'").replace(/[^\w\u0400-\u04FF']/g, '');
        const cleanExpected = pw.clean.replace(/’/g, "'");
        if (cleanTyped === cleanExpected) return true;
        if (difficulty === 'easy' && pw.firstLetter && pw.firstLetter.toLowerCase() + cleanTyped === cleanExpected) return true;
        return false;
      }
      return false;
    },
    [parsedWords, wordInputs, difficulty, activeSegment, evaluations, revealedWordIndices]
  );

  const getAssembledSentence = useCallback(
    (inputs = wordInputs) => {
      if (!activeSegment) return '';
      return parsedWords
        .filter((pw) => !pw.isPunctuation && !pw.isSoundAnnotation)
        .map((pw) => {
          const rawVal = (inputs[pw.index] || '').trim();
          if (!rawVal) {
            if (pw.clean.length <= 1 && difficulty === 'easy') return pw.firstLetter;
            return '';
          }
          const cleanVal = rawVal.replace(/[^\w\u0400-\u04FF']/g, '');
          if (difficulty === 'easy') {
            return cleanVal.toLowerCase().startsWith(pw.firstLetter.toLowerCase()) ? cleanVal : pw.firstLetter + cleanVal;
          }
          return cleanVal;
        })
        .join(' ');
    },
    [activeSegment, parsedWords, wordInputs, difficulty]
  );

  const hasPartialProgress = useMemo(() => {
    if (difficulty === 'easy' || difficulty === 'medium') {
      if (!parsedWords || parsedWords.length === 0) return false;
      return parsedWords.some((pw) => !pw.isSoundAnnotation && !pw.isPunctuation && Boolean((wordInputs[pw.index] || '').trim()));
    }
    return userInput.trim().length > 0;
  }, [difficulty, parsedWords, wordInputs, userInput]);

  const currentSpokenSubtitle = useMemo(() => {
    if (!showEnSubtitles || segments.length === 0) return null;
    return segments.find((s) => currentTime >= s.startTime + subtitleOffset - 0.05 && currentTime <= s.endTime + subtitleOffset + 0.1) || null;
  }, [currentTime, subtitleOffset, showEnSubtitles, segments]);

  const currentRussianCueText = useMemo(() => {
    if (!showRuSubtitles || localRussianSegments.length === 0) return null;
    const match = localRussianSegments.find(
      (s) => currentTime >= s.startTime + subtitleOffset - 0.05 && currentTime <= s.endTime + subtitleOffset + 0.1
    );
    if (match) return match.text;
    if (activeSegment) {
      const segMatch = localRussianSegments.find(
        (s) =>
          Math.abs(s.startTime - activeSegment.startTime) < 1.0 ||
          (s.startTime >= activeSegment.startTime - 0.5 && s.endTime <= activeSegment.endTime + 0.5)
      );
      if (segMatch) return segMatch.text;
    }
    return null;
  }, [showRuSubtitles, localRussianSegments, currentTime, subtitleOffset, activeSegment]);

  const {
    handleUploadEnglishSubtitles,
    handleUploadVideoFile,
    handleUploadRussianSubtitles,
    handleDropFilesOnPlayer,
  } = useMediaFileDrop({
    onUpdateSegments,
    onUpdateRussianSegments,
    onChangeVideoUrl,
    selectedSubtracksRef,
    setShowEnSubtitles,
    setShowRuSubtitles,
    setLocalRussianSegments,
    showFeedback,
  });

  const startPlaybackAt = useCallback(
    (options: { targetTime: number; speed: number; shouldSeek: boolean; shouldContinue?: () => boolean }) => {
      const { targetTime, speed, shouldSeek, shouldContinue } = options;
      if (replayPlayRetryTimerRef.current) {
        clearTimeout(replayPlayRetryTimerRef.current);
        replayPlayRetryTimerRef.current = null;
      }
      if (micSettleTimerRef.current) {
        clearTimeout(micSettleTimerRef.current);
        micSettleTimerRef.current = null;
      }
      if (speechSessionRef.current?.active) releaseVoiceMicrophone();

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
              if ((shouldContinue && !shouldContinue()) || !ytPlayerRef.current) return;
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
        if (Math.abs(video.playbackRate - speed) > 0.01) video.playbackRate = speed;
        if (shouldSeek) {
          video.currentTime = targetTime;
          currentTimeRef.current = targetTime;
          setCurrentTime(targetTime);
          const ensureHtml5Playing = () => {
            if (shouldContinue && !shouldContinue()) return;
            if (video.paused) {
              video.play().then(() => !video.paused && setIsPlaying(true)).catch(console.warn);
            }
          };
          video.addEventListener('seeked', ensureHtml5Playing, { once: true });
        }
        video.play().then(() => !video.paused && setIsPlaying(true)).catch(console.warn);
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
    },
    [isYouTube, releaseVoiceMicrophone]
  );

  const playCue = useCallback(
    (index: number, speed = playbackSpeed, forceSeek = false) => {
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
      const prevSegEndTime = index > 0 ? Math.max(0, segments[index - 1].endTime + subtitleOffset) : 0;
      const curTime = isYouTube
        ? ytPlayerRef.current?.getCurrentTime?.() ?? currentTimeRef.current
        : videoRef.current?.currentTime ?? currentTimeRef.current;

      const isNaturalFlow = !forceSeek && curTime <= targetEndTime && curTime >= prevSegEndTime - 0.5;
      startPlaybackAt({
        targetTime: targetStartTime,
        speed,
        shouldSeek: !isNaturalFlow,
        shouldContinue: () => !isTransitioningRef.current,
      });
    },
    [
      segments,
      onSelectSegment,
      playbackSpeed,
      subtitleOffset,
      activeSegmentIndex,
      playerMode,
      isYouTube,
      startPlaybackAt,
      getEffectiveCueEndTime,
      releaseVoiceMicrophone,
      focusWordOrTextInput,
      clearCompletionHold,
    ]
  );

  const switchPlayerMode = useCallback(
    (newMode: PlayerMode) => {
      if (newMode === playerMode) return;
      const video = videoRef.current;

      if (newMode === 'practice') {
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

        if (showEnSubtitles || showRuSubtitles) {
          selectedSubtracksRef.current = { en: showEnSubtitles, ru: showRuSubtitles };
        }
        setShowEnSubtitles(false);
        setShowRuSubtitles(false);

        const curTime = video ? video.currentTime : currentTimeRef.current;
        if (segments.length > 0) {
          let segIdx = segments.findIndex(
            (s) => curTime >= s.startTime + subtitleOffset - 0.1 && curTime <= s.endTime + subtitleOffset + 0.3
          );
          if (segIdx === -1) {
            segIdx = segments.findIndex((s) => s.startTime + subtitleOffset > curTime);
            if (segIdx === -1) segIdx = segments.length - 1;
            else if (segIdx > 0 && curTime - (segments[segIdx - 1].endTime + subtitleOffset) < 4.0) segIdx -= 1;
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

        clearCompletionHold();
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
        showFeedback('Режим диктанта: ввод фразы', 1500);
      } else {
        clearCompletionHold();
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

        const restoreEn = (selectedSubtracksRef.current.en ?? false) && segments.length > 0;
        const restoreRu = (selectedSubtracksRef.current.ru ?? false) && localRussianSegments.length > 0;
        setShowEnSubtitles(restoreEn);
        setShowRuSubtitles(restoreRu);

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
        showFeedback(`Режим просмотра: субтитры ${label}`, 1500);
      }
      setPlayerMode(newMode);
    },
    [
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
      isYouTube,
      clearCompletionHold,
      showFeedback,
    ]
  );

  const pauseAtCueEnd = useCallback(
    (targetEndTime: number) => {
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
          if (Math.abs(cur - targetEndTime) > 0.8) ytPlayerRef.current.seekTo(targetEndTime, true);
        }
        setIsPlaying(false);
        setShowPracticeOverlay(true);
        focusWordOrTextInput();
        return;
      }

      const video = videoRef.current;
      if (!video) return;
      video.pause();
      video.playbackRate = playbackSpeed;
      if (Math.abs(video.currentTime - targetEndTime) > 0.8) video.currentTime = targetEndTime;
      setIsPlaying(false);
      setShowPracticeOverlay(true);
      focusWordOrTextInput();
    },
    [playbackSpeed, focusWordOrTextInput, isYouTube, clearCompletionHold]
  );

  const replayCurrentCue = useCallback(
    (speed = 1.0) => {
      if (!activeSegment) return;
      releaseVoiceMicrophone();
      clearCompletionHold();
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

      setReplaysCount((prev) => prev + 1);
      setShowPracticeOverlay(true);
      setTimeout(() => focusWordOrTextInput(), 60);
      setShowCheckmark(false);
      setIsReinforcementReplay(false);
      isReinforcementReplayRef.current = false;
      hasAdvancedCurrentSegmentRef.current = false;
      isTransitioningRef.current = false;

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
    },
    [activeSegment, activeSegmentIndex, subtitleOffset, startPlaybackAt, getEffectiveCueEndTime, releaseVoiceMicrophone, focusWordOrTextInput, clearCompletionHold]
  );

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
      clearCompletionHold();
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
        if (video.paused && video.currentTime > targetSeg.endTime + subtitleOffset + 1) {
          video.currentTime = targetTime;
          setCurrentTime(targetTime);
        }
      }
    }
  }, [activeSegmentIndex, segments, subtitleOffset, playerMode, releaseVoiceMicrophone, clearCompletionHold, focusWordOrTextInput]);

  const handleSeekPrevCue = useCallback(() => {
    const curTime = isYouTube ? ytPlayerRef.current?.getCurrentTime?.() ?? currentTimeRef.current : videoRef.current?.currentTime ?? currentTimeRef.current;
    if (segments.length > 0) {
      const currentIdx = segments.findIndex(
        (s) => curTime >= s.startTime + subtitleOffset - 0.2 && curTime <= s.endTime + subtitleOffset + 0.3
      );
      if (currentIdx !== -1) {
        const cueStart = Math.max(0, segments[currentIdx].startTime + subtitleOffset);
        if (curTime - cueStart > 1.2) {
          playCue(currentIdx);
          showFeedback(`Фраза: ${currentIdx + 1} / ${segments.length}`, 1200);
          return;
        }
        if (currentIdx > 0) {
          playCue(currentIdx - 1);
          showFeedback(`Фраза: ${currentIdx} / ${segments.length}`, 1200);
          return;
        }
      } else {
        let lastPriorIdx = -1;
        for (let i = 0; i < segments.length; i++) {
          if (segments[i].startTime + subtitleOffset < curTime) lastPriorIdx = i;
          else break;
        }
        if (lastPriorIdx !== -1) {
          playCue(lastPriorIdx);
          showFeedback(`Фраза: ${lastPriorIdx + 1} / ${segments.length}`, 1200);
          return;
        }
      }
    }
    const target = Math.max(0, curTime - 5);
    if (isYouTube) ytPlayerRef.current?.seekTo(target, true);
    else if (videoRef.current) videoRef.current.currentTime = target;
    currentTimeRef.current = target;
    setCurrentTime(target);
    showFeedback('-5 сек', 1000);
  }, [segments, subtitleOffset, playCue, isYouTube, showFeedback]);

  const handleSeekNextCue = useCallback(() => {
    const curTime = isYouTube ? ytPlayerRef.current?.getCurrentTime?.() ?? currentTimeRef.current : videoRef.current?.currentTime ?? currentTimeRef.current;
    if (segments.length > 0) {
      const nextIdx = segments.findIndex((s) => s.startTime + subtitleOffset > curTime + 0.2);
      if (nextIdx !== -1) {
        playCue(nextIdx);
        showFeedback(`Фраза: ${nextIdx + 1} / ${segments.length}`, 1200);
        return;
      }
    }
    const target = Math.min(duration || 99999, curTime + 5);
    if (isYouTube) ytPlayerRef.current?.seekTo(target, true);
    else if (videoRef.current) videoRef.current.currentTime = target;
    currentTimeRef.current = target;
    setCurrentTime(target);
    showFeedback('+5 сек', 1000);
  }, [segments, subtitleOffset, playCue, duration, isYouTube, showFeedback]);

  const handleTranslateCurrentCue = useCallback(() => {
    if (!localRussianSegments || localRussianSegments.length === 0) {
      showFeedback('Русские субтитры не обнаружены', 1800);
      return;
    }
    setShowRuSubtitles((prev) => {
      const next = !prev;
      selectedSubtracksRef.current.ru = next;
      try {
        localStorage.setItem('dictalearn_show_ru_subs', next ? 'true' : 'false');
      } catch {}
      showFeedback(`Русские субтитры: ${next ? 'ВКЛ' : 'ВЫКЛ'}`, 1500);
      return next;
    });
  }, [localRussianSegments, showFeedback]);

  const handleCycleSubtitleMode = useCallback(() => {
    const hasRu = localRussianSegments.length > 0;
    const hasEn = segments.length > 0;
    if (!hasEn && !hasRu) {
      showFeedback('Субтитры отсутствуют', 1500);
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
        showFeedback('Субтитры: RU (Русские)', 1500);
      } else if (!showEnSubtitles && showRuSubtitles) {
        setShowEnSubtitles(true);
        setShowRuSubtitles(true);
        selectedSubtracksRef.current = { en: true, ru: true };
        try {
          localStorage.setItem('dictalearn_show_en_subs', 'true');
          localStorage.setItem('dictalearn_show_ru_subs', 'true');
        } catch {}
        showFeedback('Субтитры: EN + RU', 1500);
      } else if (showEnSubtitles && showRuSubtitles) {
        setShowEnSubtitles(false);
        setShowRuSubtitles(false);
        selectedSubtracksRef.current = { en: false, ru: false };
        try {
          localStorage.setItem('dictalearn_show_en_subs', 'false');
          localStorage.setItem('dictalearn_show_ru_subs', 'false');
        } catch {}
        showFeedback('Субтитры: ВЫКЛ', 1500);
      } else {
        setShowEnSubtitles(true);
        setShowRuSubtitles(false);
        selectedSubtracksRef.current = { en: true, ru: false };
        try {
          localStorage.setItem('dictalearn_show_en_subs', 'true');
          localStorage.setItem('dictalearn_show_ru_subs', 'false');
        } catch {}
        showFeedback('Субтитры: EN (Английские)', 1500);
      }
    } else if (hasEn) {
      setShowEnSubtitles((prev) => {
        const next = !prev;
        selectedSubtracksRef.current.en = next;
        try {
          localStorage.setItem('dictalearn_show_en_subs', next ? 'true' : 'false');
        } catch {}
        showFeedback(`Субтитры: ${next ? 'EN (ВКЛ)' : 'ВЫКЛ'}`, 1500);
        return next;
      });
    } else if (hasRu) {
      setShowRuSubtitles((prev) => {
        const next = !prev;
        selectedSubtracksRef.current.ru = next;
        try {
          localStorage.setItem('dictalearn_show_ru_subs', next ? 'true' : 'false');
        } catch {}
        showFeedback(`Субтитры: ${next ? 'RU (ВКЛ)' : 'ВЫКЛ'}`, 1500);
        return next;
      });
    }
  }, [localRussianSegments, segments, showEnSubtitles, showRuSubtitles, showFeedback]);

  const toggleYouTubeNativeCaptions = useCallback(
    (forceState?: boolean) => {
      if (!ytPlayerRef.current || !isYtReadyRef.current) return;
      try {
        const next = forceState !== undefined ? forceState : !ytNativeCaptionsEnabled;
        if (next) {
          ytPlayerRef.current.loadModule?.('captions');
          ytPlayerRef.current.setOption?.('captions', 'reload', true);
          setYtNativeCaptionsEnabled(true);
          showFeedback('Субтитры YouTube (CC): ВКЛ', 1500);
        } else {
          ytPlayerRef.current.unloadModule?.('captions');
          ytPlayerRef.current.setOption?.('captions', 'track', {});
          ytPlayerRef.current.setOption?.('cc', 'track', {});
          setYtNativeCaptionsEnabled(false);
          showFeedback('Субтитры YouTube (CC): ВЫКЛ', 1500);
        }
      } catch (err) {
        console.warn('Could not toggle YouTube captions:', err);
      }
    },
    [ytNativeCaptionsEnabled, showFeedback]
  );

  const handleAdjustSpeed = useCallback(
    (direction: 'up' | 'down') => {
      const SPEED_STEPS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
      const curIdx = SPEED_STEPS.indexOf(playbackSpeed);
      const safeIdx = curIdx !== -1 ? curIdx : 2;
      const nextIdx = direction === 'up' ? Math.min(SPEED_STEPS.length - 1, safeIdx + 1) : Math.max(0, safeIdx - 1);
      const nextSpeed = SPEED_STEPS[nextIdx];
      onChangeSpeed(nextSpeed);
      showFeedback(`Скорость: ${nextSpeed}x`, 1200);
    },
    [playbackSpeed, onChangeSpeed, showFeedback]
  );

  const jumpNextCue = useCallback(() => {
    if (activeSegmentIndex < segments.length - 1) playCue(activeSegmentIndex + 1);
    else if (onNextEpisode) onNextEpisode();
  }, [activeSegmentIndex, segments.length, playCue, onNextEpisode]);

  const decreaseSubtitleSize = useCallback(() => {
    setSubtitleSize((prev) => {
      const idx = SUBTITLE_SIZES.indexOf(prev);
      const next = idx > 0 ? SUBTITLE_SIZES[idx - 1] : prev;
      try {
        localStorage.setItem('dictalearn_subtitle_size', next);
      } catch {}
      showFeedback(`Шрифт субтитров: ${SUBTITLE_SIZE_NAMES[next]}`, 1200);
      return next;
    });
  }, [showFeedback]);

  const increaseSubtitleSize = useCallback(() => {
    setSubtitleSize((prev) => {
      const idx = SUBTITLE_SIZES.indexOf(prev);
      const next = idx < SUBTITLE_SIZES.length - 1 ? SUBTITLE_SIZES[idx + 1] : prev;
      try {
        localStorage.setItem('dictalearn_subtitle_size', next);
      } catch {}
      showFeedback(`Шрифт субтитров: ${SUBTITLE_SIZE_NAMES[next]}`, 1200);
      return next;
    });
  }, [showFeedback]);

  useYouTubeAndMediaInit({
    isYouTube,
    ytVideoId,
    videoUrl,
    ytNativeControlsEnabled,
    ytNativeCaptionsEnabled,
    playerMode,
    playbackSpeed,
    isMuted,
    volume,
    segments,
    activeSegmentIndex,
    subtitleOffset,
    autoPauseOnTabSwitch,
    isPlaying,
    ytContainerRef,
    ytPlayerRef,
    isYtReadyRef,
    videoRef,
    isInitialSeekDone,
    isReplayingCueRef,
    isSeekingToReplayStartRef,
    setYtEmbedError,
    setYtNativeCaptionsEnabled,
    setDuration,
    setCurrentTime,
    setIsPlaying,
    setIsFullscreen,
  });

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

  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) containerRef.current.requestFullscreen().catch(console.warn);
    else document.exitFullscreen().catch(console.warn);
  }, []);

  const resetControlsTimer = useCallback(() => {
    setShowControls(true);
    if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    if (isPlaying && !showPracticeOverlay && !isSettingsOpen) {
      hideControlsTimerRef.current = setTimeout(() => setShowControls(false), 3000);
    }
  }, [isPlaying, showPracticeOverlay, isSettingsOpen]);

  useEffect(() => {
    resetControlsTimer();
    return () => {
      if (hideControlsTimerRef.current) clearTimeout(hideControlsTimerRef.current);
    };
  }, [isPlaying, showPracticeOverlay, isSettingsOpen, resetControlsTimer]);

  const togglePlay = useCallback(() => {
    if (isYouTube) {
      if (ytPlayerRef.current && isYtReadyRef.current) {
        const state = ytPlayerRef.current.getPlayerState?.();
        if (state === 1) {
          ytPlayerRef.current.pauseVideo();
          setIsPlaying(false);
          if (playerMode === 'practice') {
            setShowPracticeOverlay(true);
            focusWordOrTextInput();
          }
          setPlayPauseIndicator('pause');
        } else {
          if (activeSegment && (ytPlayerRef.current.getCurrentTime?.() || 0) >= activeSegment.endTime + subtitleOffset) {
            ytPlayerRef.current.seekTo(Math.max(0, activeSegment.startTime + subtitleOffset), true);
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
      if (activeSegment && video.currentTime >= activeSegment.endTime + subtitleOffset) {
        video.currentTime = Math.max(0, activeSegment.startTime + subtitleOffset);
      }
      if (playerMode === 'practice') {
        setShowPracticeOverlay(true);
        focusWordOrTextInput();
      } else {
        setShowPracticeOverlay(false);
      }
      video
        .play()
        .then(() => {
          setIsPlaying(true);
          setPlayPauseIndicator('play');
          setTimeout(() => setPlayPauseIndicator(null), 500);
        })
        .catch(console.warn);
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

  // 60fps cue boundary monitor (React UI time state throttled to ~12.5fps)
  useEffect(() => {
    let animId: number;

    const checkCueBoundary = () => {
      let time = 0;
      let isPlayingNow = false;

      if (isYouTube) {
        if (ytPlayerRef.current && isYtReadyRef.current) {
          isPlayingNow = ytPlayerRef.current.getPlayerState?.() === 1;
          time = ytPlayerRef.current.getCurrentTime?.() || 0;
        }
      } else if (videoRef.current) {
        isPlayingNow = !videoRef.current.paused;
        time = videoRef.current.currentTime;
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

          if (isTransitioningRef.current) {
            animId = requestAnimationFrame(checkCueBoundary);
            return;
          }

          if (isReplayingCueRef.current || isReinforcementReplayRef.current) {
            if (isSeekingToReplayStartRef.current) {
              const arrivedAtStart = Math.abs(time - replayStartTimeRef.current) <= 0.4 || time <= cueStartTime + 0.2;
              if (arrivedAtStart || Date.now() - replayStartedAtRef.current >= 1500) {
                isSeekingToReplayStartRef.current = false;
              } else {
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              }
            }

            if (time >= replayEndTimeRef.current || time >= effectiveEndTime) {
              if (isReinforcementReplayRef.current) {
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
                  const needSeekToNext = time < nextStart - 1.2 || time >= nextEnd - 0.15;
                  onAdvanceNextSegment();
                  startPlaybackAt({ targetTime: nextStart, speed: playbackSpeed, shouldSeek: needSeekToNext });
                } else {
                  pauseAtCueEnd(effectiveEndTime);
                  setShowPracticeOverlay(true);
                  focusWordOrTextInput();
                }
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              } else {
                isReplayingCueRef.current = false;
                pauseAtCueEnd(effectiveEndTime);
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              }
            }

            animId = requestAnimationFrame(checkCueBoundary);
            return;
          }

          if (playerMode === 'practice' && segments.length > 0) {
            const prevCueEndTime = activeSegmentIndex > 0 ? Math.max(0, segments[activeSegmentIndex - 1].endTime + subtitleOffset) : 0;
            if (time < prevCueEndTime - 0.5 || time > effectiveEndTime + 0.6) {
              const matchingIndex = segments.findIndex(
                (s) => time >= s.startTime + subtitleOffset - 0.1 && time <= s.endTime + subtitleOffset + 0.2
              );
              if (matchingIndex !== -1 && matchingIndex !== activeSegmentIndex) {
                onSelectSegment(matchingIndex);
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              }
            }
          }

          if (time >= effectiveEndTime && time > cueStartTime + minPlayDuration) {
            if (isCurrentSegmentCompleted && skipCompletedOnRewind) {
              if (hasAdvancedCurrentSegmentRef.current) {
                animId = requestAnimationFrame(checkCueBoundary);
                return;
              }
              hasAdvancedCurrentSegmentRef.current = true;
              isTransitioningRef.current = true;

              if (activeSegmentIndex < segments.length - 1) {
                onAdvanceNextSegment();
                if (isYouTube && ytPlayerRef.current && isYtReadyRef.current) {
                  ytPlayerRef.current.setPlaybackRate?.(playbackSpeed);
                  ytPlayerRef.current.playVideo();
                  setIsPlaying(true);
                } else if (videoRef.current) {
                  videoRef.current.playbackRate = playbackSpeed;
                  if (videoRef.current.paused) videoRef.current.play().catch(console.warn);
                  setIsPlaying(true);
                }
              } else {
                setShowPracticeOverlay(true);
                focusWordOrTextInput();
              }
              animId = requestAnimationFrame(checkCueBoundary);
              return;
            }

            if (playerMode === 'practice' && autoPauseEnabled) {
              pauseAtCueEnd(effectiveEndTime);
              animId = requestAnimationFrame(checkCueBoundary);
              return;
            }
          }
        }

        if ((playerMode === 'watch' || !autoPauseEnabled) && !showPracticeOverlay && segments.length > 0) {
          const matchingIndex = segments.findIndex(
            (s) => time >= s.startTime + subtitleOffset && time <= s.endTime + subtitleOffset
          );
          if (matchingIndex !== -1 && matchingIndex !== activeSegmentIndex) onSelectSegment(matchingIndex);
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
    getEffectiveCueEndTime,
  ]);

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const curTime = e.currentTarget.currentTime;
    currentTimeRef.current = curTime;
    if (e.currentTarget.paused) setCurrentTime(curTime);
  };

  const calculateScrubTime = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = scrubberRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return 0;
    const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    return percent * duration;
  };

  const handleScrubberMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsDraggingScrubber(true);
    const targetTime = calculateScrubTime(e);
    if (segments.length > 0) {
      const exactIdx = segments.findIndex((s) => targetTime >= s.startTime + subtitleOffset && targetTime <= s.endTime + subtitleOffset);
      const chosenIdx = exactIdx !== -1 ? exactIdx : segments.findIndex((s) => s.startTime + subtitleOffset >= targetTime);
      playCue(chosenIdx !== -1 ? chosenIdx : 0, playbackSpeed, true);
    } else {
      if (isYouTube) ytPlayerRef.current?.seekTo(targetTime, true);
      else if (videoRef.current) videoRef.current.currentTime = targetTime;
      setCurrentTime(targetTime);
    }
  };

  const handleScrubberMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = scrubberRef.current?.getBoundingClientRect();
    if (!rect || duration <= 0) return;
    const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverScrubPercent(percent);
    setHoverScrubTime(percent * duration);
    if (isDraggingScrubber) {
      const targetTime = percent * duration;
      if (isYouTube) ytPlayerRef.current?.seekTo(targetTime, true);
      else if (videoRef.current) videoRef.current.currentTime = targetTime;
      setCurrentTime(targetTime);
    }
  };

  const handleScrubberMouseLeave = () => {
    setHoverScrubTime(null);
    setIsDraggingScrubber(false);
  };

  const handleSeekToChapterTime = useCallback(
    (rawSeconds: number, chapterTitle?: string) => {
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
        const nextSegIdx = segments.findIndex((s) => s.endTime + subtitleOffset > targetTime + 0.15);
        if (nextSegIdx !== -1) onSelectSegment(nextSegIdx);
        else if (playerMode === 'practice') switchPlayerMode('watch');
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
      showFeedback(chapterTitle ? `${formatTime(targetTime)} · ${chapterTitle}` : formatTime(targetTime), 1600);
    },
    [duration, segments, subtitleOffset, onSelectSegment, playerMode, switchPlayerMode, isYouTube, playbackSpeed, clearCompletionHold, showFeedback]
  );

  const handleCheckTranscription = useCallback(
    (overrideText?: string, forceReplay = false) => {
      if (!activeSegment) return;
      if (isCompletionHoldRef.current || isReinforcementReplayRef.current) return;

      const textToCheck = overrideText ?? (difficulty === 'easy' || difficulty === 'medium' ? getAssembledSentence() : userInput);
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
          replayStartTimeRef.current = startTarget;
          replayEndTimeRef.current = getEffectiveCueEndTime(segIndex);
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
          if (segIndex < segments.length - 1) playCue(segIndex + 1, playbackSpeed, true);
          else {
            setShowPracticeOverlay(true);
            focusWordOrTextInput();
          }
        }
      };

      if (evalResult.isFullyCorrect) {
        voiceCompletionTriggeredRef.current = true;
        releaseVoiceMicrophone();
        if (difficulty === 'easy' || difficulty === 'medium') {
          const solvedInputs: Record<number, string> = {};
          parsedWordsRef.current.forEach((pw) => {
            if (!pw.isPunctuation && !pw.isSoundAnnotation) solvedInputs[pw.index] = pw.displayClean;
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

        if (completionHoldTimerRef.current) clearTimeout(completionHoldTimerRef.current);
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

      if (difficulty === 'normal') {
        voiceCompletionTriggeredRef.current = true;
        releaseVoiceMicrophone();
        launchReplayOrAdvance(activeSegment, activeSegmentIndex);
      }
    },
    [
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
      segments.length,
      subtitleOffset,
      onAdvanceNextSegment,
      playCue,
      playbackSpeed,
      focusWordOrTextInput,
      startPlaybackAt,
      getEffectiveCueEndTime,
      releaseVoiceMicrophone,
    ]
  );

  const checkAndTriggerCompletion = useCallback(
    (inputsToCheck?: Record<number, string>) => {
      if (!activeSegment || parsedWords.length === 0) return false;
      if (isReinforcementReplayRef.current || isCompletionHoldRef.current || voiceCompletionTriggeredRef.current) return true;
      if (evaluations[activeSegment.id]?.isFullyCorrect) return true;

      const currentInputs = inputsToCheck ?? wordInputsRef.current;
      const editableWords = parsedWords.filter((pw) => !pw.isPunctuation && !pw.isSoundAnnotation);
      if (editableWords.length === 0) return false;

      if (editableWords.every((pw) => isWordCorrect(pw.index, currentInputs))) {
        voiceCompletionTriggeredRef.current = true;
        handleCheckTranscription(getAssembledSentence(currentInputs) || activeSegment.text, true);
        return true;
      }
      return false;
    },
    [activeSegment, parsedWords, evaluations, isWordCorrect, getAssembledSentence, handleCheckTranscription]
  );

  const { handleStartVoiceInput, handleStopVoiceInput } = useVoiceDictation({
    activeSegment,
    isYouTube,
    difficulty,
    settings,
    replaysCount,
    setVoiceState,
    setVoiceErrorMessage,
    speechSessionRef,
    voiceCompletionTriggeredRef,
    interimThrottleTimerRef,
    parsedWordsRef,
    wordInputsRef,
    userInputRef,
    activeWordIndexRef,
    isReinforcementReplayRef,
    isCompletionHoldRef,
    isReplayingCueRef,
    micSettleTimerRef,
    replayPlayRetryTimerRef,
    lastMicClosedAtRef,
    ytPlayerRef,
    videoRef,
    isWordCorrect,
    checkAndTriggerCompletion,
    handleCheckTranscription,
    clearCompletionHold,
    releaseVoiceMicrophone,
    setWordInputs,
    setUserInput,
    setActiveWordIndex,
    setRevealedWordIndices,
    setIsPlaying,
    setShowPracticeOverlay,
    setIsReinforcementReplay,
    setShowCheckmark,
    showFeedback,
  });

  const getNextEditableIndex = useCallback(
    (fromIndex: number, direction: 1 | -1 = 1): number => {
      let curr = fromIndex + direction;
      while (curr >= 0 && curr < parsedWords.length) {
        if (!parsedWords[curr].isSoundAnnotation && !parsedWords[curr].isPunctuation) return curr;
        curr += direction;
      }
      return -1;
    },
    [parsedWords]
  );

  const handleWordChange = useCallback(
    (index: number, val: string) => {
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
      if (checkAndTriggerCompletion(newInputs)) return;

      const pw = parsedWords[index];
      if (pw && pw.clean.length > 0) {
        const cleanTyped = val.toLowerCase().replace(/[^\w\u0400-\u04FF']/g, '');
        const isMatch =
          cleanTyped === pw.clean ||
          (difficulty === 'easy' && pw.firstLetter && pw.firstLetter.toLowerCase() + cleanTyped === pw.clean);
        if (isMatch) {
          const nextUnfilled = parsedWords.findIndex(
            (p, i) => i > index && !p.isPunctuation && !p.isSoundAnnotation && !isWordCorrect(i, newInputs)
          );
          const nextIdx = nextUnfilled !== -1 ? nextUnfilled : getNextEditableIndex(index, 1);
          if (nextIdx !== -1) {
            setActiveWordIndex(nextIdx);
            focusWordInput(nextIdx, true);
          } else {
            setTimeout(() => {
              if (!checkAndTriggerCompletion(newInputs)) handleCheckTranscription(getAssembledSentence(newInputs));
            }, 100);
          }
        }
      }
    },
    [wordInputs, parsedWords, difficulty, checkAndTriggerCompletion, getNextEditableIndex, focusWordInput, handleCheckTranscription, getAssembledSentence, isWordCorrect]
  );

  const handleWordKeyDown = useCallback(
    (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
      const input = e.currentTarget;
      const isAtStart = input.selectionStart === 0 && input.selectionEnd === 0;
      const isAtEnd = input.selectionStart === input.value.length && input.selectionEnd === input.value.length;

      if (e.key === 'Escape') {
        e.preventDefault();
        input.blur();
        showFeedback('Горячие клавиши: [A/D] Фраза • [V] Голос • [R] Повтор • [H] Подсказка', 2000);
        return;
      }
      if ((e.shiftKey || e.altKey) && (e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф')) {
        e.preventDefault();
        handleGoToPreviousCue();
        return;
      }
      if ((e.shiftKey || e.altKey) && (e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В')) {
        e.preventDefault();
        handleSkipOrContinue();
        return;
      }
      if (
        ((e.ctrlKey || e.metaKey) && e.code === 'Space') ||
        ((e.shiftKey || e.altKey) && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М'))
      ) {
        e.preventDefault();
        if (voiceState === 'listening') handleStopVoiceInput();
        else handleStartVoiceInput(e.shiftKey ? 'full' : 'auto');
        return;
      }
      if ((e.shiftKey || e.altKey) && (e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К')) {
        e.preventDefault();
        replayCurrentCue(1.0);
        return;
      }
      if ((e.shiftKey || e.altKey) && (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р')) {
        e.preventDefault();
        handleShowNextHint();
        return;
      }
      if (e.altKey && (e.key === 't' || e.key === 'T' || e.key === 'е' || e.key === 'Е')) {
        e.preventDefault();
        handleTranslateCurrentCue();
        return;
      }

      if (e.key === 'Tab') {
        e.preventDefault();
        const dir = e.shiftKey ? -1 : 1;
        const nextIdx = getNextEditableIndex(index, dir);
        const targetIdx = nextIdx !== -1 ? nextIdx : index;
        setActiveWordIndex(targetIdx);
        focusWordInput(targetIdx, true);
      } else if (e.key === 'ArrowRight' && isAtEnd) {
        e.preventDefault();
        const nextIdx = getNextEditableIndex(index, 1);
        if (nextIdx !== -1) {
          setActiveWordIndex(nextIdx);
          focusWordInput(nextIdx, false);
        }
      } else if (e.key === 'ArrowLeft' && isAtStart) {
        e.preventDefault();
        const prevIdx = getNextEditableIndex(index, -1);
        if (prevIdx !== -1) {
          setActiveWordIndex(prevIdx);
          focusWordInput(prevIdx, false);
        }
      } else if (e.key === ' ') {
        e.preventDefault();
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
        const areAllWordsFilled = parsedWords.every((pw, i) => pw.isSoundAnnotation || pw.isPunctuation || Boolean((wordInputs[i] || '').trim()));
        if (areAllWordsFilled) {
          handleCheckTranscription();
        } else {
          const nextUnfilled = parsedWords.findIndex(
            (pw, i) => i > index && !pw.isSoundAnnotation && !pw.isPunctuation && !(wordInputs[i] || '').trim()
          );
          const nextIdx = nextUnfilled !== -1 ? nextUnfilled : getNextEditableIndex(index, 1);
          if (nextIdx !== -1) {
            setActiveWordIndex(nextIdx);
            focusWordInput(nextIdx, true);
          }
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parsedWords, wordInputs, voiceState, showFeedback, getNextEditableIndex, focusWordInput, handleCheckTranscription, replayCurrentCue, handleTranslateCurrentCue, handleStartVoiceInput, handleStopVoiceInput]
  );

  const handleWordClick = useCallback(
    (index: number, forceSelectAll = false) => {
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
      if (wordInputs[index] === undefined) {
        if (evaluations[activeSegment?.id || '']?.isFullyCorrect || revealedWordIndices.has(index) || isWordCorrect(index)) {
          setWordInputs((prev) => ({ ...prev, [index]: targetPw.displayClean }));
        }
      }
      setActiveWordIndex(index);
      focusWordInput(index, isSwitchingWord || forceSelectAll);
    },
    [parsedWords, wordInputs, activeSegment, evaluations, revealedWordIndices, isWordCorrect, focusWordInput, activeWordIndex, isYouTube]
  );

  const handleShowNextHint = useCallback(() => {
    if (parsedWords.length === 0) return;
    let targetIndex =
      activeWordIndex >= 0 &&
      !parsedWords[activeWordIndex]?.isPunctuation &&
      !parsedWords[activeWordIndex]?.isSoundAnnotation &&
      !isWordCorrect(activeWordIndex)
        ? activeWordIndex
        : -1;
    if (targetIndex === -1) {
      targetIndex = parsedWords.findIndex((pw, idx) => !pw.isPunctuation && !pw.isSoundAnnotation && !isWordCorrect(idx));
    }
    if (targetIndex === -1) return;

    const pw = parsedWords[targetIndex];
    setRevealedWordIndices((prev) => new Set(prev).add(targetIndex));
    setWordInputs((prev) => {
      const updated = { ...prev, [targetIndex]: pw.displayClean };
      wordInputsRef.current = updated;
      const allDone = parsedWords.every((p, idx) => idx === targetIndex || p.isSoundAnnotation || p.isPunctuation || isWordCorrect(idx, updated));
      if (allDone) setTimeout(() => checkAndTriggerCompletion(updated), 50);
      return updated;
    });
    setHintsRevealed((prev) => prev + 1);
    const nextIdx = getNextEditableIndex(targetIndex, 1);
    const finalNextIdx = nextIdx !== -1 ? nextIdx : targetIndex;
    setActiveWordIndex(finalNextIdx);
    focusWordInput(finalNextIdx, true);
  }, [parsedWords, activeWordIndex, isWordCorrect, checkAndTriggerCompletion, getNextEditableIndex, focusWordInput]);

  const handleGoToPreviousCue = useCallback(() => {
    if (!segments || segments.length === 0) return;
    const curIdx = activeSegmentIndex >= 0 ? activeSegmentIndex : 0;
    if (curIdx <= 0) {
      showFeedback('Это первая фраза', 1200);
      return;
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
    playCue(curIdx - 1, playbackSpeed, true);
  }, [segments, activeSegmentIndex, playCue, playbackSpeed, clearCompletionHold, showFeedback]);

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
  }, [jumpNextCue, clearCompletionHold]);

  usePlayerHotkeys({
    isHelpOpen,
    isSettingsOpen,
    isSubtitleMenuOpen,
    showPracticeOverlay,
    playerMode,
    difficulty,
    voiceState,
    parsedWords,
    wordInputs,
    activeWordIndex,
    showEnSubtitles,
    showRuSubtitles,
    segments,
    localRussianSegments,
    isYouTube,
    inputRef,
    ytPlayerRef,
    videoRef,
    selectedSubtracksRef,
    setIsHelpOpen,
    setIsSettingsOpen,
    setIsSubtitleMenuOpen,
    setActiveWordIndex,
    setAutoPlayNext,
    setAutoPauseOnTabSwitch,
    setShowEnSubtitles,
    setShowRuSubtitles,
    setVolume,
    setIsMuted,
    getNextEditableIndex,
    isWordCorrect,
    focusWordInput,
    handleWordChange,
    handleGoToPreviousCue,
    handleSkipOrContinue,
    handleStartVoiceInput,
    handleStopVoiceInput,
    replayCurrentCue,
    handleShowNextHint,
    handleCheckTranscription,
    handleUpdateSubtitleOffset,
    handleSeekPrevCue,
    handleSeekNextCue,
    handleTranslateCurrentCue,
    handleCycleSubtitleMode,
    toggleYouTubeNativeCaptions,
    switchPlayerMode,
    togglePlay,
    toggleFullscreen,
    decreaseSubtitleSize,
    increaseSubtitleSize,
    handleAdjustSpeed,
    jumpNextCue,
    playbackSpeed,
    showFeedback,
  });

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
        if (e.dataTransfer?.files?.length) handleDropFilesOnPlayer(e.dataTransfer.files);
      }}
      className={`group/player relative w-full overflow-hidden bg-black flex flex-col justify-between select-none ${
        isFullscreen ? 'h-screen w-screen' : 'aspect-video max-h-[78vh] rounded-2xl shadow-2xl border border-stone-800'
      }`}
    >
      {isDraggingSubOverPlayer && (
        <div className="absolute inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-150 border-4 border-dashed border-amber-400 pointer-events-none">
          <div className="p-4 rounded-full bg-amber-500/20 text-amber-400 mb-3 scale-125">
            <Upload className="w-10 h-10 animate-bounce" />
          </div>
          <span className="text-xl sm:text-2xl font-bold text-white tracking-wide">Отпустите субтитры здесь</span>
          <span className="text-sm text-amber-300 font-medium mt-1.5 max-w-md">
            Файл (.srt или .vtt) мгновенно загрузится в плеер и автоматически разобьется на фразы для тренировки
          </span>
        </div>
      )}

      {onClose && (
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-40 p-2 sm:p-2.5 rounded-full bg-black/40 hover:bg-black/60 active:scale-95 text-white/70 hover:text-white backdrop-blur-md shadow-lg transition-all border border-white/10 flex items-center justify-center cursor-pointer"
          title="Закрыть плеер и вернуться к сериалу"
        >
          <X className="w-4 h-4 sm:w-5 sm:h-5 stroke-[2]" />
        </button>
      )}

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
            if (isSettingsOpen) setIsSettingsOpen(false);
            else togglePlay();
          }
        }}
        onDoubleClick={toggleFullscreen}
      >
        {isYouTube ? (
          <div className="w-full h-full relative flex items-center justify-center bg-black overflow-hidden">
            <div ref={ytContainerRef} id="youtube-player-mount" className="w-full h-full pointer-events-auto" />
            {!ytNativeControlsEnabled && (
              <div
                className="video-tap-area absolute inset-0 z-10 cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (isSettingsOpen) setIsSettingsOpen(false);
                  else togglePlay();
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

        {playPauseIndicator && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10 animate-out fade-out zoom-out-95 duration-500">
            <div className="p-5 rounded-full bg-black/60 text-white backdrop-blur-md shadow-2xl border border-white/20">
              {playPauseIndicator === 'play' ? <Play className="w-12 h-12 fill-current" /> : <Pause className="w-12 h-12 fill-current" />}
            </div>
          </div>
        )}

        <SubtitleDisplayOverlay
          isReinforcementReplay={isReinforcementReplay}
          showCheckmark={showCheckmark}
          showPracticeOverlay={showPracticeOverlay}
          activeSegment={activeSegment}
          currentSpokenSubtitle={currentSpokenSubtitle}
          showRuSubtitles={showRuSubtitles}
          currentRussianCueText={currentRussianCueText}
          subtitleSize={subtitleSize}
          difficulty={difficulty}
          currentDiff={currentDiff}
          evaluations={evaluations}
        />

        {showPracticeOverlay &&
          activeSegment &&
          !showCheckmark &&
          !isReinforcementReplay &&
          (difficulty === 'easy' || difficulty === 'medium' ? (
            <PracticeWordSlotsOverlay
              activeSegment={activeSegment}
              activeSegmentIndex={activeSegmentIndex}
              difficulty={difficulty}
              showRuSubtitles={showRuSubtitles}
              currentRussianCueText={currentRussianCueText}
              voiceState={voiceState}
              voiceErrorMessage={voiceErrorMessage}
              hasPartialProgress={hasPartialProgress}
              isCompletionHold={isCompletionHold}
              isCompletionHoldRef={isCompletionHoldRef}
              parsedWords={parsedWords}
              wordInputs={wordInputs}
              activeWordIndex={activeWordIndex}
              revealedWordIndices={revealedWordIndices}
              evaluations={evaluations}
              wordInputRefs={wordInputRefs}
              isWordCorrect={isWordCorrect}
              onWordClick={handleWordClick}
              onWordChange={handleWordChange}
              onWordKeyDown={handleWordKeyDown}
              onWordFocusPrefill={(idx, displayClean) => {
                setShowPracticeOverlay(true);
                setActiveWordIndex(idx);
                if (
                  wordInputs[idx] === undefined &&
                  (evaluations[activeSegment?.id || '']?.isFullyCorrect || revealedWordIndices.has(idx) || isWordCorrect(idx))
                ) {
                  setWordInputs((prev) => ({ ...prev, [idx]: displayClean }));
                }
              }}
              onGoToPreviousCue={handleGoToPreviousCue}
              onSkipOrContinue={handleSkipOrContinue}
              onStartVoiceInput={handleStartVoiceInput}
              onStopVoiceInput={handleStopVoiceInput}
              onClearProgress={() => {
                setWordInputs({});
                setUserInput('');
                setActiveWordIndex(0);
                setRevealedWordIndices(new Set());
              }}
              onDismissVoiceError={() => {
                setVoiceState('idle');
                setVoiceErrorMessage(null);
              }}
              onReplayCurrentCue={(speed) => replayCurrentCue(speed)}
              onShowNextHint={handleShowNextHint}
            />
          ) : (
            <NormalDictationOverlay
              activeSegmentIndex={activeSegmentIndex}
              showRuSubtitles={showRuSubtitles}
              currentRussianCueText={currentRussianCueText}
              voiceState={voiceState}
              voiceErrorMessage={voiceErrorMessage}
              hasPartialProgress={hasPartialProgress}
              isCompletionHold={isCompletionHold}
              isCurrentSegmentCompleted={isCurrentSegmentCompleted}
              parsedWords={parsedWords}
              userInput={userInput}
              inputRef={inputRef}
              onUserInputChange={setUserInput}
              onCheckTranscription={() => handleCheckTranscription()}
              onGoToPreviousCue={handleGoToPreviousCue}
              onSkipOrContinue={handleSkipOrContinue}
              onStartVoiceInput={handleStartVoiceInput}
              onStopVoiceInput={handleStopVoiceInput}
              onClearProgress={() => {
                setWordInputs({});
                setUserInput('');
                setActiveWordIndex(0);
                setRevealedWordIndices(new Set());
              }}
              onDismissVoiceError={() => {
                setVoiceState('idle');
                setVoiceErrorMessage(null);
              }}
              onReplayCurrentCue={(speed) => replayCurrentCue(speed)}
              onRedoSegment={handleRedoSegment}
            />
          ))}
      </div>

      <PlayerSettingsPopover
        isOpen={isSettingsOpen}
        subtitleOffset={subtitleOffset}
        autoPlayNext={autoPlayNext}
        replayAfterCorrect={replayAfterCorrect}
        skipCompletedOnRewind={skipCompletedOnRewind}
        phraseEndTailSeconds={phraseEndTailSeconds}
        difficulty={difficulty}
        settings={settings}
        onClose={() => setIsSettingsOpen(false)}
        onUpdateSubtitleOffset={handleUpdateSubtitleOffset}
        onResetSubtitleOffset={handleResetSubtitleOffset}
        onToggleAutoPlayNext={() => setAutoPlayNext(!autoPlayNext)}
        onToggleReplayAfterCorrect={() => {
          const nextVal = !replayAfterCorrect;
          setReplayAfterCorrect(nextVal);
          onUpdateSettings?.({ ...settings, replayAfterCorrect: nextVal });
        }}
        onToggleSkipCompletedOnRewind={() => {
          const nextVal = !skipCompletedOnRewind;
          setSkipCompletedOnRewind(nextVal);
          onUpdateSettings?.({ ...settings, skipCompletedOnRewind: nextVal });
          showFeedback(nextVal ? 'Просмотр пройденных: ВКЛ' : 'Просмотр пройденных: ВЫКЛ', 1500);
        }}
        onUpdateSettings={onUpdateSettings}
        onUpdateDifficulty={onUpdateDifficulty}
        onShowFeedback={showFeedback}
      />

      <PlayerControlsBar
        showControls={showControls}
        isPlaying={isPlaying}
        isSettingsOpen={isSettingsOpen}
        showPracticeOverlay={showPracticeOverlay}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        isMuted={isMuted}
        isFullscreen={isFullscreen}
        playerMode={playerMode}
        hoverScrubTime={hoverScrubTime}
        hoverScrubPercent={hoverScrubPercent}
        scrubberRef={scrubberRef}
        onTogglePlay={togglePlay}
        onSeekPrevCue={handleSeekPrevCue}
        onSeekNextCue={handleSeekNextCue}
        onToggleMute={() => {
          const newMuted = !isMuted;
          setIsMuted(newMuted);
          if (isYouTube && ytPlayerRef.current) {
            if (newMuted) ytPlayerRef.current.mute?.();
            else {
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
        onVolumeChange={(val) => {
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
        onNextEpisode={onNextEpisode}
        onSwitchPlayerMode={switchPlayerMode}
        onOpenHelp={() => setIsHelpOpen(true)}
        onToggleSettings={() => {
          setIsSettingsOpen(!isSettingsOpen);
          if (isSubtitleMenuOpen) setIsSubtitleMenuOpen(false);
        }}
        onToggleFullscreen={toggleFullscreen}
        onScrubberMouseDown={handleScrubberMouseDown}
        onScrubberMouseMove={handleScrubberMouseMove}
        onScrubberMouseLeave={handleScrubberMouseLeave}
        subtitleMenuSlot={
          <SubtitleMenuPopover
            isOpen={isSubtitleMenuOpen}
            isYouTube={isYouTube}
            hasEnSegments={segments.length > 0}
            hasRuSegments={localRussianSegments.length > 0}
            showEnSubtitles={showEnSubtitles}
            showRuSubtitles={showRuSubtitles}
            ytNativeCaptionsEnabled={ytNativeCaptionsEnabled}
            subtitleSize={subtitleSize}
            enSubFileInputRef={enSubFileInputRef}
            ruSubFileInputRef={ruSubFileInputRef}
            videoFileInputRef={videoFileInputRef}
            onUploadEnglishSubtitles={handleUploadEnglishSubtitles}
            onUploadRussianSubtitles={handleUploadRussianSubtitles}
            onUploadVideoFile={handleUploadVideoFile}
            onToggleMenu={() => {
              setIsSubtitleMenuOpen((prev) => !prev);
              if (isSettingsOpen) setIsSettingsOpen(false);
            }}
            onCloseMenu={() => setIsSubtitleMenuOpen(false)}
            onToggleEnSubtitles={(checked) => {
              setShowEnSubtitles(checked);
              selectedSubtracksRef.current.en = checked;
              try {
                localStorage.setItem('dictalearn_show_en_subs', checked ? 'true' : 'false');
              } catch {}
            }}
            onToggleRuSubtitles={(checked) => {
              setShowRuSubtitles(checked);
              selectedSubtracksRef.current.ru = checked;
              try {
                localStorage.setItem('dictalearn_show_ru_subs', checked ? 'true' : 'false');
              } catch {}
            }}
            onToggleYouTubeNativeCaptions={() => toggleYouTubeNativeCaptions()}
            onOpenQuickSubModal={() => setIsQuickSubModalOpen(true)}
            onDecreaseSubtitleSize={decreaseSubtitleSize}
            onIncreaseSubtitleSize={increaseSubtitleSize}
          />
        }
      />

      <PlayerControlsHelpModal isOpen={isHelpOpen} onClose={() => setIsHelpOpen(false)} />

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
          showFeedback(`Субтитры добавлены (${enSegs.length} фраз)!`, 2500);
        }}
      />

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
