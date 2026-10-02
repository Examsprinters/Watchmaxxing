import React from 'react';
import { 
  Headphones, 
  Settings, 
  Keyboard, 
  UploadCloud, 
  Tv, 
  ChevronLeft, 
  ChevronRight 
} from 'lucide-react';
import { Lesson } from '../types/dictation';

interface HeaderProps {
  currentLesson: Lesson;
  onOpenLessonPicker: () => void;
  onOpenCustomModal: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onBackToCatalog?: () => void;
  completedCount: number;
  totalCount: number;
  averageAccuracy: number;
  onNextEpisode?: () => void;
  onPrevEpisode?: () => void;
  hasNextEpisode?: boolean;
  hasPrevEpisode?: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentLesson,
  onOpenLessonPicker,
  onOpenCustomModal,
  onOpenSettings,
  onOpenShortcuts,
  onBackToCatalog,
  completedCount,
  totalCount,
  averageAccuracy,
  onNextEpisode,
  onPrevEpisode,
  hasNextEpisode,
  hasPrevEpisode,
}) => {
  const percentComplete = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <header className="border-b border-white/[0.08] bg-[#0c0d12]/90 backdrop-blur-2xl sticky top-14 sm:top-16 z-30 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
        {/* Brand & Active Lesson */}
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          {onBackToCatalog && (
            <button
              onClick={onBackToCatalog}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-stone-200 bg-white/[0.05] border border-white/[0.1] rounded-xl hover:bg-white/[0.1] hover:text-white transition-all shadow-xs"
              title="Вернуться к сериалам"
            >
              <ChevronLeft className="w-4 h-4 text-stone-400" />
              <span>Сериал</span>
            </button>
          )}

          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-blue-500/20 border border-blue-400/30 text-blue-400 flex items-center justify-center shrink-0">
              <Headphones className="w-4 h-4 text-blue-400 font-bold" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="text-xs text-white font-semibold truncate max-w-[150px] sm:max-w-xs md:max-w-md">
                  {currentLesson.title}
                </span>
              </div>
            </div>
          </div>

          {/* Series & Episode Selector Button */}
          <button
            onClick={onOpenLessonPicker}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/30 rounded-xl hover:bg-amber-500/25 transition-all shadow-xs shrink-0"
            title="Открыть список серий"
          >
            <Tv className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Серии</span>
          </button>

          {/* Previous / Next Episode Quick Buttons */}
          {(hasPrevEpisode || hasNextEpisode) && (
            <div className="hidden lg:flex items-center bg-white/[0.04] p-0.5 rounded-xl border border-white/[0.08] text-xs font-medium">
              <button
                onClick={onPrevEpisode}
                disabled={!hasPrevEpisode}
                className="px-2 py-1 rounded-lg text-stone-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center gap-0.5"
                title="Предыдущая серия"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Пред.</span>
              </button>
              <button
                onClick={onNextEpisode}
                disabled={!hasNextEpisode}
                className="px-2 py-1 rounded-lg text-stone-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:hover:bg-transparent transition-colors flex items-center gap-0.5"
                title="Следующая серия"
              >
                <span>След.</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Middle: Progress stats */}
        <div className="hidden xl:flex items-center gap-6 text-xs text-stone-400">
          <div className="flex items-center gap-3">
            <span className="text-stone-400">Прогресс серии</span>
            <div className="w-28 h-2 bg-white/[0.08] rounded-full overflow-hidden">
              <div 
                className="h-full bg-emerald-500 transition-all duration-300 rounded-full"
                style={{ width: `${percentComplete}%` }}
              />
            </div>
            <span className="font-mono tabular-nums font-semibold text-white">
              {completedCount}/{totalCount} ({percentComplete}%)
            </span>
          </div>

          {completedCount > 0 && (
            <div className="flex items-center gap-1.5 text-stone-300">
              <span className="text-stone-400">·</span>
              <span>Точность:</span>
              <span className={`font-mono tabular-nums font-bold ${averageAccuracy >= 85 ? 'text-emerald-400' : 'text-amber-400'}`}>
                {averageAccuracy}%
              </span>
            </div>
          )}
        </div>

        {/* Right Action Tools */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={onOpenShortcuts}
            className="p-2 text-stone-400 hover:text-white hover:bg-white/[0.06] rounded-xl transition-colors border border-transparent hover:border-white/[0.08]"
            title="Горячие клавиши"
            aria-label="Горячие клавиши"
          >
            <Keyboard className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenSettings}
            className="p-2 text-stone-400 hover:text-white hover:bg-white/[0.06] rounded-xl transition-colors border border-transparent hover:border-white/[0.08]"
            title="Настройки практики"
            aria-label="Настройки"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
