import React, { useState, useEffect, useRef } from 'react';
import { 
  CheckCircle2, 
  AlertCircle, 
  HelpCircle, 
  ArrowRight, 
  RotateCcw, 
  Volume2, 
  Lightbulb, 
  Check, 
  CornerDownLeft,
  Eye
} from 'lucide-react';
import { DictationSegment, DictationSettings, SegmentEvaluation } from '../types/dictation';
import { evaluateTranscription } from '../utils/diffChecker';

interface DictationConsoleProps {
  segment: DictationSegment;
  totalSegments: number;
  segmentIndex: number;
  evaluation?: SegmentEvaluation;
  onSaveEvaluation: (evaluation: SegmentEvaluation) => void;
  onNextSegment: () => void;
  onPrevSegment: () => void;
  onReplaySegment: () => void;
  onReplaySlow: () => void;
  settings: DictationSettings;
  replaysUsed: number;
}

export const DictationConsole: React.FC<DictationConsoleProps> = ({
  segment,
  totalSegments,
  segmentIndex,
  evaluation,
  onSaveEvaluation,
  onNextSegment,
  onPrevSegment,
  onReplaySegment,
  onReplaySlow,
  settings,
  replaysUsed,
}) => {
  const [userInput, setUserInput] = useState<string>('');
  const [hintsRevealed, setHintsRevealed] = useState<number>(0);
  const [showFullSentence, setShowFullSentence] = useState<boolean>(false);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  // Sync state when segment changes
  useEffect(() => {
    if (evaluation) {
      setUserInput(evaluation.userRawInput);
      setHintsRevealed(evaluation.hintsUsed);
      setShowFullSentence(evaluation.isFullyCorrect);
    } else {
      setUserInput('');
      setHintsRevealed(0);
      setShowFullSentence(false);
    }
    // Auto-focus input for smooth keyboard-first practice
    setTimeout(() => {
      inputRef.current?.focus();
    }, 100);
  }, [segment.id, evaluation]);

  // Check transcription against segment
  const handleCheck = () => {
    if (!userInput.trim()) return;
    const result = evaluateTranscription(
      segment.text,
      userInput,
      segment.id,
      settings,
      replaysUsed,
      hintsRevealed
    );
    onSaveEvaluation(result);

    // If completely correct and auto-advance is set, advance after 1.2s
    if (result.isFullyCorrect && settings.autoAdvanceOnSuccess && segmentIndex < totalSegments - 1) {
      setTimeout(() => {
        onNextSegment();
      }, 1200);
    }
  };

  // Keyboard shortcut listener inside textarea
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleCheck();
    }
  };

  // Hint feature: reveal first letter of next unrevealed word
  const handleRevealHint = () => {
    const words = segment.words;
    if (hintsRevealed < words.length) {
      setHintsRevealed(prev => prev + 1);
    }
  };

  // Give up / reveal full sentence
  const handleRevealFull = () => {
    setShowFullSentence(true);
    const result = evaluateTranscription(
      segment.text,
      userInput || segment.text,
      segment.id,
      settings,
      replaysUsed,
      hintsRevealed + 3
    );
    onSaveEvaluation(result);
  };

  // Word-by-word hint placeholders
  const hintWords = segment.words.map((word, idx) => {
    if (idx < hintsRevealed) {
      return word;
    }
    const cleanWord = word.replace(/[^\w]/g, '');
    const firstLetter = cleanWord[0] || '?';
    const trailingPunctuation = word.slice(cleanWord.length);
    return `${firstLetter}${'_'.repeat(Math.max(1, cleanWord.length - 1))}${trailingPunctuation}`;
  });

  const isEvaluated = !!evaluation;
  const isPassed = evaluation?.isFullyCorrect;

  return (
    <div className="bg-white rounded-xl border border-stone-200 shadow-sm p-5 sm:p-6 flex flex-col justify-between">
      {/* Top Banner: Status & Sentence Counter */}
      <div>
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-600 font-mono">
              Sentence {segmentIndex + 1} of {totalSegments}
            </span>
            <span className="text-stone-300">·</span>
            <span className="text-xs text-stone-500">
              {segment.words.length} words
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-stone-500 font-mono">
            <span>Replays: {replaysUsed}</span>
            {hintsRevealed > 0 && <span>Hints: {hintsRevealed}</span>}
          </div>
        </div>

        {/* Hint Box (if hints requested) */}
        {hintsRevealed > 0 && !showFullSentence && (
          <div className="mb-4 p-3 bg-amber-50/70 border border-amber-200/80 rounded-lg text-sm text-amber-900 font-mono flex items-start gap-2">
            <Lightbulb className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="flex flex-wrap gap-1.5">
              {hintWords.map((hw, i) => (
                <span 
                  key={i} 
                  className={i < hintsRevealed ? 'text-amber-900 font-semibold' : 'text-amber-700/60'}
                >
                  {hw}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Visual Diff Evaluation Result */}
        {isEvaluated && (
          <div className={`mb-4 p-4 rounded-lg border ${
            isPassed 
              ? 'bg-emerald-50/80 border-emerald-200 text-emerald-900' 
              : 'bg-stone-50 border-stone-200 text-stone-800'
          }`}>
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                {isPassed ? (
                  <>
                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                    <span className="font-semibold text-emerald-900 text-sm">Perfect Transcription!</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-5 h-5 text-amber-600" />
                    <span className="font-semibold text-stone-900 text-sm">
                      Accuracy: {evaluation.accuracyScore}%
                    </span>
                  </>
                )}
              </div>
              <span className="text-xs font-mono text-stone-500">
                {evaluation.accuracyScore}% Match
              </span>
            </div>

            {/* Word-by-word diff output */}
            <div className="flex flex-wrap gap-1.5 pt-1 text-sm sm:text-base leading-relaxed font-sans">
              {evaluation.tokenDiffs.map((diff, idx) => {
                if (diff.status === 'correct') {
                  return (
                    <span 
                      key={idx} 
                      className="px-1.5 py-0.5 rounded bg-emerald-100/70 text-emerald-800 font-medium"
                    >
                      {diff.expected}
                    </span>
                  );
                } else if (diff.status === 'typo') {
                  return (
                    <span 
                      key={idx} 
                      className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 line-through decoration-amber-500 decoration-1"
                      title={`Expected: ${diff.expected} · You typed: ${diff.actual}`}
                    >
                      {diff.actual} <span className="no-underline text-xs text-amber-700 font-medium">({diff.expected})</span>
                    </span>
                  );
                } else if (diff.status === 'extra') {
                  return (
                    <span 
                      key={idx} 
                      className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 line-through text-xs"
                      title="Unexpected extra word"
                    >
                      {diff.actual}
                    </span>
                  );
                } else {
                  // Missing
                  return (
                    <span 
                      key={idx} 
                      className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 border border-dashed border-rose-300 font-medium"
                      title="Missed word"
                    >
                      [{diff.expected}]
                    </span>
                  );
                }
              })}
            </div>

            {/* Target sentence display if requested or completed */}
            {(!isPassed && showFullSentence) && (
              <div className="mt-3 pt-2 border-t border-stone-200 text-xs text-stone-600">
                <span className="font-semibold text-stone-700">Exact sentence: </span>
                {segment.text}
              </div>
            )}
          </div>
        )}

        {/* Input Area */}
        <div className="relative">
          <textarea
            ref={inputRef}
            value={userInput ?? ''}
            onChange={(e) => setUserInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={3}
            placeholder="Type what you hear... (Press Enter to submit, Tab to replay audio)"
            className="w-full text-base sm:text-lg font-serif p-4 bg-stone-50 border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-stone-800 focus:bg-white transition-all resize-none shadow-inner leading-relaxed placeholder:font-sans placeholder:text-sm placeholder:text-stone-400"
          />

          <div className="absolute right-3 bottom-3 text-stone-400 pointer-events-none hidden sm:flex items-center gap-1 text-xs font-mono">
            <span>Enter</span>
            <CornerDownLeft className="w-3.5 h-3.5" />
          </div>
        </div>
      </div>

      {/* Bottom Bar: Action Controls & Buttons */}
      <div className="mt-5 pt-4 border-t border-stone-100 flex flex-wrap items-center justify-between gap-3">
        {/* Helper tools */}
        <div className="flex items-center gap-2">
          <button
            onClick={onReplaySegment}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-md transition-colors"
            title="Replay this sentence (Tab or Ctrl+Space)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Replay</span>
          </button>

          <button
            onClick={onReplaySlow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-md transition-colors"
            title="Play sentence slowly at 0.75x"
          >
            <Volume2 className="w-3.5 h-3.5 text-amber-600" />
            <span>Slow 0.75x</span>
          </button>

          <button
            onClick={handleRevealHint}
            disabled={hintsRevealed >= segment.words.length || isPassed}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md transition-colors disabled:opacity-50"
            title="Reveal first letter of next word"
          >
            <Lightbulb className="w-3.5 h-3.5" />
            <span>Hint</span>
          </button>

          {!isPassed && !showFullSentence && (
            <button
              onClick={handleRevealFull}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-stone-500 hover:text-stone-800 rounded-md transition-colors"
              title="Show target sentence"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reveal</span>
            </button>
          )}
        </div>

        {/* Primary Action Button */}
        <div className="flex items-center gap-2">
          {segmentIndex > 0 && (
            <button
              onClick={onPrevSegment}
              className="px-3 py-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 border border-stone-200 rounded-md hover:bg-stone-50 transition-colors"
            >
              Prev
            </button>
          )}

          {isPassed || (isEvaluated && evaluation.accuracyScore > 75) ? (
            <button
              onClick={onNextSegment}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors"
            >
              <span>Next Sentence</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              onClick={handleCheck}
              disabled={!userInput.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 rounded-lg shadow-xs transition-colors"
            >
              <Check className="w-4 h-4" />
              <span>Check Answer</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
