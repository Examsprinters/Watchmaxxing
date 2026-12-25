import { useEffect, useRef } from 'react';
import { DictationSegment } from '../../types/dictation';
import { VoiceState } from '../../utils/speechRecognition';
import { ParsedWordItem } from './playerTypes';

interface UsePlayerHotkeysParams {
  isHelpOpen: boolean;
  isSettingsOpen: boolean;
  isSubtitleMenuOpen: boolean;
  showPracticeOverlay: boolean;
  playerMode: 'watch' | 'practice';
  difficulty: 'easy' | 'medium' | 'normal';
  voiceState: VoiceState;
  parsedWords: ParsedWordItem[];
  wordInputs: Record<number, string>;
  activeWordIndex: number;
  showEnSubtitles: boolean;
  showRuSubtitles: boolean;
  segments: DictationSegment[];
  localRussianSegments: DictationSegment[];
  isYouTube: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  ytPlayerRef: React.MutableRefObject<any>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  selectedSubtracksRef: React.MutableRefObject<{ en: boolean; ru: boolean }>;
  setIsHelpOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setIsSubtitleMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveWordIndex: React.Dispatch<React.SetStateAction<number>>;
  setAutoPlayNext: React.Dispatch<React.SetStateAction<boolean>>;
  setAutoPauseOnTabSwitch: React.Dispatch<React.SetStateAction<boolean>>;
  setShowEnSubtitles: React.Dispatch<React.SetStateAction<boolean>>;
  setShowRuSubtitles: React.Dispatch<React.SetStateAction<boolean>>;
  setVolume: React.Dispatch<React.SetStateAction<number>>;
  setIsMuted: React.Dispatch<React.SetStateAction<boolean>>;
  getNextEditableIndex: (fromIndex: number, direction?: 1 | -1) => number;
  isWordCorrect: (index: number, inputs?: Record<number, string>) => boolean;
  focusWordInput: (index: number, selectAll?: boolean) => void;
  handleWordChange: (index: number, val: string) => void;
  handleGoToPreviousCue: () => void;
  handleSkipOrContinue: () => void;
  handleStartVoiceInput: (mode?: 'auto' | 'full' | 'remainder') => void;
  handleStopVoiceInput: () => void;
  replayCurrentCue: (speed?: number) => void;
  handleShowNextHint: () => void;
  handleCheckTranscription: () => void;
  handleUpdateSubtitleOffset: (delta: number) => void;
  handleSeekPrevCue: () => void;
  handleSeekNextCue: () => void;
  handleTranslateCurrentCue: () => void;
  handleCycleSubtitleMode: () => void;
  toggleYouTubeNativeCaptions: () => void;
  switchPlayerMode: (mode: 'watch' | 'practice') => void;
  togglePlay: () => void;
  toggleFullscreen: () => void;
  decreaseSubtitleSize: () => void;
  increaseSubtitleSize: () => void;
  handleAdjustSpeed: (direction: 'up' | 'down') => void;
  jumpNextCue: () => void;
  playbackSpeed: number;
  showFeedback: (msg: string, durationMs?: number) => void;
}

/**
 * Registers global player keyboard shortcuts and push-to-talk (V) listeners.
 */
export function usePlayerHotkeys(params: UsePlayerHotkeysParams) {
  const vKeyDownTimeRef = useRef<number>(0);
  const isPushToTalkRef = useRef<boolean>(false);

  const {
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
  } = params;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const isInputActive =
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).isContentEditable ||
          activeEl.getAttribute('contenteditable') === 'true');

      if (isInputActive) {
        const isDictationInput =
          activeEl?.getAttribute('data-word-input') === 'true' || activeEl?.id === 'normal-dictation-input';
        if (!isDictationInput) return;

        if (e.altKey && (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М')) {
          e.preventDefault();
          if (voiceState === 'listening') {
            handleStopVoiceInput();
          } else {
            handleStartVoiceInput(e.shiftKey ? 'full' : 'auto');
          }
          return;
        }

        if (activeEl.getAttribute('data-word-input') === 'true') return;

        if (e.key === 'Enter') {
          e.preventDefault();
          handleCheckTranscription();
        } else if (e.key === 'Tab') {
          e.preventDefault();
          replayCurrentCue(1.0);
        } else if (
          e.key === 'ArrowLeft' &&
          (e.altKey || (inputRef.current?.selectionStart === 0 && inputRef.current?.selectionEnd === 0))
        ) {
          e.preventDefault();
          replayCurrentCue(1.0);
        } else if (e.key === 'Escape') {
          (activeEl as HTMLElement).blur();
        }
        return;
      }

      const isModalOpenOnPage =
        isHelpOpen || isSettingsOpen || isSubtitleMenuOpen || Boolean(document.querySelector('.fixed.inset-0'));
      if (isModalOpenOnPage) {
        if (e.key === 'Escape') {
          if (isHelpOpen) setIsHelpOpen(false);
          if (isSettingsOpen) setIsSettingsOpen(false);
          if (isSubtitleMenuOpen) setIsSubtitleMenuOpen(false);
        }
        return;
      }

      if (showPracticeOverlay) {
        if ((e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          handleGoToPreviousCue();
          return;
        }
        if ((e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В') && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          handleSkipOrContinue();
          return;
        }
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
        if (e.code === 'Space' || e.key === 'Tab' || e.key === 'r' || e.key === 'R' || e.key === 'к' || e.key === 'К') {
          e.preventDefault();
          replayCurrentCue(1.0);
          return;
        }
        if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
          e.preventDefault();
          handleShowNextHint();
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const areAllWordsFilled = parsedWords.every((pw, i) => {
            if (pw.isSoundAnnotation || pw.isPunctuation) return true;
            return Boolean((wordInputs[i] || '').trim());
          });
          if (areAllWordsFilled) {
            handleCheckTranscription();
          } else {
            const nextUnfilled = parsedWords.findIndex(
              (pw, i) => !pw.isSoundAnnotation && !pw.isPunctuation && !(wordInputs[i] || '').trim()
            );
            const targetIdx = nextUnfilled !== -1 ? nextUnfilled : activeWordIndex >= 0 ? activeWordIndex : 0;
            setActiveWordIndex(targetIdx);
            focusWordInput(targetIdx, true);
          }
          return;
        }

        if ((difficulty === 'easy' || difficulty === 'medium') && parsedWords.length > 0) {
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            const nextIdx = getNextEditableIndex(activeWordIndex, 1);
            if (nextIdx !== -1) setActiveWordIndex(nextIdx);
            return;
          }
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            const prevIdx = getNextEditableIndex(activeWordIndex, -1);
            if (prevIdx !== -1) setActiveWordIndex(prevIdx);
            return;
          }
          if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
            const targetIdx =
              activeWordIndex >= 0 &&
              !parsedWords[activeWordIndex]?.isPunctuation &&
              !parsedWords[activeWordIndex]?.isSoundAnnotation
                ? activeWordIndex
                : parsedWords.findIndex((pw) => !pw.isPunctuation && !pw.isSoundAnnotation && !isWordCorrect(pw.index));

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
        if (isHelpOpen) setIsHelpOpen(false);
        else if (isSettingsOpen) setIsSettingsOpen(false);
        else if (isSubtitleMenuOpen) setIsSubtitleMenuOpen(false);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (e.shiftKey) handleUpdateSubtitleOffset(-0.1);
        else handleSeekPrevCue();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (e.shiftKey) handleUpdateSubtitleOffset(0.1);
        else handleSeekNextCue();
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
        e.preventDefault();
        if (showPracticeOverlay || playerMode === 'practice') handleShowNextHint();
        else setIsHelpOpen((prev) => !prev);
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
          setAutoPlayNext((prev) => {
            const next = !prev;
            showFeedback(`Автовоспроизведение: ${next ? 'ВКЛ' : 'ВЫКЛ'}`, 1500);
            return next;
          });
        }
      } else if (e.key === 'd' || e.key === 'D' || e.key === 'в' || e.key === 'В') {
        e.preventDefault();
        if (showPracticeOverlay || playerMode === 'practice') handleSkipOrContinue();
        else switchPlayerMode('practice');
      } else if (e.key === 'p' || e.key === 'P' || e.key === 'з' || e.key === 'З') {
        e.preventDefault();
        setAutoPauseOnTabSwitch((prev) => {
          const next = !prev;
          showFeedback(`Автопауза вкладки: ${next ? 'ВКЛ' : 'ВЫКЛ'}`, 1500);
          return next;
        });
      } else if (e.key === 'c' || e.key === 'C' || e.key === 'с' || e.key === 'С') {
        e.preventDefault();
        if (showEnSubtitles || showRuSubtitles) {
          selectedSubtracksRef.current = { en: showEnSubtitles, ru: showRuSubtitles };
          setShowEnSubtitles(false);
          setShowRuSubtitles(false);
          try {
            localStorage.setItem('dictalearn_show_en_subs', 'false');
            localStorage.setItem('dictalearn_show_ru_subs', 'false');
          } catch {}
          showFeedback('Субтитры: ВЫКЛ', 1200);
        } else {
          let targetEn = (selectedSubtracksRef.current.en ?? false) && segments.length > 0;
          let targetRu = (selectedSubtracksRef.current.ru ?? false) && localRussianSegments.length > 0;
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
          showFeedback(`Субтитры: ${label}`, 1200);
        }
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        decreaseSubtitleSize();
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        increaseSubtitleSize();
      } else if (e.key === '1') {
        e.preventDefault();
        if (segments.length > 0) {
          setShowEnSubtitles((prev) => {
            const next = !prev;
            selectedSubtracksRef.current.en = next;
            try {
              localStorage.setItem('dictalearn_show_en_subs', next ? 'true' : 'false');
            } catch {}
            showFeedback(`Английские субтитры: ${next ? 'ВКЛ' : 'ВЫКЛ'}`, 1200);
            return next;
          });
        }
      } else if (e.key === '2') {
        e.preventDefault();
        if (localRussianSegments.length > 0) {
          setShowRuSubtitles((prev) => {
            const next = !prev;
            selectedSubtracksRef.current.ru = next;
            try {
              localStorage.setItem('dictalearn_show_ru_subs', next ? 'true' : 'false');
            } catch {}
            showFeedback(`Русские субтитры: ${next ? 'ВКЛ' : 'ВЫКЛ'}`, 1200);
            return next;
          });
        } else {
          showFeedback('Русские субтитры не добавлены', 1500);
        }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        replayCurrentCue(1.0);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setVolume((v) => {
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
        setVolume((v) => {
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
        setIsMuted((m) => {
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
          if (Date.now() - vKeyDownTimeRef.current >= 250) {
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
    wordInputs,
    playerMode,
    showEnSubtitles,
    showRuSubtitles,
    segments,
    localRussianSegments,
    isYouTube,
    handleUpdateSubtitleOffset,
    handleSeekPrevCue,
    handleSeekNextCue,
    handleTranslateCurrentCue,
    handleCycleSubtitleMode,
    toggleYouTubeNativeCaptions,
    switchPlayerMode,
    decreaseSubtitleSize,
    increaseSubtitleSize,
    handleAdjustSpeed,
    toggleFullscreen,
    getNextEditableIndex,
    isWordCorrect,
    focusWordInput,
    handleWordChange,
    handleGoToPreviousCue,
    handleSkipOrContinue,
    handleShowNextHint,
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
    showFeedback,
  ]);
}
