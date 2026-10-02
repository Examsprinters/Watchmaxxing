import React, { useState, useRef } from 'react';
import { 
  X, 
  ArrowLeft,
  Tv, 
  Check, 
  AlertCircle,
  Plus,
  Search,
  Loader2,
  Film,
  FileVideo,
  FileText
} from 'lucide-react';
import { Series, Lesson } from '../types/dictation';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../utils/srtParser';
import { fetchImdbMetadata, ImdbMetadata, extractImdbId, DEFAULT_OMDB_KEY } from '../utils/imdbService';

interface AddSeriesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBack?: () => void;
  onAddSeries: (newSeries: Series) => void;
}

export const AddSeriesModal: React.FC<AddSeriesModalProps> = ({
  isOpen,
  onClose,
  onBack,
  onAddSeries,
}) => {
  // IMDb Lookup
  const [imdbUrl, setImdbUrl] = useState('');
  const [isLoadingImdb, setIsLoadingImdb] = useState(false);
  const [imdbData, setImdbData] = useState<ImdbMetadata | null>(null);
  const [omdbApiKey] = useState(() => localStorage.getItem('dictalearn_omdb_key') || DEFAULT_OMDB_KEY);

  // Media Type: Series vs Movie
  const [mediaType, setMediaType] = useState<'series' | 'movie'>('series');

  // Video Source Type: Local PC File vs URL
  const [videoSourceType, setVideoSourceType] = useState<'url' | 'file'>('url');
  const [localVideoFile, setLocalVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');

  // Fields
  const [seriesTitle, setSeriesTitle] = useState('');
  const [episodeTitle, setEpisodeTitle] = useState('');
  const [posterUrl, setPosterUrl] = useState('');
  const [year, setYear] = useState<number | string>(new Date().getFullYear());
  const [rating, setRating] = useState<string>('—');
  const [genres, setGenres] = useState<string[]>([]);
  const [summary, setSummary] = useState<string>('');

  // Subtitles EN Source Type: URL vs File
  const [subSourceType, setSubSourceType] = useState<'url' | 'file'>('url');
  const [subtitleUrl, setSubtitleUrl] = useState('');
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);
  const [subtitleCuesCount, setSubtitleCuesCount] = useState<number | null>(null);

  // Subtitles RU Source Type (Optional)
  const [showRuSubs, setShowRuSubs] = useState(false);
  const [ruSubSourceType, setRuSubSourceType] = useState<'url' | 'file'>('url');
  const [ruSubtitleUrl, setRuSubtitleUrl] = useState('');
  const [ruSubtitleFile, setRuSubtitleFile] = useState<File | null>(null);
  const [ruSubtitleCuesCount, setRuSubtitleCuesCount] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const subFileInputRef = useRef<HTMLInputElement>(null);
  const ruSubFileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFetchImdb = async (urlToFetch?: string) => {
    const target = (urlToFetch || imdbUrl).trim();
    if (!target) return;

    setIsLoadingImdb(true);
    setError(null);

    try {
      const meta = await fetchImdbMetadata(target, omdbApiKey.trim() || undefined);
      setImdbData(meta);

      if (meta.title) setSeriesTitle(meta.title);
      if (meta.posterUrl) setPosterUrl(meta.posterUrl);
      if (meta.year) setYear(meta.year);
      if (meta.rating && meta.rating !== '—') setRating(meta.rating);
      if (meta.genres && meta.genres.length > 0) setGenres(meta.genres);
      if (meta.summary) setSummary(meta.summary);
      if (meta.type === 'movie' || meta.type === 'series') {
        setMediaType(meta.type);
      }
    } catch (err: any) {
      setError(err.message || 'Не удалось загрузить данные с IMDb');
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

  const handleVideoFileChange = (file: File) => {
    setError(null);
    setLocalVideoFile(file);
    if (!seriesTitle) {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');
      setSeriesTitle(cleanName);
    }
  };

  const processSubFile = async (file: File, isRussian: boolean) => {
    setError(null);
    try {
      const text = await file.text();
      const cues = (file.name.toLowerCase().endsWith('.vtt')) ? parseVTT(text) : parseSRT(text);
      if (cues.length === 0) {
        throw new Error('Файл не содержит реплик');
      }

      if (isRussian) {
        setRuSubtitleFile(file);
        setRuSubtitleCuesCount(cues.length);
      } else {
        setSubtitleFile(file);
        setSubtitleCuesCount(cues.length);
      }
    } catch (err: any) {
      setError(`Ошибка субтитров ${file.name}: ${err.message || 'некорректный формат'}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const title = seriesTitle.trim() || imdbData?.title?.trim();
    if (!title) {
      setError('Укажите название фильма или сериала.');
      return;
    }

    if (videoSourceType === 'url' && !videoUrl.trim()) {
      setError('Укажите ссылку на видео (URL).');
      return;
    }

    if (videoSourceType === 'file' && !localVideoFile) {
      setError('Выберите видеофайл с компьютера.');
      return;
    }

    setIsProcessing(true);

    try {
      let finalVideoUrl = '';
      if (videoSourceType === 'file' && localVideoFile) {
        finalVideoUrl = URL.createObjectURL(localVideoFile);
      } else {
        finalVideoUrl = videoUrl.trim();
      }

      let segments: any[] = [];
      let russianSegments: any[] = [];

      // 1. Process English Subtitles
      if (subSourceType === 'file' && subtitleFile) {
        const text = await subtitleFile.text();
        const cues = (subtitleFile.name.toLowerCase().endsWith('.vtt')) ? parseVTT(text) : parseSRT(text);
        segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: true });
      } else if (subSourceType === 'url' && subtitleUrl.trim()) {
        try {
          const res = await fetch(subtitleUrl.trim());
          if (res.ok) {
            const text = await res.text();
            const cues = subtitleUrl.includes('.vtt') ? parseVTT(text) : parseSRT(text);
            segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: true });
          }
        } catch {}
      }

      // 2. Process Russian Subtitles
      if (ruSubSourceType === 'file' && ruSubtitleFile) {
        const textRu = await ruSubtitleFile.text();
        const cuesRu = (ruSubtitleFile.name.toLowerCase().endsWith('.vtt')) ? parseVTT(textRu) : parseSRT(textRu);
        russianSegments = processCuesIntoDictationSegments(cuesRu, { mergeShortSentences: true });
      } else if (ruSubSourceType === 'url' && ruSubtitleUrl.trim()) {
        try {
          const res = await fetch(ruSubtitleUrl.trim());
          if (res.ok) {
            const textRu = await res.text();
            const cuesRu = ruSubtitleUrl.includes('.vtt') ? parseVTT(textRu) : parseSRT(textRu);
            russianSegments = processCuesIntoDictationSegments(cuesRu, { mergeShortSentences: true });
          }
        } catch {}
      }

      const seriesId = `series-custom-${Date.now()}`;
      const episodeId = `ep-${seriesId}-1`;

      const duration = segments.length > 0 
        ? Math.ceil(segments[segments.length - 1].endTime) 
        : 3600;

      const activePoster = posterUrl || imdbData?.posterUrl || 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=800&auto=format&fit=crop&q=80';

      const firstEpisode: Lesson = {
        id: episodeId,
        seriesId,
        seriesTitle: title,
        seasonNumber: 1,
        episodeNumber: 1,
        title: mediaType === 'movie' ? title : (episodeTitle.trim() || 'Серия 1'),
        speaker: imdbData?.creator || 'Original Audio',
        difficulty: 'Intermediate',
        accent: imdbData?.country?.includes('UK') ? 'British' : 'American',
        category: 'Conversation',
        durationSeconds: duration,
        videoUrl: finalVideoUrl,
        thumbnailUrl: activePoster,
        description: summary || imdbData?.summary || `${title} — тренировка аудирования`,
        segments,
        russianSegments: russianSegments.length > 0 ? russianSegments : undefined,
        hasLocalSubtitles: subSourceType === 'file' && Boolean(subtitleFile),
        isLocalVideo: videoSourceType === 'file',
        subtitlesSourceType: subSourceType,
        videoSourceType: videoSourceType,
        subtitleUrl: subSourceType === 'url' ? subtitleUrl.trim() : undefined,
        ruSubtitleUrl: ruSubSourceType === 'url' ? ruSubtitleUrl.trim() : undefined,
      };

      const hasLocalFiles = videoSourceType === 'file' || (subSourceType === 'file' && Boolean(subtitleFile)) || (ruSubSourceType === 'file' && Boolean(ruSubtitleFile));

      const newSeries: Series = {
        id: seriesId,
        title,
        originalTitle: imdbData?.title || title,
        creator: imdbData?.creator || 'Пользовательский контент',
        description: summary || imdbData?.summary || `${title} — персональная практика понимания речи на слух.`,
        posterBadge: mediaType === 'movie' ? 'Фильм' : 'Сезон 1 · 1 серия',
        posterUrl: activePoster,
        category: genres.length > 0 ? genres.join(', ') : (mediaType === 'movie' ? 'Фильм' : 'Сериал'),
        genres: genres.length > 0 ? genres : [mediaType === 'movie' ? 'Фильм' : 'Сериал'],
        year: typeof year === 'number' ? year : parseInt(String(year), 10) || new Date().getFullYear(),
        rating: rating || '—',
        country: imdbData?.country || 'USA',
        status: mediaType === 'movie' ? 'Фильм' : 'В процессе',
        accent: imdbData?.country?.includes('UK') ? 'British' : 'American',
        level: 'B1-B2',
        totalEpisodes: 1,
        totalSeasons: 1,
        likes: 0,
        dislikes: 0,
        isAvailable: true,
        episodes: [firstEpisode],
        mediaType,
        hasLocalFiles,
      };

      onAddSeries(newSeries);
      handleReset();
      onClose();
    } catch {
      setError('Ошибка при обработке файлов.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setImdbUrl('');
    setImdbData(null);
    setMediaType('series');
    setVideoSourceType('url');
    setLocalVideoFile(null);
    setSeriesTitle('');
    setEpisodeTitle('');
    setVideoUrl('');
    setPosterUrl('');
    setYear(new Date().getFullYear());
    setRating('—');
    setGenres([]);
    setSummary('');
    setSubSourceType('url');
    setSubtitleUrl('');
    setSubtitleFile(null);
    setSubtitleCuesCount(null);
    setShowRuSubs(false);
    setRuSubSourceType('url');
    setRuSubtitleUrl('');
    setRuSubtitleFile(null);
    setRuSubtitleCuesCount(null);
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/35 backdrop-blur-md animate-in fade-in duration-200">
      
      {/* Light Theme Modal Container - Compact & Non-Scrolling */}
      <div 
        className="relative w-full max-w-xl bg-white rounded-[32px] shadow-[0_20px_70px_rgba(0,0,0,0.14)] border border-slate-100 text-slate-800 p-6 sm:p-7 select-none overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Row */}
        <div className="flex items-center justify-between pb-3.5 relative z-10">
          <div className="flex items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={() => {
                  handleReset();
                  onBack();
                }}
                className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
                title="Назад"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
            )}

            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
              Добавить {mediaType === 'movie' ? 'фильм' : 'сериал'}
            </h2>

            {/* Seamless Type Toggle */}
            <div className="flex bg-slate-100 p-0.5 rounded-xl text-xs">
              <button
                type="button"
                onClick={() => setMediaType('series')}
                className={`px-3 py-1 rounded-lg transition-all font-bold flex items-center gap-1.5 cursor-pointer ${
                  mediaType === 'series'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Tv className="w-3 h-3" />
                <span>Сериал</span>
              </button>
              <button
                type="button"
                onClick={() => setMediaType('movie')}
                className={`px-3 py-1 rounded-lg transition-all font-bold flex items-center gap-1.5 cursor-pointer ${
                  mediaType === 'movie'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Film className="w-3 h-3" />
                <span>Фильм</span>
              </button>
            </div>
          </div>

          <button
            onClick={() => {
              handleReset();
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error Alert (if any) */}
        {error && (
          <div className="mb-3 p-2.5 px-3 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 text-xs flex items-center gap-2 relative z-10">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 relative z-10">
          
          {/* Row 1: IMDb link (Optional autofill) */}
          <div className="flex gap-2 items-center">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="IMDb ссылка (опционально: постер, жанры и описание)"
                value={imdbUrl}
                onChange={handleInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleFetchImdb();
                  }
                }}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-slate-900 placeholder-slate-400 text-xs border border-slate-200/80 focus:border-blue-500 outline-none transition-all"
              />
              {imdbData && (
                <span className="absolute right-2.5 top-2 text-[10px] text-emerald-600 font-bold flex items-center gap-1">
                  <Check className="w-3 h-3 stroke-[3]" />
                  <span>{imdbData.title}</span>
                </span>
              )}
            </div>
            
            <button
              type="button"
              onClick={() => handleFetchImdb()}
              disabled={isLoadingImdb || !imdbUrl.trim()}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition-all disabled:opacity-40 cursor-pointer shrink-0 active:scale-95"
            >
              {isLoadingImdb ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
              ) : (
                <Search className="w-3.5 h-3.5 text-blue-600" />
              )}
              <span>{isLoadingImdb ? 'Поиск...' : 'Найти'}</span>
            </button>
          </div>

          {/* Row 2: Title & Episode Title (Side by Side) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <input
                type="text"
                required
                placeholder={mediaType === 'movie' ? 'Название фильма *' : 'Название сериала *'}
                value={seriesTitle}
                onChange={(e) => setSeriesTitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-slate-900 placeholder-slate-400 text-xs border border-slate-200/80 focus:border-blue-500 outline-none transition-all"
              />
            </div>

            <div>
              {mediaType === 'series' ? (
                <input
                  type="text"
                  placeholder="Название серии (например, Серия 1)"
                  value={episodeTitle}
                  onChange={(e) => setEpisodeTitle(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-slate-900 placeholder-slate-400 text-xs border border-slate-200/80 focus:border-blue-500 outline-none transition-all"
                />
              ) : (
                <input
                  type="text"
                  placeholder="Год (например, 2024)"
                  value={year}
                  onChange={(e) => setYear(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-slate-900 placeholder-slate-400 text-xs border border-slate-200/80 focus:border-blue-500 outline-none transition-all"
                />
              )}
            </div>
          </div>

          {/* Row 3: Video & English Subtitles (Side by Side Grid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            
            {/* Left: Video */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-slate-600">Видео *</span>
                <div className="flex bg-slate-100 p-0.5 rounded-lg text-[10px]">
                  <button
                    type="button"
                    onClick={() => setVideoSourceType('url')}
                    className={`px-2 py-0.5 rounded-md cursor-pointer font-bold ${
                      videoSourceType === 'url' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    URL
                  </button>
                  <button
                    type="button"
                    onClick={() => setVideoSourceType('file')}
                    className={`px-2 py-0.5 rounded-md cursor-pointer font-bold ${
                      videoSourceType === 'file' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    Файл
                  </button>
                </div>
              </div>

              {videoSourceType === 'url' ? (
                <input
                  type="url"
                  required={videoSourceType === 'url'}
                  placeholder="https://.../video.mp4"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-slate-900 placeholder-slate-400 text-xs font-mono border border-slate-200/80 focus:border-blue-500 outline-none transition-all"
                />
              ) : (
                <div>
                  <input
                    ref={videoFileInputRef}
                    type="file"
                    accept="video/*,.mkv,.mp4,.webm,.mov,.avi"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleVideoFileChange(f);
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => videoFileInputRef.current?.click()}
                    className={`px-3.5 py-2 rounded-xl cursor-pointer transition-all flex items-center justify-between text-xs border ${
                      localVideoFile ? 'bg-blue-50/70 border-blue-200 text-blue-700' : 'bg-slate-50 hover:bg-slate-100/70 border-slate-200/80 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileVideo className={`w-3.5 h-3.5 shrink-0 ${localVideoFile ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate text-[11px] font-medium">
                        {localVideoFile ? localVideoFile.name : 'Выбрать видео (.mp4, .mkv)'}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Right: English Subtitles */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold text-slate-600">Субтитры EN (.srt)</span>
                <div className="flex bg-slate-100 p-0.5 rounded-lg text-[10px]">
                  <button
                    type="button"
                    onClick={() => setSubSourceType('url')}
                    className={`px-2 py-0.5 rounded-md cursor-pointer font-bold ${
                      subSourceType === 'url' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    URL
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubSourceType('file')}
                    className={`px-2 py-0.5 rounded-md cursor-pointer font-bold ${
                      subSourceType === 'file' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    Файл
                  </button>
                </div>
              </div>

              {subSourceType === 'url' ? (
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    placeholder="https://.../subs.srt"
                    value={subtitleUrl}
                    onChange={(e) => {
                      setSubtitleUrl(e.target.value);
                      setSubtitleCuesCount(null);
                    }}
                    className="w-full px-3.5 py-2 rounded-xl bg-slate-50 hover:bg-slate-100/70 focus:bg-white text-slate-900 placeholder-slate-400 text-xs font-mono border border-slate-200/80 focus:border-blue-500 outline-none transition-all"
                  />
                </div>
              ) : (
                <div>
                  <input
                    ref={subFileInputRef}
                    type="file"
                    accept=".srt,.vtt,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) processSubFile(f, false);
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => subFileInputRef.current?.click()}
                    className={`px-3.5 py-2 rounded-xl cursor-pointer transition-all flex items-center justify-between text-xs border ${
                      subtitleFile ? 'bg-blue-50/70 border-blue-200 text-blue-700' : 'bg-slate-50 hover:bg-slate-100/70 border-slate-200/80 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className={`w-3.5 h-3.5 shrink-0 ${subtitleFile ? 'text-blue-600' : 'text-slate-400'}`} />
                      <span className="truncate text-[11px] font-medium">
                        {subtitleFile ? subtitleFile.name : 'Выбрать файл .srt'}
                      </span>
                    </div>
                    {subtitleCuesCount !== null && (
                      <span className="text-[10px] text-blue-600 font-mono font-bold shrink-0 ml-1">
                        {subtitleCuesCount} фр.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* Row 4: Optional Russian translation toggle / strip */}
          <div>
            {!showRuSubs ? (
              <button
                type="button"
                onClick={() => setShowRuSubs(true)}
                className="text-[11px] text-slate-400 hover:text-blue-600 transition-colors flex items-center gap-1 cursor-pointer pt-0.5"
              >
                <Plus className="w-3 h-3" />
                <span>Добавить перевод субтитров на русский (опционально)</span>
              </button>
            ) : (
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] font-bold text-slate-600">Перевод RU (.srt)</span>
                  <div className="flex bg-slate-200/60 p-0.5 rounded-lg text-[10px]">
                    <button
                      type="button"
                      onClick={() => setRuSubSourceType('url')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer font-bold ${
                        ruSubSourceType === 'url' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                      }`}
                    >
                      URL
                    </button>
                    <button
                      type="button"
                      onClick={() => setRuSubSourceType('file')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer font-bold ${
                        ruSubSourceType === 'file' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                      }`}
                    >
                      Файл
                    </button>
                  </div>
                </div>

                {ruSubSourceType === 'url' ? (
                  <input
                    type="url"
                    placeholder="https://.../subs_ru.srt"
                    value={ruSubtitleUrl}
                    onChange={(e) => setRuSubtitleUrl(e.target.value)}
                    className="w-full px-3.5 py-1.5 rounded-xl bg-white text-slate-900 placeholder-slate-400 text-xs font-mono border border-slate-200 outline-none"
                  />
                ) : (
                  <div>
                    <input
                      ref={ruSubFileInputRef}
                      type="file"
                      accept=".srt,.vtt,.txt"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) processSubFile(f, true);
                      }}
                      className="hidden"
                    />
                    <div
                      onClick={() => ruSubFileInputRef.current?.click()}
                      className={`px-3.5 py-1.5 rounded-xl cursor-pointer flex items-center justify-between text-xs border ${
                        ruSubtitleFile ? 'bg-blue-50 border-blue-200 text-blue-700' : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      <span className="truncate text-[11px]">
                        {ruSubtitleFile ? ruSubtitleFile.name : 'Выбрать файл RU субтитров'}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Row 5: Action Buttons */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center gap-2">
              {onBack && (
                <button
                  type="button"
                  onClick={() => {
                    handleReset();
                    onBack();
                  }}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 transition-all cursor-pointer flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Назад</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  handleReset();
                  onClose();
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
              >
                Отмена
              </button>
            </div>

            {/* Blue Primary Button */}
            <button
              type="submit"
              disabled={isProcessing}
              className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm shadow-blue-500/25 active:scale-95 disabled:opacity-50 flex items-center gap-2 cursor-pointer transition-all"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>
                {isProcessing 
                  ? 'Обработка...' 
                  : mediaType === 'movie' 
                  ? 'Добавить фильм' 
                  : 'Добавить сериал'}
              </span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
