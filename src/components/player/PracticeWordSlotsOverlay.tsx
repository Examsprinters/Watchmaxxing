import React from 'react';
import { Check, ChevronLeft, ChevronRight, Lightbulb, RotateCcw } from 'lucide-react';
import { DictationSegment, SegmentEvaluation } from '../../types/dictation';
import { VoiceState } from '../../utils/speechRecognition';
import { ParsedWordItem } from './playerTypes';
import { VoiceMicButton, VoiceStatusBanner } from './VoiceControls';

interface PracticeWordSlotsOverlayProps {
  activeSegment: DictationSegment;
  activeSegmentIndex: number;
  difficulty: 'easy' | 'medium';
  showRuSubtitles: boolean;
  currentRussianCueText: string | null;
  voiceState: VoiceState;
  voiceErrorMessage: string | null;
  hasPartialProgress: boolean;
  isCompletionHold: boolean;
  isCompletionHoldRef: React.MutableRefObject<boolean>;
  parsedWords: ParsedWordItem[];
  wordInputs: Record<number, string>;
  activeWordIndex: number;
  revealedWordIndices: Set<number>;
  evaluations: Record<string, SegmentEvaluation>;
  wordInputRefs: React.MutableRefObject<(HTMLInputElement | null)[]>;
  isWordCorrect: (index: number, inputs?: Record<number, string>) => boolean;
  onWordClick: (index: number, forceSelectAll?: boolean) => void;
  onWordChange: (index: number, val: string) => void;
  onWordKeyDown: (index: number, e: React.KeyboardEvent<HTMLInputElement>) => void;
  onWordFocusPrefill: (index: number, displayClean: string) => void;
  onGoToPreviousCue: () => void;
  onSkipOrContinue: () => void;
  onStartVoiceInput: (mode?: 'auto' | 'full' | 'remainder') => void;
  onStopVoiceInput: () => void;
  onClearProgress: () => void;
  onDismissVoiceError: () => void;
  onReplayCurrentCue: (speed: number) => void;
  onShowNextHint: () => void;
}

/**
 * Easy/Medium word-slots overlay with fixed-geometry character cells, ghost navigation, and action controls.
 */
export const PracticeWordSlotsOverlay: React.FC<PracticeWordSlotsOverlayProps> = ({
  activeSegment,
  activeSegmentIndex,
  difficulty,
  showRuSubtitles,
  currentRussianCueText,
  voiceState,
  voiceErrorMessage,
  hasPartialProgress,
  isCompletionHold,
  isCompletionHoldRef,
  parsedWords,
  wordInputs,
  activeWordIndex,
  revealedWordIndices,
  evaluations,
  wordInputRefs,
  isWordCorrect,
  onWordClick,
  onWordChange,
  onWordKeyDown,
  onWordFocusPrefill,
  onGoToPreviousCue,
  onSkipOrContinue,
  onStartVoiceInput,
  onStopVoiceInput,
  onClearProgress,
  onDismissVoiceError,
  onReplayCurrentCue,
  onShowNextHint,
}) => {
  return (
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

      <VoiceStatusBanner
        voiceState={voiceState}
        voiceErrorMessage={voiceErrorMessage}
        onRetry={() => onStartVoiceInput('auto')}
        onDismiss={onDismissVoiceError}
      />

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
            onClick={onGoToPreviousCue}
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
          <div className="absolute -inset-x-10 -inset-y-5 sm:-inset-x-14 sm:-inset-y-6 -z-10 pointer-events-none bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.72)_0%,rgba(0,0,0,0.44)_54%,transparent_88%)]" />

          {parsedWords.map((pw) => {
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
              : evaluations[activeSegment?.id || '']?.isFullyCorrect
              ? pw.displayClean
              : revealedWordIndices.has(pw.index)
              ? pw.displayClean
              : '';

            return (
              <div
                key={pw.index}
                onPointerDown={(e) => {
                  if (pw.isSoundAnnotation || pw.isPunctuation || isCompletionHold) return;
                  if ((e.target as HTMLElement).tagName !== 'INPUT') {
                    e.preventDefault();
                    onWordClick(pw.index, true);
                  }
                }}
                onClick={() => {
                  if (!pw.isSoundAnnotation && !pw.isPunctuation && !isCompletionHold) {
                    onWordClick(pw.index);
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
                  {pw.prefixPunct && (
                    <span className="text-white/40 font-mono text-base sm:text-xl mr-0.5 select-none">{pw.prefixPunct}</span>
                  )}

                  {pw.isSoundAnnotation ? (
                    <span className="font-mono text-xs sm:text-sm font-medium text-white/40 tracking-tight">
                      [{pw.displayClean}]
                    </span>
                  ) : (
                    <div className="relative inline-flex items-baseline justify-center">
                      <input
                        ref={(el) => {
                          wordInputRefs.current[pw.index] = el;
                        }}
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
                        onChange={(e) => {
                          if (!isCorrect) onWordChange(pw.index, e.target.value);
                        }}
                        onKeyDown={(e) => onWordKeyDown(pw.index, e)}
                        onFocus={() => {
                          if (isCompletionHoldRef.current) return;
                          onWordFocusPrefill(pw.index, pw.displayClean);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!isCompletionHold) onWordClick(pw.index);
                        }}
                        className={`absolute inset-0 w-full h-full opacity-0 z-20 ${isCorrect ? 'pointer-events-none' : 'cursor-text'}`}
                      />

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
                            : isFirstLetterHint
                            ? pw.firstLetter
                            : '';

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
            onClick={onSkipOrContinue}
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

      {/* Action Controls Row */}
      <div className="flex items-center justify-center gap-5 sm:gap-7 mt-5 sm:mt-6 select-none">
        <div className="flex flex-col items-center gap-1.5">
          <VoiceMicButton
            voiceState={voiceState}
            hasPartialProgress={hasPartialProgress}
            onStartVoiceInput={onStartVoiceInput}
            onStopVoiceInput={onStopVoiceInput}
            onClearProgress={onClearProgress}
          />
          <span className="text-xs text-white/90 font-medium">
            {voiceState === 'listening' ? 'Слушаю...' : 'Озвучить'}
          </span>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            onClick={() => onReplayCurrentCue(1.0)}
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/80 hover:text-white transition-colors border border-white/[0.08] flex items-center justify-center shadow-lg cursor-pointer group"
            title="Слушать отрывок сначала со скоростью 1.0x (оригинал) [R / Tab]"
          >
            <RotateCcw className="w-5 h-5 group-hover:-rotate-45 transition-transform" />
          </button>
          <span className="text-xs text-white/60 font-medium">Повтор</span>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            onClick={() => onReplayCurrentCue(0.75)}
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-white/80 hover:text-white transition-colors border border-white/[0.08] flex items-center justify-center shadow-lg cursor-pointer group font-mono"
            title="Замедленный повтор фразы (0.75x)"
          >
            <span className="text-xs sm:text-sm font-semibold tracking-tight">0.75×</span>
          </button>
          <span className="text-xs text-white/60 font-mono">0.75x медл.</span>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            onClick={onShowNextHint}
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-black/45 hover:bg-white/[0.14] active:scale-95 text-amber-300 hover:text-amber-200 transition-colors border border-amber-400/20 hover:border-amber-400/40 flex items-center justify-center shadow-lg cursor-pointer group"
            title="Подсказать следующее слово (H)"
          >
            <Lightbulb className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
          </button>
          <span className="text-xs text-amber-300/80 font-medium">Подсказка</span>
        </div>
      </div>
    </div>
  );
};
