import React, { useState, useEffect } from 'react';
import { 
  X, 
  Save, 
  Search, 
  Loader2, 
  AlertCircle,
  Check,
  Trash2
} from 'lucide-react';
import { Lesson, Series } from '../types/dictation';
import { fetchImdbMetadata, ImdbMetadata, extractImdbId, getSafePosterUrl } from '../utils/imdbService';

interface EditEpisodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  episode: Lesson | null;
  series: Series | null;
  onSaveEpisode: (updatedEpisode: Lesson) => void;
  onSaveSeries?: (updatedSeries: Series) => void;
  onDeleteSeries?: (series: Series) => void;
}

export const EditEpisodeModal: React.FC<EditEpisodeModalProps> = ({
  isOpen,
  onClose,
  episode,
  series,
  onSaveEpisode,
  onSaveSeries,
  onDeleteSeries,
}) => {
  const [title, setTitle] = useState(episode?.title || '');
  const [videoUrl, setVideoUrl] = useState(episode?.videoUrl || '');
  const [seasonNumber, setSeasonNumber] = useState<number>(episode?.seasonNumber || 1);
  const [episodeNumber, setEpisodeNumber] = useState<number>(episode?.episodeNumber || 1);
  const [seriesTitle, setSeriesTitle] = useState(series?.title || '');
  const [posterUrl, setPosterUrl] = useState(series?.posterUrl || episode?.thumbnailUrl || '');
  const [year, setYear] = useState<number | string>(series?.year || new Date().getFullYear());
  const [rating, setRating] = useState<string>(series?.rating || '—');
  const [genres, setGenres] = useState<string[]>(series?.genres || []);
  const [description, setDescription] = useState<string>(series?.description || '');

  const [imdbUrl, setImdbUrl] = useState('');
  const [isLoadingImdb, setIsLoadingImdb] = useState(false);
  const [imdbData, setImdbData] = useState<ImdbMetadata | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (episode) {
      setTitle(episode.title || '');
      setVideoUrl(episode.videoUrl || '');
      setSeasonNumber(episode.seasonNumber || 1);
      setEpisodeNumber(episode.episodeNumber || 1);
    }
    if (series) {
      setSeriesTitle(series.title || '');
      setPosterUrl(series.posterUrl || '');
      setYear(series.year ?? new Date().getFullYear());
      setRating(series.rating || '—');
      setGenres(series.genres || []);
      setDescription(series.description || '');
    }
    setImdbUrl('');
    setImdbData(null);
    setError(null);
  }, [episode, series]);

  if (!isOpen || !episode) return null;

  const handleFetchImdb = async (urlToFetch?: string) => {
    const target = (urlToFetch || imdbUrl).trim();
    if (!target) return;

    setIsLoadingImdb(true);
    setError(null);

    try {
      const meta = await fetchImdbMetadata(target);
      setImdbData(meta);

      if (meta.title) setSeriesTitle(meta.title);
      if (meta.posterUrl) setPosterUrl(meta.posterUrl);
      if (meta.year) setYear(meta.year);
      if (meta.rating && meta.rating !== '—') setRating(meta.rating);
      if (meta.genres && meta.genres.length > 0) setGenres(meta.genres);
      if (meta.summary) setDescription(meta.summary);
    } catch (err: any) {
      setError(err.message || 'Не удалось найти данные на IMDb');
    } finally {
      setIsLoadingImdb(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setImdbUrl(val);
    const extracted = extractImdbId(val);
    if (extracted && extracted !== imdbData?.imdbId) {
      handleFetchImdb(val);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const finalPoster = getSafePosterUrl(posterUrl.trim());

    const updatedEp: Lesson = {
      ...episode,
      title: title.trim() || episode.title,
      videoUrl: videoUrl.trim() || episode.videoUrl,
      thumbnailUrl: finalPoster || episode.thumbnailUrl,
      seasonNumber: Number(seasonNumber) || 1,
      episodeNumber: Number(episodeNumber) || 1,
    };
    onSaveEpisode(updatedEp);

    if (series && onSaveSeries) {
      const updatedSeries: Series = {
        ...series,
        title: seriesTitle.trim() || series.title,
        originalTitle: imdbData?.title || series.originalTitle || seriesTitle.trim(),
        posterUrl: finalPoster || series.posterUrl,
        year: year || series.year,
        rating: rating || series.rating,
        genres: genres.length > 0 ? genres : series.genres,
        description: description.trim() || series.description,
        creator: imdbData?.creator || imdbData?.actors || series.creator,
        country: imdbData?.country || series.country,
      };
      onSaveSeries(updatedSeries);
    }

    onClose();
  };

  const activePoster = posterUrl || imdbData?.posterUrl || series?.posterUrl;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
      <div 
        className="w-full max-w-lg rounded-2xl bg-[#12141c] text-stone-100 shadow-2xl p-4 sm:p-5 relative animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Редактировать
            </h2>
            <p className="text-xs text-stone-400">
              {seriesTitle ? `${seriesTitle} · ` : ''}{title}
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mb-3 p-2 px-3 rounded-xl bg-rose-500/15 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          
          {/* IMDb autofill */}
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Ссылка на IMDb для автообновления данных"
              value={imdbUrl ?? ''}
              onChange={handleInputChange}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleFetchImdb();
                }
              }}
              className="flex-1 px-3 py-1.5 rounded-xl bg-white/[0.05] text-white placeholder-stone-500 text-xs focus:outline-none focus:bg-white/[0.08]"
            />
            <button
              type="button"
              onClick={() => handleFetchImdb()}
              disabled={isLoadingImdb || !imdbUrl.trim()}
              className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-stone-200 text-xs font-medium flex items-center gap-1 transition-all disabled:opacity-40 cursor-pointer shrink-0"
            >
              {isLoadingImdb ? <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" /> : <Search className="w-3.5 h-3.5 text-amber-400" />}
              <span>Обновить</span>
            </button>
          </div>

          {/* Titles row */}
          <div className="grid grid-cols-2 gap-2.5">
            {series && (
              <div>
                <label className="block text-[11px] font-medium text-stone-400 mb-1">
                  Название {series.mediaType === 'movie' ? 'фильма' : 'сериала'}
                </label>
                <input
                  type="text"
                  value={seriesTitle ?? ''}
                  onChange={(e) => setSeriesTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white/[0.05] text-white text-xs focus:outline-none focus:bg-white/[0.08]"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-stone-400 mb-1">
                Название {series?.mediaType === 'movie' ? 'видео' : 'серии'}
              </label>
              <input
                type="text"
                value={title ?? ''}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-white/[0.05] text-white text-xs focus:outline-none focus:bg-white/[0.08]"
              />
            </div>
          </div>

          {/* Video URL */}
          <div>
            <label className="block text-[11px] font-medium text-stone-400 mb-1">
              Ссылка на видео (.m3u8 / .mp4)
            </label>
            <input
              type="url"
              value={videoUrl ?? ''}
              onChange={(e) => setVideoUrl(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-white/[0.05] text-white text-xs font-mono focus:outline-none focus:bg-white/[0.08]"
            />
          </div>

          {/* Poster URL */}
          <div>
            <label className="block text-[11px] font-medium text-stone-400 mb-1">
              Ссылка на постер (изображение)
            </label>
            <div className="flex gap-2 items-center">
              {activePoster && (
                <img
                  src={activePoster}
                  alt="Poster"
                  referrerPolicy="no-referrer"
                  className="w-7 h-9 object-cover rounded-md bg-stone-900 shrink-0"
                />
              )}
              <input
                type="url"
                placeholder="https://.../poster.jpg"
                value={posterUrl ?? ''}
                onChange={(e) => setPosterUrl(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl bg-white/[0.05] text-white text-xs font-mono focus:outline-none focus:bg-white/[0.08]"
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-between pt-2">
            {series && onDeleteSeries ? (
              <button
                type="button"
                onClick={() => {
                  onDeleteSeries(series);
                  onClose();
                }}
                className="px-3 py-1.5 rounded-xl text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Удалить</span>
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-stone-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                Отмена
              </button>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs shadow-md shadow-amber-500/20 active:scale-95 flex items-center gap-1.5 cursor-pointer transition-all"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Сохранить</span>
              </button>
            </div>
          </div>
        </form>

      </div>
    </div>
  );
};
