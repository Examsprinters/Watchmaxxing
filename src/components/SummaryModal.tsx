import React from 'react';
import { Award, RotateCcw, ArrowRight, Play, AlertCircle } from 'lucide-react';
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
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="bg-white/95 backdrop-blur-2xl rounded-[32px] shadow-[0_24px_70px_rgba(0,0,0,0.18),0_1px_0_rgba(255,255,255,0.95)_inset] border border-black/[0.08] w-full max-w-lg overflow-hidden select-none animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Banner with Apple Pro Dark material */}
        <div className="p-7 bg-[#14151a] text-white text-center relative border-b border-white/10">
          <div className="w-13 h-13 rounded-2xl bg-white/10 border border-white/15 text-amber-400 mx-auto flex items-center justify-center shadow-lg mb-3">
            <Award className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-semibold text-white tracking-tight">Тренировка завершена!</h2>
          <div className="text-slate-400 text-xs mt-1 flex items-center justify-center gap-1.5 font-normal">
            <span>{lesson.title}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="font-mono">{totalSegments} {totalSegments === 1 ? 'фраза' : totalSegments < 5 ? 'фразы' : 'фраз'}</span>
          </div>
        </div>

        {/* Stats Grid */}
        <div className="p-6">
          <div className="grid grid-cols-3 gap-3 text-center pb-6 border-b border-black/[0.06]">
            <div className="p-3.5 bg-black/[0.025] rounded-2xl border border-black/[0.05]">
              <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight">
                {avgAccuracy}%
              </div>
              <div className="text-xs text-slate-400 mt-0.5 font-normal">Точность</div>
            </div>

            <div className="p-3.5 bg-black/[0.025] rounded-2xl border border-black/[0.05]">
              <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight">
                {totalReplays}
              </div>
              <div className="text-xs text-slate-400 mt-0.5 font-normal">Повторов</div>
            </div>

            <div className="p-3.5 bg-black/[0.025] rounded-2xl border border-black/[0.05]">
              <div className="text-2xl font-semibold text-slate-900 font-mono tabular-nums tracking-tight">
                {totalHints}
              </div>
              <div className="text-xs text-slate-400 mt-0.5 font-normal">Подсказок</div>
            </div>
          </div>

          {/* Difficult words review */}
          {challengingWords.length > 0 && (
            <div className="mt-5">
              <div className="text-xs font-semibold text-slate-800 mb-2.5 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                <span>Слова для закрепления ({challengingWords.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {challengingWords.slice(0, 12).map((word, i) => (
                  <span 
                    key={i}
                    className="px-2.5 py-1 bg-black/[0.035] text-slate-800 border border-black/[0.06] rounded-lg text-xs font-medium"
                  >
                    {word}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Continuous review option */}
          <div className="mt-6 pt-4 border-t border-black/[0.06] flex items-center justify-between text-xs text-slate-600">
            <span>Закрепить материал просмотром видео без пауз:</span>
            <button
              onClick={() => {
                onPlayFullContinuous();
                onClose();
              }}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Смотреть целиком</span>
            </button>
          </div>
        </div>

        {/* Footer buttons */}
        <div className="px-6 py-4 bg-black/[0.02] border-t border-black/[0.06] flex items-center justify-between gap-3">
          <button
            onClick={() => {
              onRestartLesson();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-slate-700 hover:text-slate-950 bg-black/[0.04] hover:bg-black/[0.07] rounded-xl transition-all cursor-pointer active:scale-[0.98]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Пройти заново</span>
          </button>

          <button
            onClick={() => {
              onNextLesson();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium text-white bg-slate-900 hover:bg-black rounded-xl transition-all cursor-pointer shadow-2xs active:scale-[0.98]"
          >
            <span>Следующая серия</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
