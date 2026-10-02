import React, { useState } from 'react';
import { 
  X, 
  Play, 
  Clock, 
  Sparkles, 
  Tv, 
  CheckCircle2, 
  Film, 
  Star, 
  Layers, 
  FileText, 
  Volume2, 
  ShieldCheck, 
  Globe 
} from 'lucide-react';
import { Series, Lesson } from '../types/dictation';

interface SeriesDetailModalProps {
  series: Series | null;
  onClose: () => void;
  onSelectEpisode: (lesson: Lesson) => void;
  activeLessonId?: string;
  userProgress?: Record<string, { completedCount: number; totalCount: number }>;
}

export const SeriesDetailModal: React.FC<SeriesDetailModalProps> = ({
  series,
  onClose,
  onSelectEpisode,
  activeLessonId,
  userProgress = {},
}) => {
  const [selectedSeason, setSelectedSeason] = useState<number>(1);

  if (!series) return null;

  const episodes = series.episodes;
  const isPlayable = series.isAvailable && episodes.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div 
        className="bg-[#1f1f22] text-stone-100 rounded-2xl shadow-2xl border border-stone-800 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
      >
        {/* Top Header / Backdrop Banner */}
        <div className="relative p-6 sm:p-8 bg-gradient-to-b from-[#2a2a30] to-[#1f1f22] border-b border-stone-800 flex flex-col sm:flex-row gap-6 items-start">
          <button 
            onClick={onClose}
            className="absolute top-4 right-4 p-2 text-stone-400 hover:text-white bg-stone-800/80 hover:bg-stone-700 rounded-full transition-colors z-10"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Poster */}
          <div className="w-36 sm:w-44 shrink-0 aspect-[2/3] rounded-xl overflow-hidden shadow-2xl border border-stone-700/60 bg-stone-900 group">
            <img 
              src={series.posterUrl} 
              alt={series.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </div>

          {/* Series Meta Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-2">
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                {series.category}
              </span>
              <span className="text-xs font-medium px-2 py-0.5 rounded bg-stone-800 text-stone-300">
                {series.year}
              </span>
              <div className="flex items-center gap-1 text-xs font-semibold text-amber-400">
                <Star className="w-3.5 h-3.5 fill-current" />
                <span>{series.rating}</span>
              </div>
              <span className="text-xs text-stone-400">·</span>
              <span className="text-xs text-stone-300 flex items-center gap-1">
                <Globe className="w-3 h-3 text-stone-400" />
                {series.accent === 'British' ? 'Британский акцент 🇬🇧' : 'Американский акцент 🇺🇸'}
              </span>
              <span className="text-xs px-2 py-0.5 rounded bg-sky-950 text-sky-300 border border-sky-800 font-mono font-medium">
                {series.level}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight mb-1 font-serif">
              {series.title}
            </h1>

            {series.creator && (
              <p className="text-xs text-stone-400 mb-3">
                Создатель: <span className="text-stone-300 font-medium">{series.creator}</span>
              </p>
            )}

            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed line-clamp-3 mb-4">
              {series.description}
            </p>

            {/* Badges / Genres */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {series.genres?.map((g, idx) => (
                <span key={idx} className="text-[11px] px-2.5 py-0.5 rounded-md bg-stone-800 text-stone-300 border border-stone-700/60">
                  {g}
                </span>
              ))}
            </div>

            {/* Subtitle status alert */}
            {isPlayable && (
              <div className="mt-4 flex items-center gap-2 p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-800/60 text-emerald-300 text-xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Все серии синхронизированы с видео, оригинальным аудио и английскими субтитрами для тренировки слуха.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Season Selector Tabs */}
        <div className="px-6 py-3 bg-[#18181a] border-b border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedSeason(1)}
              className="px-4 py-1.5 rounded-lg text-xs font-bold bg-stone-800 text-amber-400 border border-amber-500/30 flex items-center gap-2 shadow-xs"
            >
              <span>Сезон 1</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-stone-900 text-stone-400">
                {episodes.length > 0 ? `${episodes.length} сер.` : `${series.totalEpisodes} сер.`}
              </span>
            </button>
          </div>

          <div className="text-xs text-stone-400">
            {isPlayable ? (
              <span className="text-emerald-400 font-medium">✓ Доступно для диктанта</span>
            ) : (
              <span className="text-stone-400">Ознакомительный каталог</span>
            )}
          </div>
        </div>

        {/* Episodes List */}
        <div className="p-6 overflow-y-auto flex-1 bg-[#1a1a1d] space-y-3">
          {isPlayable ? (
            episodes.map((ep, idx) => {
              const isSelected = ep.id === activeLessonId;
              const progress = userProgress[ep.id];
              const percent = progress && progress.totalCount > 0 
                ? Math.round((progress.completedCount / progress.totalCount) * 100) 
                : 0;

              return (
                <div
                  key={ep.id}
                  onClick={() => {
                    onSelectEpisode(ep);
                    onClose();
                  }}
                  className={`group p-4 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isSelected 
                      ? 'bg-amber-500/10 border-amber-500/70 shadow-lg ring-1 ring-amber-500/40' 
                      : 'bg-[#222226] border-stone-800 hover:border-stone-600 hover:bg-[#28282d]'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-4 min-w-0">
                    {/* Episode index pill */}
                    <div className="w-10 h-10 rounded-xl bg-stone-800 text-stone-300 group-hover:bg-amber-500 group-hover:text-stone-950 font-mono font-bold flex items-center justify-center shrink-0 transition-colors">
                      {idx + 1}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 mb-1 flex-wrap">
                        <span className="font-bold text-white text-sm group-hover:text-amber-400 transition-colors">
                          {ep.title}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-stone-950">
                            Сейчас играет
                          </span>
                        )}
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-stone-800 text-stone-400">
                          {ep.segments.length} фраз
                        </span>
                      </div>

                      <p className="text-xs text-stone-400 line-clamp-1">
                        {ep.description || `Серия ${idx + 1} сериала ${series.title}. Полная синхронизация звука и субтитров.`}
                      </p>
                    </div>
                  </div>

                  {/* Right side: Duration, Progress, Play button */}
                  <div className="flex items-center gap-4 shrink-0 sm:self-center">
                    <div className="text-right hidden sm:block">
                      <div className="flex items-center gap-1 text-xs text-stone-400 justify-end">
                        <Clock className="w-3 h-3" />
                        <span>{Math.floor(ep.durationSeconds / 60)} мин</span>
                      </div>
                      {progress && progress.completedCount > 0 && (
                        <p className="text-[11px] font-mono text-emerald-400 font-semibold mt-0.5">
                          {progress.completedCount}/{progress.totalCount} ({percent}%)
                        </p>
                      )}
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectEpisode(ep);
                        onClose();
                      }}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-md active:scale-95 whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>{progress && progress.completedCount > 0 ? 'Продолжить' : 'Тренировать'}</span>
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-8 text-center bg-stone-900/60 rounded-xl border border-stone-800">
              <Film className="w-12 h-12 text-stone-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-white mb-1">
                Серии для {series.title}
              </h3>
              <p className="text-xs text-stone-400 max-w-md mx-auto mb-4">
                Этот сериал представлен в каталоге Ororo.tv для изучения. Для интерактивной тренировки диктанта в нашей базе прямо сейчас полностью загружен 1-й сезон 
                <strong className="text-amber-400"> Ricky Gervais: Alley Cats </strong> 
                (все 6 серий) и <strong className="text-amber-400">The Gentlemen</strong>.
              </p>
              <p className="text-xs text-stone-500">
                Вы также можете загрузить любой скачанный эпизод этого сериала через кнопку «Свое видео / SRT».
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-[#18181a] border-t border-stone-800 flex items-center justify-between text-xs text-stone-400">
          <span>Поддерживается пословная проверка, повтор звука и умные подсказки</span>
          <button 
            onClick={onClose}
            className="px-4 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-300 rounded-lg transition-colors"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
};
