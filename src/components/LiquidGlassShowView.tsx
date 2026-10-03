import React, { useState, useMemo, useEffect } from 'react';
import { 
  ArrowLeft, 
  Play, 
  Check, 
  Edit3, 
  Trash2, 
  Upload
} from 'lucide-react';
import { Series, Lesson } from '../types/dictation';

interface LiquidGlassShowViewProps {
  series: Series;
  onBackToCatalog: () => void;
  onSelectEpisode: (lesson: Lesson) => void;
  onEditEpisode: (lesson: Lesson) => void;
  onDeleteSeries?: (series: Series) => void;
  activeLessonId?: string;
  userProgress?: Record<string, { completedCount: number; totalCount: number; lastSegmentIndex?: number }>;
}

export const LiquidGlassShowView: React.FC<LiquidGlassShowViewProps> = ({
  series,
  onBackToCatalog,
  onSelectEpisode,
  onEditEpisode,
  onDeleteSeries,
  activeLessonId,
  userProgress = {},
}) => {
  const isYouTube = series.episodes.some(e => e.isYouTube || !!e.youtubeId) || 
    series.id.startsWith('series-yt-') || 
    series.category === 'YouTube video' || 
    series.posterBadge === 'YouTube video' ||
    series.posterBadge === 'youtube video' ||
    series.country === 'YouTube';
  const isMovie = !isYouTube && series.mediaType === 'movie';

  // Collect all available seasons
  const availableSeasons = useMemo(() => {
    const seasonsSet = new Set<number>([1]);
    if (series.totalSeasons && series.totalSeasons > 1) {
      for (let i = 1; i <= series.totalSeasons; i++) {
        seasonsSet.add(i);
      }
    }
    series.episodes.forEach(ep => {
      if (ep.seasonNumber && ep.seasonNumber > 0) {
        seasonsSet.add(ep.seasonNumber);
      }
    });
    return Array.from(seasonsSet).sort((a, b) => a - b);
  }, [series.episodes, series.totalSeasons]);

  // Determine active playing episode's season if available
  const activeEpisode = series.episodes.find(e => e.id === activeLessonId);
  const initialSeason = activeEpisode?.seasonNumber || 1;
  const [selectedSeason, setSelectedSeason] = useState<number>(initialSeason);

  // Sync selectedSeason if activeEpisode changes or if selectedSeason is invalid
  useEffect(() => {
    if (activeEpisode?.seasonNumber && availableSeasons.includes(activeEpisode.seasonNumber)) {
      setSelectedSeason(activeEpisode.seasonNumber);
    }
  }, [activeEpisode?.seasonNumber]);

  useEffect(() => {
    if (!availableSeasons.includes(selectedSeason)) {
      setSelectedSeason(availableSeasons[0] || 1);
    }
  }, [availableSeasons, selectedSeason]);

  // Episodes for current season
  const currentSeasonEpisodes = useMemo(() => {
    if (isMovie) return series.episodes;
    return series.episodes.filter(ep => (ep.seasonNumber || 1) === selectedSeason);
  }, [series.episodes, selectedSeason, isMovie]);

  return (
    <div className="min-h-[calc(100vh-4rem)] relative overflow-hidden bg-transparent text-slate-900 pb-20">
      <div className="max-w-[1020px] mx-auto px-4 sm:px-6 pt-6 relative z-10">
        
        {/* Apple Back Button */}
        <div className="mb-5">
          <button
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/80 hover:bg-white text-slate-700 hover:text-slate-950 border border-black/[0.06] shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:shadow-xs transition-all cursor-pointer text-xs font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Все видео и сериалы</span>
          </button>
        </div>

        {/* Hero Show Card (Apple Liquid Glass) */}
        <div className="bg-white/80 backdrop-blur-2xl rounded-[32px] p-5 sm:p-7 shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_10px_30px_rgba(0,0,0,0.03)] border border-black/[0.06] mb-6 flex flex-col sm:flex-row items-center sm:items-start gap-6">
          {/* Poster */}
          <div className="relative w-36 sm:w-44 aspect-[2/3] shrink-0 rounded-2xl overflow-hidden bg-slate-100 shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
            <img
              src={series.posterUrl}
              alt={series.title}
              referrerPolicy="no-referrer"
              onError={(e) => {
                const target = e.currentTarget;
                if (!target.dataset.triedProxy && series.posterUrl?.startsWith('http')) {
                  target.dataset.triedProxy = 'true';
                  target.src = `https://wsrv.nl/?url=${encodeURIComponent(series.posterUrl)}&w=400&fit=cover`;
                }
              }}
              className="w-full h-full object-cover"
            />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-3">
              <h1 className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight leading-tight">
                {series.title}
              </h1>

              {/* Action buttons: Delete */}
              <div className="flex items-center gap-1.5 shrink-0">
                {onDeleteSeries && (
                  <button
                    onClick={() => onDeleteSeries(series)}
                    className="p-2.5 rounded-2xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer border border-transparent hover:border-rose-100"
                    title={isYouTube ? 'Удалить видео' : (isMovie ? 'Удалить фильм' : 'Удалить сериал')}
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>

            {/* Zero-Pill Typography Metadata */}
            {isYouTube ? (
              <div className="flex items-center gap-2 text-xs text-slate-500 font-normal mt-2 flex-wrap">
                <span className="text-slate-700 font-medium lowercase">youtube video</span>
                {series.episodes[0]?.durationSeconds ? (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-mono">{Math.floor(series.episodes[0].durationSeconds / 60)} мин</span>
                  </>
                ) : null}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-500 font-normal mt-2 flex-wrap">
                <span>
                  {isMovie 
                    ? (series.year ? `${series.year}` : 'Фильм')
                    : `${availableSeasons.length > 1 ? `${availableSeasons.length} ${availableSeasons.length < 5 ? 'сезона' : 'сезонов'}` : 'Сезон 1'} · ${series.episodes.length} ${series.episodes.length === 1 ? 'серия' : series.episodes.length < 5 ? 'серии' : 'серий'}${series.year ? ` · ${series.year}` : ''}`
                  }
                </span>
                {series.rating && series.rating !== '—' && series.rating !== 'YT' && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className="font-semibold text-amber-500">★ {series.rating}</span>
                  </>
                )}
                {series.level && series.level !== 'Любой' && (
                  <>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span>Уровень: {series.level}</span>
                  </>
                )}
              </div>
            )}

            {/* Genres / Tags as subtle unboxed text (only for movies/series, never duplicate youtube video) */}
            {!isYouTube && series.genres && series.genres.filter(g => g.toLowerCase() !== 'youtube video').length > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-slate-400 mt-2 flex-wrap">
                {series.genres.filter(g => g.toLowerCase() !== 'youtube video').slice(0, 4).map((g, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && <span aria-hidden="true" className="text-slate-300">/</span>}
                    <span>{g}</span>
                  </React.Fragment>
                ))}
              </div>
            )}

            {/* Description */}
            {series.description && series.description.trim() !== series.title.trim() && (
              <p className="text-sm text-slate-600 leading-relaxed mt-4 line-clamp-3 font-normal">
                {series.description}
              </p>
            )}
          </div>
        </div>

        {/* Seasons Segmented Control (Apple HIG) */}
        {!isMovie && availableSeasons.length > 1 && (
          <div className="flex items-center justify-between gap-3 mb-5 p-1 bg-black/[0.04] rounded-2xl border border-black/[0.04]">
            <div className="flex items-center gap-1 flex-wrap">
              {availableSeasons.map((sNum) => {
                const isSelected = sNum === selectedSeason;
                const count = series.episodes.filter(e => (e.seasonNumber || 1) === sNum).length;
                return (
                  <button
                    key={sNum}
                    type="button"
                    onClick={() => setSelectedSeason(sNum)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Сезон {sNum}</span>
                    {count > 0 && (
                      <span className={`text-[11px] font-mono ${isSelected ? 'text-slate-400' : 'text-slate-400'}`}>
                        ({count})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="text-xs text-slate-400 font-normal pr-3 hidden sm:block">
              {currentSeasonEpisodes.length} {currentSeasonEpisodes.length === 1 ? 'серия' : currentSeasonEpisodes.length > 1 && currentSeasonEpisodes.length < 5 ? 'серии' : 'серий'}
            </div>
          </div>
        )}

        {/* Episode List Rows */}
        <div className="space-y-2.5">
          {currentSeasonEpisodes.map((ep, idx) => {
            const epIndex = ep.episodeNumber || idx + 1;
            const isSelected = ep.id === activeLessonId;
            const prog = userProgress[ep.id];
            const isCompleted = prog && prog.totalCount > 0 && prog.completedCount >= prog.totalCount;
            const isStarted = prog && prog.completedCount > 0 && !isCompleted;
            const needsMedia = !ep.videoUrl || !ep.segments || ep.segments.length === 0;

            return (
              <div
                key={ep.id}
                onClick={() => onSelectEpisode(ep)}
                className={`group bg-white/80 backdrop-blur-xl rounded-2xl p-3.5 sm:p-4 border transition-all duration-200 cursor-pointer flex items-center justify-between gap-4 shadow-[0_1px_0_rgba(255,255,255,0.9)_inset,0_2px_8px_rgba(0,0,0,0.02)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.04)] hover:-translate-y-0.5 active:scale-[0.99] ${
                  isSelected
                    ? 'border-blue-500/80 ring-2 ring-blue-500/15'
                    : 'border-black/[0.06] hover:border-black/[0.12]'
                }`}
              >
                {/* Left: Thumbnail & Episode Number */}
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative w-18 sm:w-22 aspect-video rounded-xl overflow-hidden bg-slate-100 shrink-0 shadow-2xs">
                    <img
                      src={ep.thumbnailUrl || series.posterUrl}
                      alt={ep.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out"
                    />
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play className="w-4 h-4 text-white fill-current" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-slate-400 font-medium">
                        {isMovie ? 'Фильм' : `Серия ${epIndex}`}
                      </span>
                      {needsMedia && (
                        <span className="text-[11px] text-amber-600 font-medium">
                          · Требуются медиа
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm sm:text-base font-semibold text-slate-900 truncate group-hover:text-blue-600 transition-colors mt-0.5">
                      {ep.title}
                    </h4>
                    {ep.description && (
                      <p className="text-xs text-slate-400 line-clamp-1 mt-0.5 font-normal">
                        {ep.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: Duration, Edit & Action Button */}
                <div className="flex items-center gap-2.5 shrink-0">
                  {!needsMedia && ep.durationSeconds > 0 && (
                    <span className="text-xs text-slate-400 font-mono hidden sm:inline mr-1">
                      {Math.floor(ep.durationSeconds / 60)} мин
                    </span>
                  )}

                  {/* Edit action */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditEpisode(ep);
                    }}
                    className="p-2 rounded-xl text-slate-300 hover:text-slate-700 hover:bg-black/[0.04] transition-colors cursor-pointer"
                    title="Настроить видео и субтитры"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectEpisode(ep);
                    }}
                    className={`px-3.5 py-1.5 rounded-xl font-medium text-xs flex items-center gap-1.5 transition-all cursor-pointer ${
                      needsMedia
                        ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-xs'
                        : isCompleted
                        ? 'bg-black/[0.05] hover:bg-black/[0.08] text-slate-800'
                        : isStarted || isSelected
                        ? 'bg-slate-900 hover:bg-black text-white shadow-xs'
                        : 'bg-black/[0.05] hover:bg-slate-900 hover:text-white text-slate-800'
                    }`}
                  >
                    {needsMedia ? (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        <span>Настроить</span>
                      </>
                    ) : isCompleted ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.5] text-emerald-600" />
                        <span>Повторить</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" />
                        <span>{isStarted ? 'Продолжить' : 'Смотреть'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
