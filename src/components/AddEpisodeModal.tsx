import React, { useState, useRef } from 'react';
import { 
  X, 
  Upload, 
  Check, 
  AlertCircle,
  Plus,
  FileVideo,
  FileText
} from 'lucide-react';
import { Series, Lesson } from '../types/dictation';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../utils/srtParser';

interface AddEpisodeModalProps {
  isOpen: boolean;
  onClose: () => void;
  series: Series | null;
  targetSeason?: number;
  onAddEpisode: (seriesId: string, newEpisode: Lesson) => void;
}

export const AddEpisodeModal: React.FC<AddEpisodeModalProps> = ({
  isOpen,
  onClose,
  series,
  targetSeason = 1,
  onAddEpisode,
}) => {
  const [selectedSeason, setSelectedSeason] = useState<number>(targetSeason || 1);
  const [customSeasons, setCustomSeasons] = useState<number[]>([]);
  const [episodeTitle, setEpisodeTitle] = useState('');
  
  // Video Source (URL vs PC file)
  const [videoSourceType, setVideoSourceType] = useState<'url' | 'file'>('url');
  const [localVideoFile, setLocalVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState('');

  // Subtitles EN Source Type (URL vs File)
  const [subSourceType, setSubSourceType] = useState<'url' | 'file'>('url');
  const [subtitleUrl, setSubtitleUrl] = useState('');
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);
  const [subtitleCuesCount, setSubtitleCuesCount] = useState<number | null>(null);

  // Subtitles RU Source Type (URL vs File)
  const [ruSubSourceType, setRuSubSourceType] = useState<'url' | 'file'>('url');
  const [ruSubtitleUrl, setRuSubtitleUrl] = useState('');
  const [ruSubtitleFile, setRuSubtitleFile] = useState<File | null>(null);
  const [ruSubtitleCuesCount, setRuSubtitleCuesCount] = useState<number | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ruFileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isOpen) {
      setSelectedSeason(targetSeason || 1);
      setError(null);
    }
  }, [isOpen, targetSeason]);

  if (!isOpen || !series) return null;

  const availableSeasons = Array.from(new Set([
    1,
    series.totalSeasons || 1,
    targetSeason || 1,
    ...series.episodes.map(e => e.seasonNumber || 1),
    ...customSeasons
  ])).sort((a, b) => a - b);

  const currentSeasonEpisodes = series.episodes.filter(e => (e.seasonNumber || 1) === selectedSeason);
  const nextEpNum = currentSeasonEpisodes.length + 1;

  const handleVideoFileChange = (file: File) => {
    setError(null);
    setLocalVideoFile(file);
    if (!episodeTitle) {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');
      setEpisodeTitle(cleanName);
    }
  };

  const handleSubFileChange = (file: File, isRu = false) => {
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith('.srt') && !fileName.endsWith('.vtt') && !fileName.endsWith('.txt')) {
      setError('Поддерживаются только субтитры .srt или .vtt');
      return;
    }

    if (isRu) {
      setRuSubtitleFile(file);
    } else {
      setSubtitleFile(file);
    }
    setError(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const cues = fileName.endsWith('.vtt') ? parseVTT(text) : parseSRT(text);
        const segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: false });
        if (isRu) {
          setRuSubtitleCuesCount(segments.length);
        } else {
          setSubtitleCuesCount(segments.length);
        }
      } catch (err) {
        setError('Не удалось распарсить субтитры');
      }
    };
    reader.readAsText(file);
  };

  const fetchSubtitleFromUrl = async (url: string, isRu = false) => {
    const trimmed = url.trim();
    if (!trimmed) return null;
    try {
      const resp = await fetch(trimmed);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const text = await resp.text();
      const isVtt = trimmed.toLowerCase().includes('.vtt') || text.trim().startsWith('WEBVTT');
      const cues = isVtt ? parseVTT(text) : parseSRT(text);
      const segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: false });
      if (isRu) {
        setRuSubtitleCuesCount(segments.length);
      } else {
        setSubtitleCuesCount(segments.length);
      }
      return segments;
    } catch (e: any) {
      console.warn('Subtitle URL fetch error:', e);
      return null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let finalVideoUrl = '';
    if (videoSourceType === 'file') {
      if (!localVideoFile) {
        setError('Выберите видеофайл с компьютера (.mp4, .mkv, .webm)');
        return;
      }
      finalVideoUrl = URL.createObjectURL(localVideoFile);
    } else {
      finalVideoUrl = videoUrl.trim();
      if (!finalVideoUrl) {
        setError('Укажите ссылку на видео (.m3u8 или .mp4)');
        return;
      }
    }

    setIsProcessing(true);

    try {
      let segments: any[] = [];
      let russianSegments: any[] = [];

      // Parse English Subtitles if provided via file or URL
      if (subSourceType === 'file' && subtitleFile) {
        const text = await subtitleFile.text();
        const isVtt = subtitleFile.name.toLowerCase().endsWith('.vtt');
        const cues = isVtt ? parseVTT(text) : parseSRT(text);
        segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: false });
      } else if (subSourceType === 'url' && subtitleUrl.trim()) {
        const parsed = await fetchSubtitleFromUrl(subtitleUrl.trim(), false);
        if (parsed && parsed.length > 0) {
          segments = parsed;
        }
      }

      // Parse Russian Subtitles if provided via file or URL
      if (ruSubSourceType === 'file' && ruSubtitleFile) {
        const textRu = await ruSubtitleFile.text();
        const isVttRu = ruSubtitleFile.name.toLowerCase().endsWith('.vtt');
        const cuesRu = isVttRu ? parseVTT(textRu) : parseSRT(textRu);
        russianSegments = processCuesIntoDictationSegments(cuesRu, { mergeShortSentences: false });
      } else if (ruSubSourceType === 'url' && ruSubtitleUrl.trim()) {
        const parsedRu = await fetchSubtitleFromUrl(ruSubtitleUrl.trim(), true);
        if (parsedRu && parsedRu.length > 0) {
          russianSegments = parsedRu;
        }
      }

      const episodeId = `ep-custom-${Date.now()}`;
      const duration = segments.length > 0 ? Math.ceil(segments[segments.length - 1].endTime) : 3600;

      const newEpisode: Lesson = {
        id: episodeId,
        seriesId: series.id,
        seriesTitle: series.title,
        seasonNumber: selectedSeason,
        episodeNumber: nextEpNum,
        title: episodeTitle.trim() || `Серия ${nextEpNum}`,
        speaker: series.creator || 'Original Audio',
        difficulty: 'Intermediate',
        accent: series.accent || 'Natural',
        category: 'Conversation',
        durationSeconds: duration,
        videoUrl: finalVideoUrl,
        thumbnailUrl: series.posterUrl,
        description: `Серия ${nextEpNum} (${selectedSeason}-й сезон) сериала «${series.title}»`,
        segments,
        russianSegments: russianSegments.length > 0 ? russianSegments : undefined,
        hasLocalSubtitles: subSourceType === 'file' && Boolean(subtitleFile),
        isLocalVideo: videoSourceType === 'file',
        subtitlesSourceType: subSourceType,
        videoSourceType: videoSourceType,
        subtitleUrl: subSourceType === 'url' ? subtitleUrl.trim() : undefined,
        ruSubtitleUrl: ruSubSourceType === 'url' ? ruSubtitleUrl.trim() : undefined,
      };

      onAddEpisode(series.id, newEpisode);
      handleReset();
      onClose();
    } catch (err) {
      setError('Ошибка при обработке файлов.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setEpisodeTitle('');
    setVideoSourceType('url');
    setLocalVideoFile(null);
    setVideoUrl('');
    setSubSourceType('url');
    setSubtitleUrl('');
    setSubtitleFile(null);
    setSubtitleCuesCount(null);
    setRuSubSourceType('url');
    setRuSubtitleUrl('');
    setRuSubtitleFile(null);
    setRuSubtitleCuesCount(null);
    setError(null);
    setCustomSeasons([]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
      <div 
        className="w-full max-w-lg rounded-2xl bg-[#12141c] text-stone-100 shadow-2xl p-4 sm:p-5 relative animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-2.5">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Добавить серию
            </h2>
            <p className="text-xs text-stone-400">
              «{series.title}» · Сезон {selectedSeason}, Серия {nextEpNum}
            </p>
          </div>

          <button
            onClick={() => {
              handleReset();
              onClose();
            }}
            className="p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mb-2.5 p-2 px-3 rounded-xl bg-rose-500/15 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-2.5">
          
          {/* Season and Title Row */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-stone-400 mb-0.5">
                Сезон
              </label>
              <select
                value={selectedSeason}
                onChange={(e) => setSelectedSeason(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-xl bg-white/[0.05] text-white text-xs focus:outline-none focus:bg-white/[0.08] cursor-pointer"
              >
                {availableSeasons.map((sNum) => (
                  <option key={sNum} value={sNum} className="bg-stone-900 text-white">
                    Сезон {sNum}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-stone-400 mb-0.5">
                Название серии
              </label>
              <input
                type="text"
                placeholder={`Серия ${nextEpNum}`}
                value={episodeTitle ?? ''}
                onChange={(e) => setEpisodeTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-white/[0.05] text-white placeholder-stone-500 text-xs focus:outline-none focus:bg-white/[0.08]"
              />
            </div>
          </div>

          {/* Video Source */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-stone-400">
                Видео *
              </label>
              <div className="flex bg-white/[0.04] p-0.5 rounded-md text-[10px]">
                <button
                  type="button"
                  onClick={() => setVideoSourceType('url')}
                  className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                    videoSourceType === 'url'
                      ? 'bg-white/[0.12] text-amber-300 font-semibold'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  Ссылка (URL)
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSourceType('file')}
                  className={`px-2 py-0.5 rounded transition-all cursor-pointer ${
                    videoSourceType === 'file'
                      ? 'bg-white/[0.12] text-amber-300 font-semibold'
                      : 'text-stone-400 hover:text-white'
                  }`}
                >
                  С компьютера
                </button>
              </div>
            </div>

            {videoSourceType === 'url' ? (
              <input
                type="url"
                required={videoSourceType === 'url'}
                placeholder="https://.../video.mp4 или playlist.m3u8"
                value={videoUrl ?? ''}
                onChange={(e) => setVideoUrl(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-white/[0.05] text-white placeholder-stone-500 text-xs font-mono focus:outline-none focus:bg-white/[0.08]"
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
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleVideoFileChange(f);
                  }}
                  className={`p-2 px-3 rounded-xl cursor-pointer transition-all flex items-center justify-between text-xs border ${
                    localVideoFile
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-white/[0.04] hover:bg-white/[0.07] border-white/[0.06] text-stone-300'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <FileVideo className={`w-4 h-4 shrink-0 ${localVideoFile ? 'text-emerald-400' : 'text-amber-400'}`} />
                    <span className="truncate">
                      {localVideoFile ? localVideoFile.name : 'Выбрать видео с компьютера'}
                    </span>
                  </div>
                  {localVideoFile && (
                    <span className="text-[10px] font-mono text-emerald-400 shrink-0 ml-2">
                      {(localVideoFile.size / (1024 * 1024)).toFixed(1)} MB
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Subtitles EN + RU */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* English Subtitles */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-stone-400">
                  Субтитры EN
                </label>
                <div className="flex bg-white/[0.04] p-0.5 rounded-md text-[9px]">
                  <button
                    type="button"
                    onClick={() => setSubSourceType('url')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      subSourceType === 'url' ? 'bg-white/[0.12] text-amber-300 font-semibold' : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    Ссылка
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubSourceType('file')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      subSourceType === 'file' ? 'bg-white/[0.12] text-amber-300 font-semibold' : 'text-stone-400 hover:text-white'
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
                    placeholder="https://.../subs.srt или .vtt"
                    value={subtitleUrl ?? ''}
                    onChange={(e) => {
                      setSubtitleUrl(e.target.value);
                      setSubtitleCuesCount(null);
                    }}
                    onBlur={() => {
                      if (subtitleUrl.trim() && subtitleCuesCount === null) {
                        fetchSubtitleFromUrl(subtitleUrl.trim(), false);
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-white/[0.05] text-white placeholder-stone-500 text-xs font-mono focus:outline-none focus:bg-white/[0.08]"
                  />
                  {subtitleCuesCount !== null && (
                    <span className="px-2 py-1 bg-emerald-500/15 text-emerald-300 text-[10px] font-mono rounded-lg flex items-center shrink-0">
                      {subtitleCuesCount} фр.
                    </span>
                  )}
                </div>
              ) : (
                <div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".srt,.vtt,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleSubFileChange(f, false);
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleSubFileChange(f, false);
                    }}
                    className={`p-2 px-2.5 rounded-xl cursor-pointer transition-all flex items-center justify-between text-xs border ${
                      subtitleFile
                        ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                        : 'bg-white/[0.04] hover:bg-white/[0.07] border-white/[0.06] text-stone-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileText className={`w-3.5 h-3.5 shrink-0 ${subtitleFile ? 'text-emerald-400' : 'text-amber-400'}`} />
                      <span className="truncate text-[11px]">
                        {subtitleFile ? subtitleFile.name : 'Выбрать файл EN'}
                      </span>
                    </div>
                    {subtitleCuesCount !== null && (
                      <span className="text-[10px] text-emerald-400 font-mono shrink-0 ml-1">
                        {subtitleCuesCount} фр.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Russian Subtitles */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-medium text-stone-400">
                  Перевод RU <span className="text-stone-500 font-normal">опция</span>
                </label>
                <div className="flex bg-white/[0.04] p-0.5 rounded-md text-[9px]">
                  <button
                    type="button"
                    onClick={() => setRuSubSourceType('url')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      ruSubSourceType === 'url' ? 'bg-white/[0.12] text-amber-300 font-semibold' : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    Ссылка
                  </button>
                  <button
                    type="button"
                    onClick={() => setRuSubSourceType('file')}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      ruSubSourceType === 'file' ? 'bg-white/[0.12] text-amber-300 font-semibold' : 'text-stone-400 hover:text-white'
                    }`}
                  >
                    Файл
                  </button>
                </div>
              </div>

              {ruSubSourceType === 'url' ? (
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    placeholder="https://.../subs_ru.srt"
                    value={ruSubtitleUrl ?? ''}
                    onChange={(e) => {
                      setRuSubtitleUrl(e.target.value);
                      setRuSubtitleCuesCount(null);
                    }}
                    onBlur={() => {
                      if (ruSubtitleUrl.trim() && ruSubtitleCuesCount === null) {
                        fetchSubtitleFromUrl(ruSubtitleUrl.trim(), true);
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-xl bg-white/[0.05] text-white placeholder-stone-500 text-xs font-mono focus:outline-none focus:bg-white/[0.08]"
                  />
                  {ruSubtitleCuesCount !== null && (
                    <span className="px-2 py-1 bg-sky-500/15 text-sky-300 text-[10px] font-mono rounded-lg flex items-center shrink-0">
                      {ruSubtitleCuesCount} фр.
                    </span>
                  )}
                </div>
              ) : (
                <div>
                  <input
                    ref={ruFileInputRef}
                    type="file"
                    accept=".srt,.vtt,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleSubFileChange(f, true);
                    }}
                    className="hidden"
                  />
                  <div
                    onClick={() => ruFileInputRef.current?.click()}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const f = e.dataTransfer.files?.[0];
                      if (f) handleSubFileChange(f, true);
                    }}
                    className={`p-2 px-2.5 rounded-xl cursor-pointer transition-all flex items-center justify-between text-xs border ${
                      ruSubtitleFile
                        ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                        : 'bg-white/[0.04] hover:bg-white/[0.07] border-white/[0.06] text-stone-400'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileText className={`w-3.5 h-3.5 shrink-0 ${ruSubtitleFile ? 'text-sky-400' : 'text-stone-500'}`} />
                      <span className="truncate text-[11px]">
                        {ruSubtitleFile ? ruSubtitleFile.name : 'Выбрать файл RU'}
                      </span>
                    </div>
                    {ruSubtitleCuesCount !== null && (
                      <span className="text-[10px] text-sky-400 font-mono shrink-0 ml-1">
                        {ruSubtitleCuesCount} фр.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                handleReset();
                onClose();
              }}
              className="px-3 py-1.5 rounded-xl text-xs font-medium text-stone-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              Отмена
            </button>

            <button
              type="submit"
              disabled={isProcessing}
              className="px-4 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 font-bold text-xs shadow-md shadow-amber-500/20 active:scale-95 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer transition-all"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>{isProcessing ? 'Обработка...' : 'Добавить серию'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
};
