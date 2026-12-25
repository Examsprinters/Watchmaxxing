import { useState, useRef, useCallback, useEffect } from 'react';
import { DictationSegment, DictationSettings } from '../../types/dictation';
import { evaluateTranscription } from '../../utils/diffChecker';
import {
  isSpeechRecognitionSupported,
  BrowserSpeechSession,
  alignTranscriptWithExpected,
  VoiceState,
  AlignedWordResult,
  detectLanguageFromText,
} from '../../utils/speechRecognition';
import { ParsedWordItem } from './playerTypes';

interface UseVoiceDictationParams {
  activeSegment?: DictationSegment;
  isYouTube: boolean;
  difficulty: 'easy' | 'medium' | 'normal';
  settings: DictationSettings;
  replaysCount: number;
  setVoiceState: React.Dispatch<React.SetStateAction<VoiceState>>;
  setVoiceErrorMessage: React.Dispatch<React.SetStateAction<string | null>>;
  speechSessionRef: React.MutableRefObject<BrowserSpeechSession | null>;
  voiceCompletionTriggeredRef: React.MutableRefObject<boolean>;
  interimThrottleTimerRef: React.MutableRefObject<ReturnType<typeof setTimeout> | null>;
  parsedWordsRef: React.MutableRefObject<ParsedWordItem[]>;
  wordInputsRef: React.MutableRefObject<Record<number, string>>;
  userInputRef: React.MutableRefObject<string>;
  activeWordIndexRef: React.MutableRefObject<number>;
  isReinforcementReplayRef: React.MutableRefObject<boolean>;
  isCompletionHoldRef: React.MutableRefObject<boolean>;
  isReplayingCueRef: React.MutableRefObject<boolean>;
  micSettleTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  replayPlayRetryTimerRef: React.MutableRefObject<NodeJS.Timeout | null>;
  lastMicClosedAtRef: React.MutableRefObject<number>;
  ytPlayerRef: React.MutableRefObject<any>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isWordCorrect: (index: number, inputs?: Record<number, string>) => boolean;
  checkAndTriggerCompletion: (inputsToCheck?: Record<number, string>) => boolean;
  handleCheckTranscription: (overrideText?: string, forceReplay?: boolean) => void;
  clearCompletionHold: () => void;
  releaseVoiceMicrophone: () => void;
  setWordInputs: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  setUserInput: React.Dispatch<React.SetStateAction<string>>;
  setActiveWordIndex: React.Dispatch<React.SetStateAction<number>>;
  setRevealedWordIndices: React.Dispatch<React.SetStateAction<Set<number>>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setShowPracticeOverlay: React.Dispatch<React.SetStateAction<boolean>>;
  setIsReinforcementReplay: React.Dispatch<React.SetStateAction<boolean>>;
  setShowCheckmark: React.Dispatch<React.SetStateAction<boolean>>;
  showFeedback: (msg: string, durationMs?: number) => void;
}

/**
 * Manages local Web Speech API dictation, interim alignment, and partial-progress locking.
 */
export function useVoiceDictation({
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
}: UseVoiceDictationParams) {
  const [voiceLanguage, setVoiceLanguage] = useState<'en-US' | 'ru-RU'>('en-US');
  const isLanguageUserOverriddenRef = useRef<boolean>(false);

  const [voiceTargetMode, setVoiceTargetMode] = useState<'auto' | 'full' | 'remainder'>('auto');
  const voiceTargetModeRef = useRef<'auto' | 'full' | 'remainder'>('auto');
  voiceTargetModeRef.current = voiceTargetMode;
  const voiceBaseInputsRef = useRef<Record<number, string>>({});
  const voiceBaseTextRef = useRef<string>('');

  useEffect(() => {
    if (activeSegment && !isLanguageUserOverriddenRef.current) {
      const detected = detectLanguageFromText(activeSegment.text);
      setVoiceLanguage(detected);
      if (speechSessionRef.current) {
        speechSessionRef.current.setLanguage(detected);
      }
    }
  }, [activeSegment]);

  const handleToggleVoiceLanguage = useCallback(() => {
    isLanguageUserOverriddenRef.current = true;
    setVoiceLanguage((prev) => {
      const next = prev === 'en-US' ? 'ru-RU' : 'en-US';
      if (speechSessionRef.current) {
        speechSessionRef.current.setLanguage(next);
      }
      showFeedback(`Язык микрофона: ${next === 'ru-RU' ? 'Русский (ru-RU)' : 'English (en-US)'}`, 1800);
      return next;
    });
  }, [showFeedback]);

  const combineNormalVoiceText = useCallback((baseText: string, spokenText: string): string => {
    const base = baseText.trim();
    const spoken = spokenText.trim();
    if (!base) return spoken;
    if (!spoken) return base;
    const normBase = base.toLowerCase().replace(/[^\w\u0400-\u04FF\s']/g, '').trim();
    const normSpoken = spoken.toLowerCase().replace(/[^\w\u0400-\u04FF\s']/g, '').trim();
    const baseFirstWords = normBase.split(/\s+/).slice(0, 2).join(' ');
    if (normSpoken.startsWith(normBase) || (baseFirstWords.length >= 2 && normSpoken.startsWith(baseFirstWords))) {
      return spoken;
    }
    return `${base} ${spoken}`;
  }, []);

  const applyVoiceResultImmediately = useCallback(
    (alignedWords: AlignedWordResult[], rawSpokenText: string) => {
      setVoiceState('idle');
      if (isReinforcementReplayRef.current || isCompletionHoldRef.current || voiceCompletionTriggeredRef.current) return;

      if (difficulty === 'easy' || difficulty === 'medium') {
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
          if (nextInputs[wordResult.index]) return;
          if (wordResult.wordToFill) {
            nextInputs[wordResult.index] = wordResult.wordToFill;
          }
        });

        setWordInputs(nextInputs);
        wordInputsRef.current = nextInputs;

        if (checkAndTriggerCompletion(nextInputs)) {
          return;
        }

        const nextUnfilled = parsedWordsRef.current.findIndex(
          (pw) => !pw.isSoundAnnotation && !pw.isPunctuation && !isWordCorrect(pw.index, nextInputs)
        );
        if (nextUnfilled !== -1) {
          setActiveWordIndex(nextUnfilled);
          activeWordIndexRef.current = nextUnfilled;
        }
      } else {
        const combined = combineNormalVoiceText(voiceBaseTextRef.current, rawSpokenText);
        setUserInput(combined);
        userInputRef.current = combined;

        if (activeSegment && combined.trim()) {
          const check = evaluateTranscription(activeSegment.text, combined, activeSegment.id, settings, replaysCount, 0);
          if (check.isFullyCorrect) {
            handleCheckTranscription(combined, true);
          }
        }
      }
    },
    [
      difficulty,
      parsedWordsRef,
      isWordCorrect,
      wordInputsRef,
      setWordInputs,
      checkAndTriggerCompletion,
      setActiveWordIndex,
      activeWordIndexRef,
      combineNormalVoiceText,
      setUserInput,
      userInputRef,
      activeSegment,
      settings,
      replaysCount,
      handleCheckTranscription,
      isReinforcementReplayRef,
      isCompletionHoldRef,
    ]
  );

  const handleStartVoiceInput = useCallback(
    (mode: 'auto' | 'full' | 'remainder' = 'auto') => {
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

      const activeLang = isLanguageUserOverriddenRef.current ? voiceLanguage : detectLanguageFromText(activeSegment.text);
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

          const check = evaluateTranscription(activeSegment.text, combined, activeSegment.id, settings, replaysCount, 0);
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

        const liveInputs: Record<number, string> = { ...voiceBaseInputsRef.current };
        liveAlignment.alignedWords.forEach((w) => {
          const pw = parsedWordsRef.current[w.index];
          if (!pw || pw.isSoundAnnotation || pw.isPunctuation) return;
          if (liveInputs[w.index]) return;
          if (w.wordToFill) {
            liveInputs[w.index] = w.wordToFill;
          }
        });

        setWordInputs(liveInputs);
        wordInputsRef.current = liveInputs;

        const editableWords = parsedWordsRef.current.filter((pw) => !pw.isPunctuation && !pw.isSoundAnnotation);
        if (editableWords.length > 0 && editableWords.every((pw) => isWordCorrect(pw.index, liveInputs))) {
          releaseVoiceMicrophone();
          checkAndTriggerCompletion(liveInputs);
        }
      };

      const started = speechSessionRef.current.start({
        onStart: () => {
          setVoiceState('listening');
          setVoiceErrorMessage(null);
        },
        onInterim: applyInterimToUI,
        onResult: (result) => {
          if (voiceCompletionTriggeredRef.current || isReinforcementReplayRef.current) return;
          lastMicClosedAtRef.current = Date.now();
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
          setVoiceState('error');
          setVoiceErrorMessage(
            isPermissionError
              ? 'Доступ к микрофону заблокирован. Разрешите микрофон в браузере (иконка 🔒 или настроек сайта в строке адреса).'
              : errMsg
          );
        },
        onEnd: () => {
          lastMicClosedAtRef.current = Date.now();
          if (interimThrottleTimerRef.current) {
            clearTimeout(interimThrottleTimerRef.current);
            interimThrottleTimerRef.current = null;
          }
          setVoiceState((prev) => (prev === 'listening' || prev === 'processing' ? 'idle' : prev));
        },
      });

      if (!started) {
        setVoiceState('error');
        setVoiceErrorMessage('Не удалось запустить микрофон. Проверьте разрешения в браузере.');
      }
    },
    [
      activeSegment,
      clearCompletionHold,
      micSettleTimerRef,
      replayPlayRetryTimerRef,
      isReplayingCueRef,
      isReinforcementReplayRef,
      setIsReinforcementReplay,
      setShowCheckmark,
      isYouTube,
      ytPlayerRef,
      setIsPlaying,
      videoRef,
      setShowPracticeOverlay,
      setWordInputs,
      wordInputsRef,
      setUserInput,
      userInputRef,
      setActiveWordIndex,
      setRevealedWordIndices,
      parsedWordsRef,
      isWordCorrect,
      activeWordIndexRef,
      voiceLanguage,
      isCompletionHoldRef,
      difficulty,
      combineNormalVoiceText,
      settings,
      replaysCount,
      releaseVoiceMicrophone,
      handleCheckTranscription,
      checkAndTriggerCompletion,
      lastMicClosedAtRef,
      applyVoiceResultImmediately,
    ]
  );

  const handleStopVoiceInput = useCallback(() => {
    if (interimThrottleTimerRef.current) {
      clearTimeout(interimThrottleTimerRef.current);
      interimThrottleTimerRef.current = null;
    }
    if (speechSessionRef.current && speechSessionRef.current.active) {
      lastMicClosedAtRef.current = Date.now();
      speechSessionRef.current.stop();
      setVoiceState('idle');
    } else {
      setVoiceState('idle');
    }
  }, [lastMicClosedAtRef]);

  return {
    voiceLanguage,
    handleStartVoiceInput,
    handleStopVoiceInput,
    handleToggleVoiceLanguage,
  };
}
