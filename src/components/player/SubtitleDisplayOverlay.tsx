import React from 'react';
import { DictationSegment, SegmentEvaluation } from '../../types/dictation';
import { SUBTITLE_SIZE_CLASSES, SubtitleSize } from './playerTypes';

interface SubtitleDisplayOverlayProps {
  isReinforcementReplay: boolean;
  showCheckmark: boolean;
  showPracticeOverlay: boolean;
  activeSegment?: DictationSegment;
  currentSpokenSubtitle: DictationSegment | null;
  showRuSubtitles: boolean;
  currentRussianCueText: string | null;
  subtitleSize: SubtitleSize;
  difficulty: 'easy' | 'medium' | 'normal';
  currentDiff: SegmentEvaluation | null;
  evaluations: Record<string, SegmentEvaluation>;
}

/**
 * Renders frameless translucent subtitles for watch mode and green reinforcement replays.
 */
export const SubtitleDisplayOverlay: React.FC<SubtitleDisplayOverlayProps> = ({
  isReinforcementReplay,
  showCheckmark,
  showPracticeOverlay,
  activeSegment,
  currentSpokenSubtitle,
  showRuSubtitles,
  currentRussianCueText,
  subtitleSize,
  difficulty,
  currentDiff,
  evaluations,
}) => {
  if ((isReinforcementReplay || showCheckmark) && activeSegment) {
    return (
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
    );
  }

  if (!showPracticeOverlay && (currentSpokenSubtitle || (showRuSubtitles && currentRussianCueText))) {
    return (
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
    );
  }

  return null;
};
