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
  const isMovie = series.mediaType === 'movie';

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
    <div className="min-h-[calc(100vh-4rem)] relative overflow-hidden bg-transparent text-slate-800 pb-20">
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 pt-6 relative z-10">
        
        {/* Top Back button */}
        <div className="mb-5">
          <button
            onClick={onBackToCatalog}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/80 hover:bg-white text-slate-600 hover:text-slate-900 border border-slate-200/80 shadow-2xs hover:shadow-xs transition-all cursor-pointer text-xs font-semibold"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Все сериалы и фильмы</span>
          </button>
        </div>

        {/* Show Hero Card */}
        <div className="bg-white rounded-[32px] p-5 sm:p-7 shadow-[0_4px_25px_rgba(0,0,0,0.04)] border border-slate-100/90 mb-6 flex flex-col sm:flex-row items-center sm:items-start gap-6">
          {/* Big Poster */}
          <div className="relative w-36 sm:w-44 aspect-[2/3] shrink-0 rounded-2xl overflow-hidden bg-slate-100 shadow-md">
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
            <div className="flex items-center justify-between gap-3">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight truncate">
                {series.title}
              </h1>

              {/* Action buttons: Only Delete icon */}
              <div className="flex items-center gap-1.5 shrink-0">
                {onDeleteSeries && (
                  <button
                    onClick={() => onDeleteSeries(series)}
                    className="p-2.5 rounded-2xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer border border-transparent hover:border-rose-100"
                    title={isMovie ? 'Удалить фильм' : 'Удалить сериал'}
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-400 font-medium mt-1">
              {isMovie 
                ? (series.year ? `${series.year}` : 'Фильм')
                : `${availableSeasons.length > 1 ? `${availableSeasons.length} ${availableSeasons.length < 5 ? 'сезона' : 'сезонов'}` : 'Сезон 1'} · ${series.episodes.length} ${series.episodes.length === 1 ? 'серия' : series.episodes.length < 5 ? 'серии' : 'серий'}${series.year ? ` · ${series.year}` : ''}`
              }
              {series.rating && series.rating !== '—' ? ` · ★ ${series.rating}` : ''}
            </p>

            {/* Badges / Genres */}
            <div className="flex items-center gap-2 mt-3 flex-wrap">
              <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold">
                {isMovie ? 'Фильм' : 'Сериал'}
              </span>
              {series.genres.slice(0, 3).map((g, idx) => (
                <span key={idx} className="px-3 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-medium">
                  {g}
                </span>
              ))}
              {series.level && (
                <span className="px-3 py-1 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">
                  Уровень: {series.level}
                </span>
              )}
            </div>

            {/* Description */}
            {series.description && (
              <p className="text-sm text-slate-600 leading-relaxed mt-4 line-clamp-3">
                {series.description}
              </p>
            )}
          </div>
        </div>

        {/* Seasons Bar above the first episode (only for TV series) */}
        {!isMovie && (
          <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-200/60">
            <div className="flex items-center gap-2 flex-wrap">
              {availableSeasons.map((sNum) => {
                const isSelected = sNum === selectedSeason;
                const count = series.episodes.filter(e => (e.seasonNumber || 1) === sNum).length;
                return (
                  <button
                    key={sNum}
                    type="button"
                    onClick={() => setSelectedSeason(sNum)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25'
                        : 'bg-white hover:bg-slate-50 text-slate-600 border border-slate-200/70'
                    }`}
                  >
                    <span>Сезон {sNum}</span>
                    {count > 0 && (
                      <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                        isSelected ? 'bg-white/20 text-white font-bold' : 'bg-slate-100 text-slate-400'
                      }`}>
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="text-xs text-slate-400 font-medium hidden sm:block">
              {currentSeasonEpisodes.length} {currentSeasonEpisodes.length === 1 ? 'серия' : currentSeasonEpisodes.length > 1 && currentSeasonEpisodes.length < 5 ? 'серии' : 'серий'}
            </div>
          </div>
        )}

        {/* Episode List */}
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
                className={`group bg-white rounded-2xl p-3.5 sm:p-4 border transition-all duration-200 cursor-pointer flex items-center justify-between gap-4 ${
                  isSelected
                    ? 'border-blue-500 ring-2 ring-blue-500/15 shadow-sm'
                    : 'border-slate-100 hover:border-slate-200 shadow-2xs hover:shadow-sm'
                }`}
              >
                {/* Left: Thumbnail & Episode Number */}
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="relative w-16 sm:w-20 aspect-video rounded-xl overflow-hidden bg-slate-100 shrink-0">
                    <img
                      src={ep.thumbnailUrl || series.posterUrl}
                      alt={ep.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <div className="absolute inset-0 bg-black/20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Play className="w-5 h-5 text-white fill-current" />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-slate-400">
                        {isMovie ? 'Фильм' : `Серия ${epIndex}`}
                      </span>
                      {needsMedia && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/60 text-amber-700 text-[10px] font-bold">
                          Требуются медиа
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm sm:text-base font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors mt-0.5">
                      {ep.title}
                    </h4>
                    {ep.description && (
                      <p className="text-xs text-slate-400 line-clamp-1 mt-0.5">
                        {ep.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Right: Duration, Edit & Action Button */}
                <div className="flex items-center gap-2.5 shrink-0">
                  {!needsMedia && (
                    <span className="text-xs text-slate-400 font-mono hidden sm:inline mr-1">
                      {Math.floor(ep.durationSeconds / 60)} мин
                    </span>
                  )}

                  {/* Edit video link / episode button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditEpisode(ep);
                    }}
                    className="p-2 rounded-xl text-slate-300 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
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
                    className={`px-3.5 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer ${
                      needsMedia
                        ? 'bg-amber-500 hover:bg-amber-600 text-white shadow-xs shadow-amber-500/20'
                        : isCompleted
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        : isStarted || isSelected
                        ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/25 hover:bg-blue-500'
                        : 'bg-slate-100 hover:bg-blue-600 hover:text-white text-slate-700'
                    }`}
                  >
                    {needsMedia ? (
                      <>
                        <Upload className="w-3.5 h-3.5" />
                        <span>Настроить</span>
                      </>
                    ) : isCompleted ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>Повторить</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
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
