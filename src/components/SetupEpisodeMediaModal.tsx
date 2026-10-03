import React, { useState, useRef } from 'react';
import { 
  X, 
  Upload, 
  Check, 
  AlertCircle, 
  Play, 
  FileVideo, 
  FileText,
  Loader2,
  CheckCircle2,
  Youtube
} from 'lucide-react';
import { Lesson, Series } from '../types/dictation';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../utils/srtParser';
import { isYouTubeUrl, getYouTubeThumbnail } from '../utils/youtubeService';
import { WhisperTranscribeModal } from './WhisperTranscribeModal';

interface SetupEpisodeMediaModalProps {
  isOpen: boolean;
  onClose: () => void;
  episode: Lesson | null;
  series: Series | null;
  onSaveAndPlay: (updatedEpisode: Lesson) => void;
}

export const SetupEpisodeMediaModal: React.FC<SetupEpisodeMediaModalProps> = ({
  isOpen,
  onClose,
  episode,
  series,
  onSaveAndPlay,
}) => {
  // Video Source (URL vs PC file)
  const [videoSourceType, setVideoSourceType] = useState<'url' | 'file'>('url');
  const [videoUrl, setVideoUrl] = useState('');
  const [localVideoFile, setLocalVideoFile] = useState<File | null>(null);

  // Subtitles EN Source (File vs URL)
  const [subSourceType, setSubSourceType] = useState<'file' | 'url'>('file');
  const [subtitleFile, setSubtitleFile] = useState<File | null>(null);
  const [subtitleUrl, setSubtitleUrl] = useState('');
  const [subtitleCuesCount, setSubtitleCuesCount] = useState<number | null>(null);

  // Subtitles RU Source (Optional)
  const [showRuSubs, setShowRuSubs] = useState(false);
  const [ruSubtitleFile, setRuSubtitleFile] = useState<File | null>(null);
  const [ruSubtitleUrl, setRuSubtitleUrl] = useState('');
  const [ruSubtitleCuesCount, setRuSubtitleCuesCount] = useState<number | null>(null);

  // Drag and Drop active states
  const [isDraggingOverModal, setIsDraggingOverModal] = useState(false);
  const [isDraggingOverSub, setIsDraggingOverSub] = useState(false);
  const [isDraggingOverVideo, setIsDraggingOverVideo] = useState(false);
  const [isDraggingOverRuSub, setIsDraggingOverRuSub] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const subFileInputRef = useRef<HTMLInputElement>(null);
  const ruFileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isOpen && episode) {
      setVideoUrl(episode.videoUrl || '');
      setLocalVideoFile(null);
      setSubtitleFile(null);
      setSubtitleUrl('');
      setSubtitleCuesCount(episode.segments?.length > 0 ? episode.segments.length : null);
      setRuSubtitleFile(null);
      setRuSubtitleUrl('');
      setRuSubtitleCuesCount(null);
      setShowRuSubs(false);
      setError(null);
      setIsDraggingOverModal(false);
      setIsDraggingOverSub(false);
      setIsDraggingOverVideo(false);
      setIsDraggingOverRuSub(false);
    }
  }, [isOpen, episode]);

  if (!isOpen || !episode) return null;

  const handleVideoFileChange = (file: File) => {
    setError(null);
    setLocalVideoFile(file);
    const objectUrl = URL.createObjectURL(file);
    setVideoUrl(objectUrl);
  };

  const handleSubFileChange = (file: File, isRu = false) => {
    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith('.srt') && !fileName.endsWith('.vtt') && !fileName.endsWith('.txt')) {
      setError('Поддерживаются субтитры формата .srt или .vtt');
      return;
    }

    setError(null);
    if (isRu) {
      setRuSubtitleFile(file);
    } else {
      setSubtitleFile(file);
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      try {
        const isVtt = fileName.endsWith('.vtt');
        const cues = isVtt ? parseVTT(content) : parseSRT(content);
        if (isRu) {
          setRuSubtitleCuesCount(cues.length);
        } else {
          setSubtitleCuesCount(cues.length);
        }
      } catch (err: any) {
        setError(`Ошибка чтения субтитров: ${err.message || 'неверный формат'}`);
      }
    };
    reader.readAsText(file);
  };

  // Unified Drag and Drop handler for files
  const handleFilesDrop = (files: FileList | File[], target?: 'video' | 'sub' | 'ruSub') => {
    setIsDraggingOverModal(false);
    setIsDraggingOverSub(false);
    setIsDraggingOverVideo(false);
    setIsDraggingOverRuSub(false);
    setError(null);

    const fileList = Array.from(files);
    if (fileList.length === 0) return;

    if (target === 'sub') {
      const sub = fileList.find(f => {
        const n = f.name.toLowerCase();
        return n.endsWith('.srt') || n.endsWith('.vtt') || n.endsWith('.txt');
      }) || fileList[0];
      setSubSourceType('file');
      handleSubFileChange(sub, false);
      return;
    }

    if (target === 'ruSub') {
      const ruSub = fileList.find(f => {
        const n = f.name.toLowerCase();
        return n.endsWith('.srt') || n.endsWith('.vtt') || n.endsWith('.txt');
      }) || fileList[0];
      setShowRuSubs(true);
      handleSubFileChange(ruSub, true);
      return;
    }

    if (target === 'video') {
      const vid = fileList.find(f => {
        const n = f.name.toLowerCase();
        return n.endsWith('.mp4') || n.endsWith('.mkv') || n.endsWith('.webm') || n.endsWith('.mov') || n.endsWith('.avi');
      }) || fileList[0];
      setVideoSourceType('file');
      handleVideoFileChange(vid);
      return;
    }

    // Generic drop onto the modal: categorize files automatically
    fileList.forEach(file => {
      const name = file.name.toLowerCase();
      if (name.endsWith('.mp4') || name.endsWith('.mkv') || name.endsWith('.webm') || name.endsWith('.mov') || name.endsWith('.avi')) {
        setVideoSourceType('file');
        handleVideoFileChange(file);
      } else if (name.endsWith('.srt') || name.endsWith('.vtt') || name.endsWith('.txt')) {
        if (name.includes('ru') || name.includes('rus') || name.includes('russian')) {
          setShowRuSubs(true);
          handleSubFileChange(file, true);
        } else {
          setSubSourceType('file');
          handleSubFileChange(file, false);
        }
      }
    });
  };

  const handleSave = async () => {
    setError(null);
    let finalVideoUrl = videoUrl.trim();

    if (videoSourceType === 'file') {
      if (!localVideoFile && !finalVideoUrl) {
        setError('Пожалуйста, выберите видеофайл');
        return;
      }
    } else {
      if (!finalVideoUrl) {
        setError('Пожалуйста, укажите прямую ссылку на видео');
        return;
      }
    }

    setIsProcessing(true);

    try {
      // 1. Process English subtitles (Optional: can be added later in player)
      let enSubText = '';
      let isVtt = false;

      if (subSourceType === 'file') {
        if (subtitleFile) {
          isVtt = subtitleFile.name.toLowerCase().endsWith('.vtt');
          enSubText = await subtitleFile.text();
        }
      } else {
        if (subtitleUrl.trim()) {
          isVtt = subtitleUrl.toLowerCase().includes('.vtt');
          try {
            const res = await fetch(subtitleUrl.trim());
            if (res.ok) {
              enSubText = await res.text();
            }
          } catch (e) {
            console.warn('Could not fetch subtitle URL:', e);
          }
        }
      }

      let segments = episode.segments || [];
      if (enSubText) {
        const rawCues = isVtt ? parseVTT(enSubText) : parseSRT(enSubText);
        if (rawCues.length > 0) {
          segments = processCuesIntoDictationSegments(rawCues);
        }
      }

      // 2. Process optional Russian subtitles
      let ruSegments = episode.russianSegments;
      let ruSubText = '';
      let isRuVtt = false;

      if (showRuSubs) {
        if (ruSubtitleFile) {
          isRuVtt = ruSubtitleFile.name.toLowerCase().endsWith('.vtt');
          ruSubText = await ruSubtitleFile.text();
        } else if (ruSubtitleUrl.trim()) {
          isRuVtt = ruSubtitleUrl.toLowerCase().includes('.vtt');
          const res = await fetch(ruSubtitleUrl.trim());
          if (res.ok) ruSubText = await res.text();
        }

        if (ruSubText) {
          const rawRuCues = isRuVtt ? parseVTT(ruSubText) : parseSRT(ruSubText);
          if (rawRuCues.length > 0) {
            ruSegments = processCuesIntoDictationSegments(rawRuCues);
          }
        }
      }

      const isYt = isYouTubeUrl(finalVideoUrl);
      const updatedEpisode: Lesson = {
        ...episode,
        videoUrl: finalVideoUrl,
        isYouTube: isYt,
        thumbnailUrl: isYt ? (episode.thumbnailUrl || getYouTubeThumbnail(finalVideoUrl, 'hq')) : episode.thumbnailUrl,
        segments,
        russianSegments: ruSegments || episode.russianSegments,
        durationSeconds: segments.length > 0 
          ? Math.max(episode.durationSeconds || 0, Math.ceil(segments[segments.length - 1].endTime)) 
          : (episode.durationSeconds || 45 * 60),
      };

      onSaveAndPlay(updatedEpisode);
    } catch (err: any) {
      setError(err.message || 'Ошибка обработки данных');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
      onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverModal(true); }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverModal(true); }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDraggingOverModal(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer?.files?.length) {
          handleFilesDrop(e.dataTransfer.files);
        }
      }}
    >
      <div 
        onClick={(e) => e.stopPropagation()}
        className={`bg-white rounded-[32px] shadow-2xl border transition-all duration-200 w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh] relative ${
          isDraggingOverModal ? 'border-amber-400 ring-4 ring-amber-400/20' : 'border-slate-100'
        }`}
      >
        {/* Drag overlay hint */}
        {isDraggingOverModal && (
          <div className="absolute inset-0 z-40 bg-amber-500/10 backdrop-blur-xs flex flex-col items-center justify-center pointer-events-none p-6 text-center animate-in fade-in duration-150">
            <div className="p-4 rounded-full bg-white shadow-xl text-amber-600 mb-2 scale-110">
              <Upload className="w-8 h-8 animate-bounce" />
            </div>
            <span className="text-base font-bold text-slate-900">
              Отпустите файлы здесь
            </span>
            <span className="text-xs text-slate-600 font-medium mt-1">
              Субтитры (.srt / .vtt) и видео (.mp4 / .mkv) прикрепятся автоматически
            </span>
          </div>
        )}

        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {series?.posterUrl && (
              <img 
                src={series.posterUrl} 
                alt="" 
                className="w-9 h-12 rounded-xl object-cover shadow-xs shrink-0" 
              />
            )}
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {series?.mediaType === 'movie' ? `Фильм: ${episode.title}` : `Серия: ${episode.title}`}
              </h2>
              <p className="text-xs text-slate-500 truncate">
                {series?.title} {series?.mediaType !== 'movie' ? `· Сезон ${episode.seasonNumber || 1}, Серия ${episode.episodeNumber || 1}` : ''}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 transition-colors flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-700 text-xs flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{error}</span>
            </div>
          )}

          {/* 1. Video Source */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <FileVideo className="w-3.5 h-3.5 text-blue-600" />
                <span>1. Видео</span>
              </label>

              <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setVideoSourceType('url')}
                  className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                    videoSourceType === 'url' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Ссылка (URL)
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSourceType('file')}
                  className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                    videoSourceType === 'file' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Файл с ПК
                </button>
              </div>
            </div>

            {videoSourceType === 'url' ? (
              <div className="space-y-2">
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://... .mp4, .m3u8 или ссылка на YouTube..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all font-mono"
                />
                {isYouTubeUrl(videoUrl) && (
                  <div className="p-2.5 rounded-xl bg-red-50 border border-red-200/80 flex items-center gap-2.5 text-xs text-red-700 animate-in fade-in duration-150">
                    <Youtube className="w-4 h-4 fill-current shrink-0" />
                    <span className="font-semibold">YouTube видео распознано!</span>
                    <span className="text-slate-500 text-[11px]">Субтитры можно добавить сейчас или позже прямо в плеере</span>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <input
                  ref={videoFileInputRef}
                  type="file"
                  accept="video/*,.mkv,.mp4,.webm,.mov,.avi"
                  onChange={(e) => e.target.files?.[0] && handleVideoFileChange(e.target.files[0])}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => videoFileInputRef.current?.click()}
                  onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverVideo(true); }}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverVideo(true); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverVideo(false); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer?.files?.length) {
                      handleFilesDrop(e.dataTransfer.files, 'video');
                    }
                  }}
                  className={`w-full py-5 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                    isDraggingOverVideo
                      ? 'border-blue-500 bg-blue-50/80 ring-4 ring-blue-500/20 scale-[1.01]'
                      : localVideoFile 
                        ? 'border-emerald-400 bg-emerald-50/50 text-emerald-800' 
                        : 'border-slate-200 hover:border-blue-400 bg-slate-50/50 hover:bg-blue-50/30 text-slate-600'
                  }`}
                >
                  {isDraggingOverVideo ? (
                    <>
                      <Upload className="w-6 h-6 text-blue-600 animate-bounce" />
                      <span className="text-xs font-bold text-blue-700">Отпустите видеофайл здесь!</span>
                    </>
                  ) : localVideoFile ? (
                    <>
                      <Check className="w-5 h-5 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-800 truncate max-w-sm px-2">
                        {localVideoFile.name}
                      </span>
                      <span className="text-[10px] text-emerald-600">Нажмите или перетащите другой файл, чтобы заменить</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-slate-400" />
                      <span className="text-xs font-semibold text-slate-700">Выбрать или перетащить видеофайл (.mp4, .mkv, .webm)</span>
                      <span className="text-[10px] text-slate-400">Файл воспроизводится локально в браузере (drag & drop поддерживается)</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* 2. English Subtitles with full Drag & Drop */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-amber-500" />
                <span>2. Субтитры на английском (Drag & Drop)</span>
              </label>

              <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setSubSourceType('file')}
                  className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                    subSourceType === 'file' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Файл (.srt / .vtt)
                </button>
                <button
                  type="button"
                  onClick={() => setSubSourceType('url')}
                  className={`px-3 py-1 rounded-md font-medium transition-all cursor-pointer ${
                    subSourceType === 'url' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Ссылка
                </button>
              </div>
            </div>

            {subSourceType === 'file' ? (
              <div>
                <input
                  ref={subFileInputRef}
                  type="file"
                  accept=".srt,.vtt,.txt"
                  onChange={(e) => e.target.files?.[0] && handleSubFileChange(e.target.files[0])}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => subFileInputRef.current?.click()}
                  onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverSub(true); }}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverSub(true); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverSub(false); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer?.files?.length) {
                      handleFilesDrop(e.dataTransfer.files, 'sub');
                    }
                  }}
                  className={`w-full py-5 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer relative ${
                    isDraggingOverSub
                      ? 'border-amber-500 bg-amber-50/80 ring-4 ring-amber-500/20 scale-[1.01]'
                      : subtitleFile 
                        ? 'border-emerald-400 bg-emerald-50/50 text-emerald-800' 
                        : 'border-slate-200 hover:border-amber-400 bg-slate-50/50 hover:bg-amber-50/30 text-slate-600'
                  }`}
                >
                  {isDraggingOverSub ? (
                    <>
                      <Upload className="w-6 h-6 text-amber-600 animate-bounce" />
                      <span className="text-xs font-bold text-amber-700">Отпустите файл субтитров здесь!</span>
                      <span className="text-[10px] text-amber-600">Поддерживаются форматы .srt и .vtt</span>
                    </>
                  ) : subtitleFile ? (
                    <>
                      <Check className="w-5 h-5 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-800 truncate max-w-sm px-2">
                        {subtitleFile.name}
                      </span>
                      {subtitleCuesCount !== null && (
                        <span className="text-[11px] font-semibold text-emerald-600 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Обнаружено {subtitleCuesCount} фраз для тренировки</span>
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400 mt-0.5">Нажмите или перетащите другой файл, чтобы заменить</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-5 h-5 text-amber-500" />
                      <span className="text-xs font-semibold text-slate-700">
                        Перетащите субтитры сюда (Drag & Drop) или нажмите для выбора
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Файлы .srt или .vtt — фразы будут автоматически разбиты на упражнения
                      </span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <input
                type="url"
                value={subtitleUrl}
                onChange={(e) => setSubtitleUrl(e.target.value)}
                placeholder="https://example.com/subtitles_en.srt..."
                className="w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-hidden focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all font-mono"
              />
            )}
          </div>

          {/* Optional Russian Subtitles with Drag & Drop */}
          <div className="pt-2 border-t border-slate-100">
            {!showRuSubs ? (
              <button
                type="button"
                onClick={() => setShowRuSubs(true)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <span>+ Добавить русские субтитры (для подсказок)</span>
              </button>
            ) : (
              <div className="space-y-2 animate-in fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Русские субтитры (.srt / .vtt)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRuSubs(false);
                      setRuSubtitleFile(null);
                      setRuSubtitleUrl('');
                    }}
                    className="text-[10px] text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
                  >
                    Убрать
                  </button>
                </div>
                <input
                  ref={ruFileInputRef}
                  type="file"
                  accept=".srt,.vtt,.txt"
                  onChange={(e) => e.target.files?.[0] && handleSubFileChange(e.target.files[0], true)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => ruFileInputRef.current?.click()}
                  onDragEnter={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverRuSub(true); }}
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverRuSub(true); }}
                  onDragLeave={(e) => { e.preventDefault(); e.stopPropagation(); setIsDraggingOverRuSub(false); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer?.files?.length) {
                      handleFilesDrop(e.dataTransfer.files, 'ruSub');
                    }
                  }}
                  className={`w-full py-3 px-3.5 border-2 border-dashed rounded-xl transition-all flex items-center justify-between cursor-pointer ${
                    isDraggingOverRuSub
                      ? 'border-purple-500 bg-purple-50/80 ring-2 ring-purple-500/20'
                      : ruSubtitleFile
                        ? 'border-emerald-300 bg-emerald-50/30 text-emerald-800'
                        : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70 text-slate-700'
                  }`}
                >
                  <span className="truncate text-xs font-medium">
                    {ruSubtitleFile ? ruSubtitleFile.name : 'Перетащите сюда или выберите файл русских субтитров'}
                  </span>
                  <Upload className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-2" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            Отмена
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isProcessing}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-blue-500/25 active:scale-95 transition-all cursor-pointer"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Обработка...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                <span>Сохранить и запустить</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
