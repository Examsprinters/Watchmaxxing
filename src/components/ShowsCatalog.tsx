import React, { useRef } from 'react';
import { 
  Play, 
  Trash2, 
  RotateCcw, 
  Headphones, 
  ArrowRight, 
  Send, 
  Youtube,
  ChevronRight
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
    <div className="flex-1 w-full bg-transparent text-slate-900 min-h-[calc(100vh-4rem)] relative pb-20">
      <input
        ref={quickVideoInputRef}
        type="file"
        multiple
        accept="video/*,.mkv,.mp4,.webm,.mov,.avi,.srt,.vtt,.txt"
        onChange={handleQuickFileSelect}
        className="hidden"
      />

      <div className="max-w-[1360px] mx-auto px-4 sm:px-8 pt-6 sm:pt-8 relative z-10">
        
        {/* Apple HIG Hero Banner (Liquid Glass Material) */}
        <div className="bg-white/75 backdrop-blur-2xl rounded-[32px] p-6 sm:p-7 shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_8px_30px_rgba(0,0,0,0.03)] border border-black/[0.06] flex flex-col sm:flex-row items-center gap-5 sm:gap-6 mb-8 sm:mb-10 relative overflow-hidden">
          <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-black/[0.04] border border-black/[0.05] text-slate-800 flex items-center justify-center shrink-0 shadow-[0_1px_0_rgba(255,255,255,0.8)_inset]">
            <Headphones className="w-7 h-7 text-slate-800" />
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left">
            <p className="text-sm sm:text-[15px] text-slate-700 font-normal leading-relaxed max-w-3xl">
              Меня зовут Илья Ленских. Вот тут мой запретграм{' '}
              <a
                href="https://instagram.com/ilia.lenskikh"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-blue-600 hover:text-blue-700 underline underline-offset-2 transition-colors inline-flex items-center gap-0.5"
              >
                @ilia.lenskikh
              </a>
              , а на сайте вы можете потренировать понимание на слух. По сути это плеер, где вы сами добавляете видео для работы. В общем — пробуйте. Это работает, но нужно приложить усилия.
            </p>
          </div>
        </div>

        {/* Section Header */}
        <div className="mb-4 sm:mb-5 flex items-center justify-between">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">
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
                className="text-xs text-slate-400 hover:text-slate-700 transition-colors flex items-center gap-1 cursor-pointer ml-1"
                title="Восстановить исходные сериалы, если они были удалены"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Сбросить</span>
              </button>
            )}
          </div>
        </div>

        {/* Grid Cards (Apple Liquid Glass Squircle Cards) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 w-full">
          {seriesList.map((series) => {
            const isPlayingThis = series.episodes.some(e => e.id === activeLessonId);
            const isYouTube = series.episodes.some(e => e.isYouTube || !!e.youtubeId) || 
              series.id.startsWith('series-yt-') || 
              series.category === 'YouTube video' || 
              series.posterBadge === 'YouTube video' ||
              series.posterBadge === 'youtube video' ||
              series.country === 'YouTube';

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
                className="group relative bg-white/80 backdrop-blur-2xl rounded-[28px] p-4 sm:p-4.5 shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_4px_16px_rgba(0,0,0,0.02)] hover:shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_16px_36px_rgba(0,0,0,0.06)] hover:-translate-y-1 active:scale-[0.99] border border-black/[0.06] hover:border-black/[0.12] transition-all duration-200 cursor-pointer flex gap-4 items-center"
              >
                {/* Poster with Apple Squircle Geometry */}
                <div className="relative w-22 sm:w-26 aspect-[2/3] shrink-0 rounded-2xl overflow-hidden bg-slate-100 shadow-[0_1px_3px_rgba(0,0,0,0.08)]">
                  <img
                    src={series.posterUrl}
                    alt={series.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                  />
                  
                  {isYouTube && (
                    <div className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/65 backdrop-blur-md text-[9px] font-semibold text-white tracking-wider uppercase shadow-xs">
                      YouTube
                    </div>
                  )}

                  {!isYouTube && series.rating && series.rating !== '—' && series.rating !== 'YT' && (
                    <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-lg bg-black/60 backdrop-blur-md text-[10px] sm:text-[11px] font-semibold text-amber-400 flex items-center gap-1 shadow-sm">
                      <span>★</span>
                      <span>{series.rating}</span>
                    </div>
                  )}
                </div>

                {/* Card Details (Zero-Pill Typography) */}
                <div className="flex-1 min-w-0 flex flex-col justify-between self-stretch py-0.5">
                  <div>
                    <div className="flex items-start justify-between gap-1 relative">
                      <h3 className="text-base font-semibold text-slate-900 truncate tracking-tight group-hover:text-blue-600 transition-colors">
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
                          className="p-1 rounded-lg text-slate-300 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Удалить"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {/* Unboxed Metadata (Zero-Pill Discipline) */}
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 font-normal mt-1 flex-wrap">
                      {series.year && !isYouTube ? (
                        <>
                          <span>{series.year}</span>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                        </>
                      ) : null}
                      <span className={isYouTube ? "text-slate-700 font-medium lowercase" : ""}>
                        {isYouTube ? 'youtube video' : (series.mediaType === 'movie' ? 'Фильм' : `${series.episodes.length} ${series.episodes.length === 1 ? 'серия' : series.episodes.length < 5 ? 'серии' : 'серий'}`)}
                      </span>
                    </div>

                    {/* Status Indicators (Clean Apple Dots) */}
                    <div className="mt-3 flex items-center gap-2.5 text-xs">
                      {isAllCompleted ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-600 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>Просмотрено</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-blue-600 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                          <span>В процессе</span>
                        </span>
                      )}

                      {isPlayingThis && (
                        <span className="inline-flex items-center gap-1.5 text-amber-600 font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                          <span>Играет</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Play Action */}
                  <div className="mt-3 flex items-center gap-1.5 text-xs font-medium text-slate-700 group-hover:text-blue-600 transition-colors">
                    <Play className="w-3.5 h-3.5 fill-current text-slate-800 group-hover:text-blue-600 transition-colors" />
                    <span>Продолжить</span>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Bottom Card 1: Add Video from YouTube */}
          {onOpenAddVideoModal && (
            <div
              onClick={onOpenAddVideoModal}
              className="group bg-white/70 backdrop-blur-2xl rounded-[28px] p-6 sm:p-7 flex flex-col items-center justify-center text-center shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_4px_16px_rgba(0,0,0,0.02)] hover:shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_14px_30px_rgba(0,0,0,0.05)] hover:-translate-y-1 active:scale-[0.99] border border-black/[0.06] hover:border-black/[0.12] transition-all duration-200 cursor-pointer min-h-[170px]"
            >
              <div className="w-11 h-11 rounded-2xl bg-red-500/10 text-red-600 flex items-center justify-center group-hover:scale-105 group-hover:bg-red-600 group-hover:text-white transition-all duration-200 mb-3 shadow-2xs">
                <Youtube className="w-5 h-5 fill-current" />
              </div>
              <span className="text-sm font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                Добавить видео из YouTube
              </span>
              <span className="text-xs text-slate-400 mt-1 max-w-[220px] leading-relaxed font-normal">
                Вставьте ссылку на ролик для быстрого разбора на фразы
              </span>
            </div>
          )}

          {/* Bottom Card 2: Apple Pro Dark Liquid Glass Banner to Telegram */}
          <a
            href="https://t.me/ilialenskikh"
            target="_blank"
            rel="noopener noreferrer"
            className="group relative rounded-[28px] p-6 sm:p-7.5 bg-[#14151a] border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.2),0_1px_0_rgba(255,255,255,0.1)_inset] hover:shadow-[0_25px_60px_rgba(0,0,0,0.3)] text-white flex flex-col sm:flex-row items-center justify-between gap-6 relative overflow-hidden min-h-[170px] lg:col-span-2 cursor-pointer transition-all duration-200 hover:-translate-y-1 block"
          >
            {/* Subtle Specular Sheen */}
            <div className="absolute top-0 inset-x-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent" />

            {/* Left Content */}
            <div className="relative z-10 flex-1 min-w-0 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-2 text-xs text-slate-300 font-medium mb-2">
                <Send className="w-3.5 h-3.5 text-sky-400" />
                <span>Telegram @ilialenskikh</span>
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 ml-0.5" />
                <span className="text-[11px] text-slate-400 font-normal">· онлайн</span>
              </div>

              <h3 className="text-lg sm:text-xl font-semibold text-white tracking-tight leading-snug">
                Хочешь заниматься лично?
              </h3>

              <p className="text-xs sm:text-sm text-slate-400 font-normal mt-1 max-w-lg leading-relaxed">
                Занимаюсь с подростками и взрослыми. Учимся говорить. Могу подготовить к экзаменам.
              </p>
            </div>

            {/* Right Standout Action (Apple Action Button) */}
            <div className="relative z-10 shrink-0">
              <div className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white hover:bg-slate-100 text-slate-950 font-medium text-xs sm:text-sm shadow-sm transition-all duration-150">
                <span>Написать в Telegram</span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </div>
            </div>
          </a>

        </div>

      </div>
    </div>
  );
};
