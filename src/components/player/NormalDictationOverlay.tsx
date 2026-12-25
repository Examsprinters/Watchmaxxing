import React from 'react';
import { Check, ChevronLeft, ChevronRight, CornerDownLeft, RotateCcw } from 'lucide-react';
import { VoiceState } from '../../utils/speechRecognition';
import { ParsedWordItem } from './playerTypes';
import { VoiceMicButton, VoiceStatusBanner } from './VoiceControls';

interface NormalDictationOverlayProps {
  activeSegmentIndex: number;
  showRuSubtitles: boolean;
  currentRussianCueText: string | null;
  voiceState: VoiceState;
  voiceErrorMessage: string | null;
  hasPartialProgress: boolean;
  isCompletionHold: boolean;
  isCurrentSegmentCompleted: boolean;
  parsedWords: ParsedWordItem[];
  userInput: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onUserInputChange: (val: string) => void;
  onCheckTranscription: () => void;
  onGoToPreviousCue: () => void;
  onSkipOrContinue: () => void;
  onStartVoiceInput: (mode?: 'auto' | 'full' | 'remainder') => void;
  onStopVoiceInput: () => void;
  onClearProgress: () => void;
  onDismissVoiceError: () => void;
  onReplayCurrentCue: (speed: number) => void;
  onRedoSegment: () => void;
}

/**
 * Normal difficulty free-text dictation overlay with completion hold feedback and controls.
 */
export const NormalDictationOverlay: React.FC<NormalDictationOverlayProps> = ({
  activeSegmentIndex,
  showRuSubtitles,
  currentRussianCueText,
  voiceState,
  voiceErrorMessage,
  hasPartialProgress,
  isCompletionHold,
  isCurrentSegmentCompleted,
  parsedWords,
  userInput,
  inputRef,
  onUserInputChange,
  onCheckTranscription,
  onGoToPreviousCue,
  onSkipOrContinue,
  onStartVoiceInput,
  onStopVoiceInput,
  onClearProgress,
  onDismissVoiceError,
  onReplayCurrentCue,
  onRedoSegment,
}) => {
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-x-2 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 bottom-20 sm:bottom-24 flex flex-col items-center justify-center z-35 pointer-events-auto animate-in fade-in duration-200 w-full max-w-3xl sm:max-w-4xl px-2 sm:px-4"
    >
      {showRuSubtitles && currentRussianCueText && (
        <div className="mb-4 px-4 py-1.5 rounded-full bg-black/30 backdrop-blur-md border border-white/[0.06] text-white/70 text-xs sm:text-sm font-normal text-center shadow-lg max-w-xl animate-in fade-in duration-150">
          {currentRussianCueText}
        </div>
      )}

      <VoiceStatusBanner
        voiceState={voiceState}
        voiceErrorMessage={voiceErrorMessage}
        onRetry={() => onStartVoiceInput('auto')}
        onDismiss={onDismissVoiceError}
      />

      {parsedWords.some((pw) => pw.isSoundAnnotation) && (
        <div className="flex flex-wrap items-center justify-center gap-1.5 mb-2.5">
          {parsedWords
            .filter((pw) => pw.isSoundAnnotation)
            .map((pw) => (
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
        {isCompletionHold && (
          <div className="absolute -top-11 left-1/2 -translate-x-1/2 z-40 pointer-events-none">
            <div className="px-3.5 py-1 rounded-full bg-emerald-950/90 border border-emerald-400/50 text-emerald-300 text-xs sm:text-sm font-semibold shadow-[0_4px_20px_rgba(16,185,129,0.3)] flex items-center gap-1.5 whitespace-nowrap">
              <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[2.75]" />
              <span>Всё ок</span>
            </div>
          </div>
        )}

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

        <div
          className={`relative flex-1 flex items-center gap-2 rounded-2xl border p-1.5 sm:p-2 shadow-xl transition-colors ${
            isCompletionHold
              ? 'bg-emerald-950/55 border-emerald-400/60'
              : 'bg-black/55 border-white/[0.1] focus-within:border-rose-500/70 focus-within:ring-2 focus-within:ring-rose-500/20'
          }`}
        >
          <input
            id="normal-dictation-input"
            ref={inputRef}
            type="text"
            readOnly={isCompletionHold}
            value={userInput ?? ''}
            onChange={(e) => onUserInputChange(e.target.value)}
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
            onClick={onCheckTranscription}
            disabled={!userInput.trim() || isCompletionHold}
            className="px-4 py-2 bg-white/10 hover:bg-white/20 active:scale-95 disabled:opacity-20 disabled:pointer-events-none text-white font-medium text-xs rounded-xl shadow-md transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>Готово</span>
          </button>
        </div>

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
            className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white/[0.06] hover:bg-white/[0.14] active:scale-95 text-white/80 hover:text-white transition-all backdrop-blur-md border border-white/[0.08] flex items-center justify-center shadow-lg cursor-pointer group"
            title="Слушать отрывок сначала со скоростью 1.0x (оригинал) [R / Tab]"
          >
            <RotateCcw className="w-5 h-5 group-hover:-rotate-45 transition-transform" />
          </button>
          <span className="text-xs text-white/60 font-medium">Повтор</span>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <button
            onClick={() => onReplayCurrentCue(0.75)}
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
              onClick={onRedoSegment}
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
  );
};
