import React, { useRef } from 'react';
import { 
  Play, 
  Check, 
  Plus, 
  Trash2, 
  RotateCcw, 
  Headphones,
  ArrowRight,
  Send,
  Youtube
} from 'lucide-react';
import { Series, Lesson } from '../types/dictation';

interface ShowsCatalogProps {
  seriesList: Series[];
  onSelectSeries: (series: Series) => void;
  onSelectLesson?: (lesson: Lesson) => void;
  onDeleteSeries?: (series: Series) => void;
  onResetDefaultSeries?: () => void;
  onOpenAddVideoModal?: () => void;
  activeLessonId?: string;
  userProgress?: Record<string, { completedCount: number; totalCount: number; lastSegmentIndex?: number }>;
  onOpenLocalVideoFiles?: (videoFile: File, subtitleFile?: File, ruSubtitleFile?: File) => void;
}

export const ShowsCatalog: React.FC<ShowsCatalogProps> = ({
  seriesList,
  onSelectSeries,
  onDeleteSeries,
  onResetDefaultSeries,
  onOpenAddVideoModal,
  activeLessonId,
  userProgress = {},
  onOpenLocalVideoFiles,
}) => {
  const quickVideoInputRef = useRef<HTMLInputElement>(null);

  const handleQuickFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    let videoFile: File | null = null;
    let subFile: File | null = null;
    let ruSubFile: File | null = null;

    Array.from(files).forEach((f) => {
      const name = f.name.toLowerCase();
      if (name.endsWith('.mp4') || name.endsWith('.webm') || name.endsWith('.mkv') || name.endsWith('.mov') || name.endsWith('.avi')) {
        videoFile = f;
      } else if (name.includes('ru') || name.includes('rus') || name.includes('russian')) {
        ruSubFile = f;
      } else if (name.endsWith('.srt') || name.endsWith('.vtt') || name.endsWith('.txt')) {
        subFile = f;
      }
    });

    if (videoFile && onOpenLocalVideoFiles) {
      onOpenLocalVideoFiles(videoFile, subFile || undefined, ruSubFile || undefined);
    }
    e.target.value = '';
  };

  return (
    <div className="flex-1 w-full bg-transparent text-slate-800 min-h-[calc(100vh-4rem)] relative pb-20">
      <input
        ref={quickVideoInputRef}
        type="file"
        multiple
        accept="video/*,.mkv,.mp4,.webm,.mov,.avi,.srt,.vtt,.txt"
        onChange={handleQuickFileSelect}
        className="hidden"
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-8 pt-6 sm:pt-8 relative z-10">
        
        {/* Hero Intro Card */}
        <div className="bg-white rounded-[32px] p-6 sm:p-8 shadow-[0_4px_25px_rgba(0,0,0,0.03)] border border-slate-100 flex flex-col sm:flex-row items-center sm:items-center gap-5 sm:gap-7 mb-8 sm:mb-10 relative overflow-hidden">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-amber-100 text-amber-500 flex items-center justify-center shrink-0 shadow-xs">
            <Headphones className="w-8 h-8 sm:w-9 sm:h-9 fill-amber-500/20" />
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left">
            <p className="text-sm sm:text-base text-slate-700 font-normal leading-relaxed max-w-3xl">
              Меня зовут Илья Ленских. Вот тут мой запретграм{' '}
              <a
                href="https://instagram.com/ilia.lenskikh"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-blue-600 hover:text-blue-700 underline underline-offset-2 transition-colors inline-flex items-center gap-0.5"
              >
                @ilia.lenskikh
              </a>
              , а на сайте вы можете потренировать понимание на слух. По сути это плеер, где вы сами добавляете видео для работы. В общем — пробуйте. Это работает, но нужно приложить усилия.
            </p>
          </div>
        </div>

        {/* Section Header: «Мои видео» (without top add button) */}
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              Мои видео
            </h2>
            {seriesList.length > 0 && (
              <span className="text-xs text-slate-400 font-normal">
                {seriesList.length} {seriesList.length === 1 ? 'видео/сериал' : seriesList.length < 5 ? 'видео/сериала' : 'видео/сериалов'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {onResetDefaultSeries && (
              <button
                onClick={onResetDefaultSeries}
                className="text-[11px] text-slate-400 hover:text-slate-600 transition-colors flex items-center gap-1 cursor-pointer ml-1"
                title="Восстановить исходные сериалы, если они были удалены"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Сбросить</span>
              </button>
            )}
          </div>
        </div>

        {/* 3 Series per row Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 w-full">
          {seriesList.map((series) => {
            const isPlayingThis = series.episodes.some(e => e.id === activeLessonId);

            // Compute series overall completion
            const completedEpisodesCount = series.episodes.filter(ep => {
              const prog = userProgress[ep.id];
              return prog && prog.totalCount > 0 && prog.completedCount >= prog.totalCount;
            }).length;

            const isAllCompleted = series.episodes.length > 0 && completedEpisodesCount === series.episodes.length;

            return (
              <div
                key={series.id}
                onClick={() => onSelectSeries(series)}
                className="group relative bg-white rounded-[28px] p-4 sm:p-4.5 shadow-[0_4px_20px_rgba(0,0,0,0.03)] hover:shadow-[0_12px_35px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 border border-slate-100/90 transition-all duration-300 cursor-pointer flex gap-4 items-center"
              >
                {/* Poster */}
                <div className="relative w-22 sm:w-26 aspect-[2/3] shrink-0 rounded-2xl overflow-hidden bg-slate-100 shadow-sm">
                  <img
                    src={series.posterUrl}
                    alt={series.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  
                  {series.rating && series.rating !== '—' && (
                    <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-lg bg-black/60 backdrop-blur-md text-[10px] sm:text-[11px] font-bold text-amber-400 flex items-center gap-1 shadow-sm">
                      <span>★</span>
                      <span>{series.rating}</span>
                    </div>
                  )}
                </div>

                {/* Series Details */}
                <div className="flex-1 min-w-0 flex flex-col justify-between self-stretch py-0.5">
                  <div>
                    <div className="flex items-start justify-between gap-1 relative">
                      <h3 className="text-base font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                        {series.title}
                      </h3>

                      {/* Delete icon */}
                      {onDeleteSeries && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteSeries(series);
                          }}
                          className="p-1.5 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Удалить"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <p className="text-xs text-slate-400 font-medium mt-0.5">
                      {series.year} · {series.mediaType === 'movie' ? 'Фильм' : 'Сериал'}
                    </p>

                    {/* Metadata Badges */}
                    <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                        {series.episodes.length} {series.episodes.length === 1 ? 'серия' : series.episodes.length < 5 ? 'серии' : 'серий'}
                      </span>

                      {isAllCompleted ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-600 text-[11px] font-semibold">
                          <Check className="w-3 h-3 stroke-[2.5]" />
                          <span>Просмотрено</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-600 text-[11px] font-semibold">
                          В процессе
                        </span>
                      )}

                      {isPlayingThis && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-600 text-[11px] font-semibold">
                          Играет
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Play Action Link */}
                  <div className="mt-3.5 flex items-center gap-1 text-xs font-bold text-amber-500 group-hover:text-amber-600 transition-colors">
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Продолжить</span>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Bottom Card 1: «Распознать речь с YouTube» */}
          {onOpenAddVideoModal && (
            <div
              onClick={onOpenAddVideoModal}
              className="group bg-white rounded-[28px] p-6 sm:p-7 flex flex-col items-center justify-center text-center shadow-[0_4px_20px_rgba(0,0,0,0.03)] hover:shadow-[0_12px_35px_rgba(0,0,0,0.06)] hover:-translate-y-0.5 border border-slate-100 transition-all duration-300 cursor-pointer min-h-[170px]"
            >
              <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center group-hover:scale-105 group-hover:bg-red-600 group-hover:text-white transition-all mb-3 shadow-xs">
                <Youtube className="w-6 h-6 fill-current" />
              </div>
              <span className="text-sm font-bold text-slate-900 group-hover:text-red-600 transition-colors">
                Добавить видео из YouTube
              </span>
              <span className="text-xs text-slate-400 mt-1 max-w-[210px] leading-relaxed">
                Вставьте ссылку — мгновенное извлечение таймкод-субтитров для тренировки
              </span>
            </div>
          )}

          {/* Bottom Card 2: «Хочешь заниматься лично?» - Fully clickable standout patterned banner to Telegram */}
          <a
            href="https://t.me/ilialenskikh"
            target="_blank"
            rel="noopener noreferrer"
            className="group relative rounded-[28px] p-6 sm:p-7.5 shadow-[0_10px_35px_rgba(15,23,42,0.14)] hover:shadow-[0_20px_50px_rgba(37,99,235,0.25)] border border-slate-700/50 bg-gradient-to-br from-[#0f172a] via-[#1e293b] to-[#0f172a] text-white flex flex-col sm:flex-row items-center justify-between gap-6 relative overflow-hidden min-h-[170px] lg:col-span-2 cursor-pointer transition-all duration-300 hover:-translate-y-1 block"
          >
            {/* Geometric Decorative SVG Pattern */}
            <div className="absolute inset-0 opacity-[0.14] pointer-events-none overflow-hidden">
              <svg className="w-full h-full" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <pattern id="card-pattern" width="32" height="32" patternUnits="userSpaceOnUse">
                    <circle cx="2" cy="2" r="1.5" fill="#38bdf8" />
                    <circle cx="18" cy="18" r="1.5" fill="#f59e0b" />
                    <path d="M0 16h32M16 0v32" stroke="#64748b" strokeWidth="0.5" strokeDasharray="3 3" />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#card-pattern)" />
              </svg>
            </div>

            {/* Glowing Accent Orbs */}
            <div className="absolute -top-10 -right-10 w-44 h-44 bg-sky-500/20 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform duration-500" />
            <div className="absolute -bottom-10 -left-10 w-44 h-44 bg-amber-500/15 rounded-full blur-2xl pointer-events-none group-hover:scale-125 transition-transform duration-500" />

            {/* Left Content */}
            <div className="relative z-10 flex-1 min-w-0 text-center sm:text-left">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300 text-xs font-semibold mb-2.5 shadow-xs">
                <Send className="w-3.5 h-3.5 text-sky-400" />
                <span>Telegram @ilialenskikh</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse ml-0.5" />
              </div>

              <h3 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-snug group-hover:text-amber-300 transition-colors">
                Хочешь заниматься лично?
              </h3>

              <p className="text-xs sm:text-sm text-slate-300 font-normal mt-1 max-w-lg leading-relaxed">
                Занимаюсь с подростками и взрослыми. Учимся говорить. Могу подготовить к экзаменам.
              </p>
            </div>

            {/* Right Standout Action */}
            <div className="relative z-10 shrink-0">
              <div className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-300 group-hover:from-amber-300 group-hover:to-amber-200 text-slate-950 font-extrabold text-xs sm:text-sm shadow-[0_6px_20px_rgba(251,191,36,0.3)] group-hover:shadow-[0_10px_28px_rgba(251,191,36,0.45)] group-hover:scale-105 transition-all duration-300">
                <span>Написать в Telegram</span>
                <ArrowRight className="w-4 h-4 stroke-[3] group-hover:translate-x-1 transition-transform" />
              </div>
            </div>
          </a>

        </div>

      </div>
    </div>
  );
};
