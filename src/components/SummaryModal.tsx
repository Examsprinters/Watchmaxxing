import React from 'react';
import { Award, RotateCcw, ArrowRight, Play, CheckCircle, AlertTriangle } from 'lucide-react';
import { Lesson, SegmentEvaluation } from '../types/dictation';

interface SummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  lesson: Lesson;
  evaluations: Record<string, SegmentEvaluation>;
  onRestartLesson: () => void;
  onNextLesson: () => void;
  onPlayFullContinuous: () => void;
}

export const SummaryModal: React.FC<SummaryModalProps> = ({
  isOpen,
  onClose,
  lesson,
  evaluations,
  onRestartLesson,
  onNextLesson,
  onPlayFullContinuous,
}) => {
  if (!isOpen) return null;

  const totalSegments = lesson.segments.length;
  const evalList = Object.values(evaluations);
  const totalReplays = evalList.reduce((acc, curr) => acc + (curr.replaysUsed || 0), 0);
  const totalHints = evalList.reduce((acc, curr) => acc + (curr.hintsUsed || 0), 0);
  
  const avgAccuracy = evalList.length > 0 
    ? Math.round(evalList.reduce((acc, curr) => acc + curr.accuracyScore, 0) / evalList.length)
    : 0;

  // Extract difficult words
  const challengingWords: string[] = [];
  evalList.forEach(ev => {
    ev.tokenDiffs.forEach(td => {
      if (td.status === 'typo' || td.status === 'missing') {
        const clean = td.expected.replace(/[^\w']/g, '');
        if (clean && !challengingWords.includes(clean)) {
          challengingWords.push(clean);
        }
      }
    });
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95">
        {/* Banner */}
        <div className="p-6 bg-stone-900 text-stone-100 text-center relative">
          <div className="w-14 h-14 bg-amber-400 text-stone-900 rounded-full mx-auto flex items-center justify-center shadow-lg mb-3">
            <Award className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold font-serif">Clip Completed!</h2>
          <p className="text-stone-300 text-xs mt-1">
            {lesson.title} · {lesson.difficulty}
          </p>
        </div>

        {/* Stats Grid */}
        <div className="p-6">
          <div className="grid grid-cols-3 gap-3 text-center pb-6 border-b border-stone-100">
            <div className="p-3 bg-stone-50 rounded-xl border border-stone-100">
              <div className="text-2xl font-bold text-stone-900 font-mono tabular-nums">
                {avgAccuracy}%
              </div>
              <div className="text-xs text-stone-500 mt-0.5">Accuracy</div>
            </div>

            <div className="p-3 bg-stone-50 rounded-xl border border-stone-100">
              <div className="text-2xl font-bold text-stone-900 font-mono tabular-nums">
                {totalReplays}
              </div>
              <div className="text-xs text-stone-500 mt-0.5">Replays</div>
            </div>

            <div className="p-3 bg-stone-50 rounded-xl border border-stone-100">
              <div className="text-2xl font-bold text-stone-900 font-mono tabular-nums">
                {totalHints}
              </div>
              <div className="text-xs text-stone-500 mt-0.5">Hints</div>
            </div>
          </div>

          {/* Difficult words review */}
          {challengingWords.length > 0 && (
            <div className="mt-5">
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-700 font-mono mb-2 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>Words to Review ({challengingWords.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {challengingWords.slice(0, 10).map((word, i) => (
                  <span 
                    key={i}
                    className="px-2.5 py-1 bg-amber-50 text-amber-900 border border-amber-200/80 rounded-md text-xs font-medium"
                  >
                    {word}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Continuous review option */}
          <div className="mt-6 pt-4 border-t border-stone-100 flex items-center justify-between text-xs text-stone-600">
            <span>Reinforce by watching the full clip without pauses:</span>
            <button
              onClick={() => {
                onPlayFullContinuous();
                onClose();
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-stone-900 hover:text-amber-800 underline decoration-stone-300"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Watch full clip</span>
            </button>
          </div>
        </div>

        {/* Footer buttons */}
        <div className="px-6 py-4 bg-stone-50 border-t border-stone-100 flex items-center justify-between gap-3">
          <button
            onClick={() => {
              onRestartLesson();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-stone-700 hover:text-stone-900 border border-stone-300 rounded-lg hover:bg-stone-100 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Пройти заново</span>
          </button>

          <button
            onClick={() => {
              onNextLesson();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-xs transition-colors"
          >
            <span>{lesson.seriesId ? 'Следующая серия' : 'Следующий урок'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
