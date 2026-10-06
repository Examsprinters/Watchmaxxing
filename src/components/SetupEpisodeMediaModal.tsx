import React, { useState, useRef, useEffect } from 'react';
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
  Youtube,
  Clipboard,
  Languages
} from 'lucide-react';
import { Lesson, Series } from '../types/dictation';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../utils/srtParser';
import { isYouTubeUrl, getYouTubeThumbnail } from '../utils/youtubeService';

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

  useEffect(() => {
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

  const handlePasteClipboard = async (target: 'video' | 'sub') => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          if (target === 'video') setVideoUrl(text.trim());
          if (target === 'sub') setSubtitleUrl(text.trim());
          setError(null);
        }
      }
    } catch {}
  };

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

    // Generic drop onto modal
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
        setError('Пожалуйста, укажите ссылку на видео');
        return;
      }
    }

    setIsProcessing(true);

    try {
      // 1. Process English subtitles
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/40 backdrop-blur-xl animate-in fade-in duration-200"
      onClick={!isProcessing ? onClose : undefined}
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
        className={`relative w-full max-w-[500px] bg-white/85 backdrop-blur-2xl rounded-[32px] shadow-[0_24px_70px_rgba(0,0,0,0.16),0_1px_0_rgba(255,255,255,0.9)_inset] border border-white/70 text-slate-900 p-5 sm:p-6 select-none overflow-hidden flex flex-col max-h-[92vh] animate-in zoom-in-95 duration-200 ${
          isDraggingOverModal ? 'ring-2 ring-slate-900/20' : ''
        }`}
      >
        {/* Drag overlay hint */}
        {isDraggingOverModal && (
          <div className="absolute inset-0 z-40 bg-slate-900/10 backdrop-blur-xs flex flex-col items-center justify-center pointer-events-none p-6 text-center animate-in fade-in duration-150">
            <div className="p-3 rounded-2xl bg-white shadow-xl text-slate-900 mb-2 scale-110">
              <Upload className="w-6 h-6 animate-bounce" />
            </div>
            <span className="text-sm font-bold text-slate-900">
              Отпустите файлы здесь
            </span>
            <span className="text-xs text-slate-500 font-medium mt-0.5">
              Субтитры (.srt / .vtt) и видео (.mp4 / .mkv) прикрепятся автоматически
            </span>
          </div>
        )}

        {/* Header (Apple HIG style) */}
        <div className="flex items-start justify-between pb-4 border-b border-slate-200/50 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {series?.posterUrl ? (
              <img 
                src={series.posterUrl} 
                alt="" 
                className="w-9 h-11 rounded-xl object-cover shadow-2xs shrink-0 border border-slate-200/60" 
              />
            ) : (
              <div className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs bg-slate-900/5 text-slate-700">
                <FileVideo className="w-5 h-5 text-slate-700" />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-slate-900 tracking-tight leading-tight truncate">
                {series?.mediaType === 'movie' ? `Фильм: ${episode.title}` : `Серия: ${episode.title}`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-normal truncate">
                {series?.title} {series?.mediaType !== 'movie' ? `· Сезон ${episode.seasonNumber || 1}, Серия ${episode.episodeNumber || 1}` : ''}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-slate-200/60 hover:bg-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer shrink-0"
            title="Закрыть"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="py-4 space-y-4 overflow-y-auto flex-1 pr-0.5">
          {error && (
            <div className="p-3 bg-red-50/80 border border-red-200/60 rounded-2xl flex items-start gap-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          {/* 1. Video Section */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-600">
                1. Видео
              </label>
              <div className="p-0.5 bg-slate-100/80 rounded-xl flex border border-slate-200/50">
                <button
                  type="button"
                  onClick={() => setVideoSourceType('url')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                    videoSourceType === 'url'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Ссылка (URL)
                </button>
                <button
                  type="button"
                  onClick={() => setVideoSourceType('file')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                    videoSourceType === 'file'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Файл с ПК
                </button>
              </div>
            </div>

            {videoSourceType === 'url' ? (
              <div className="space-y-2">
                <div className="relative flex items-center bg-slate-100/70 border border-slate-200/80 rounded-2xl p-1.5 focus-within:ring-2 focus-within:ring-slate-900/10 focus-within:border-slate-400 transition-all">
                  <input
                    type="url"
                    value={videoUrl ?? ''}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="https://... .mp4, .m3u8 или ссылка на YouTube..."
                    className="w-full bg-transparent px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => handlePasteClipboard('video')}
                    className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 active:scale-95 text-slate-700 text-xs font-medium shadow-2xs border border-slate-200/60 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                  >
                    <Clipboard className="w-3.5 h-3.5 text-slate-500" />
                    <span>Вставить</span>
                  </button>
                </div>

                {isYouTubeUrl(videoUrl) && (
                  <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center gap-2.5 text-xs text-slate-700 animate-in fade-in duration-150">
                    <Youtube className="w-4 h-4 fill-current text-red-600 shrink-0" />
                    <span className="font-semibold text-slate-900">YouTube видео распознано</span>
                    <span className="text-slate-500 text-[11px]">· субтитры можно добавить ниже</span>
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
                  className={`w-full py-4 px-3.5 border border-dashed rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer relative ${
                    isDraggingOverVideo
                      ? 'border-slate-900 bg-slate-900/5 ring-2 ring-slate-900/10'
                      : localVideoFile 
                        ? 'border-emerald-500/40 bg-emerald-50/40 text-emerald-900' 
                        : 'border-slate-300/80 hover:border-slate-400 bg-slate-50/60 hover:bg-slate-100/60 text-slate-600 shadow-2xs'
                  }`}
                >
                  {isDraggingOverVideo ? (
                    <>
                      <Upload className="w-5 h-5 text-slate-900 animate-bounce" />
                      <span className="text-xs font-semibold text-slate-900">Отпустите видеофайл здесь</span>
                    </>
                  ) : localVideoFile ? (
                    <>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 truncate max-w-sm px-2">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">{localVideoFile.name}</span>
                      </div>
                      <span className="text-[11px] text-emerald-700/80">Нажмите для выбора другого файла</span>
                    </>
                  ) : (
                    <>
                      <div className="p-2 rounded-xl bg-white shadow-2xs border border-slate-200/60 text-slate-600 mb-0.5">
                        <FileVideo className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-semibold text-slate-800">Выбрать или перетащить видео (.mp4, .mkv, .webm)</span>
                      <span className="text-[11px] text-slate-400">Воспроизводится напрямую локально в браузере</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>

          {/* 2. English Subtitles Section */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-600">
                2. Субтитры на английском
              </label>
              <div className="p-0.5 bg-slate-100/80 rounded-xl flex border border-slate-200/50">
                <button
                  type="button"
                  onClick={() => setSubSourceType('file')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                    subSourceType === 'file'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  Файл (.srt / .vtt)
                </button>
                <button
                  type="button"
                  onClick={() => setSubSourceType('url')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-all cursor-pointer ${
                    subSourceType === 'url'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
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
                  className={`w-full py-4 px-3.5 border border-dashed rounded-2xl flex flex-col items-center justify-center gap-1 transition-all cursor-pointer relative ${
                    isDraggingOverSub
                      ? 'border-slate-900 bg-slate-900/5 ring-2 ring-slate-900/10'
                      : subtitleFile 
                        ? 'border-emerald-500/40 bg-emerald-50/40 text-emerald-900' 
                        : 'border-slate-300/80 hover:border-slate-400 bg-slate-50/60 hover:bg-slate-100/60 text-slate-600 shadow-2xs'
                  }`}
                >
                  {isDraggingOverSub ? (
                    <>
                      <Upload className="w-5 h-5 text-slate-900 animate-bounce" />
                      <span className="text-xs font-semibold text-slate-900">Отпустите файл субтитров здесь</span>
                    </>
                  ) : subtitleFile ? (
                    <>
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900 truncate max-w-sm px-2">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="truncate">{subtitleFile.name}</span>
                      </div>
                      {subtitleCuesCount !== null && (
                        <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Распознано {subtitleCuesCount} фраз для тренировки</span>
                        </span>
                      )}
                      <span className="text-[10px] text-slate-400 mt-0.5">Нажмите для выбора другого файла</span>
                    </>
                  ) : (
                    <>
                      <div className="p-2 rounded-xl bg-white shadow-2xs border border-slate-200/60 text-slate-600 mb-0.5">
                        <FileText className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-semibold text-slate-800">
                        Перетащите субтитры (.srt / .vtt) или нажмите
                      </span>
                      <span className="text-[11px] text-slate-400">
                        Фразы будут автоматически разбиты на упражнения
                      </span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="relative flex items-center bg-slate-100/70 border border-slate-200/80 rounded-2xl p-1.5 focus-within:ring-2 focus-within:ring-slate-900/10 focus-within:border-slate-400 transition-all">
                <input
                  type="url"
                  value={subtitleUrl ?? ''}
                  onChange={(e) => setSubtitleUrl(e.target.value)}
                  placeholder="https://example.com/subtitles_en.srt..."
                  className="w-full bg-transparent px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handlePasteClipboard('sub')}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 active:scale-95 text-slate-700 text-xs font-medium shadow-2xs border border-slate-200/60 transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                >
                  <Clipboard className="w-3.5 h-3.5 text-slate-500" />
                  <span>Вставить</span>
                </button>
              </div>
            )}
          </div>

          {/* 3. Optional Russian Subtitles */}
          <div className="pt-2 border-t border-slate-200/40">
            {!showRuSubs ? (
              <button
                type="button"
                onClick={() => setShowRuSubs(true)}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors flex items-center gap-1.5 cursor-pointer py-1"
              >
                <Languages className="w-3.5 h-3.5 text-slate-500" />
                <span>+ Добавить русские субтитры (для подсказок)</span>
              </button>
            ) : (
              <div className="space-y-1.5 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600">Русские субтитры (.srt / .vtt)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRuSubs(false);
                      setRuSubtitleFile(null);
                      setRuSubtitleUrl('');
                    }}
                    className="text-[11px] text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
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
                  className={`w-full py-2.5 px-3.5 border border-dashed rounded-2xl transition-all flex items-center justify-between cursor-pointer ${
                    isDraggingOverRuSub
                      ? 'border-slate-900 bg-slate-900/5 ring-2 ring-slate-900/10'
                      : ruSubtitleFile
                        ? 'border-emerald-500/40 bg-emerald-50/40 text-emerald-900'
                        : 'border-slate-300/80 bg-slate-50/60 hover:bg-slate-100/60 text-slate-700 shadow-2xs'
                  }`}
                >
                  <span className="truncate text-xs font-medium">
                    {ruSubtitleFile ? ruSubtitleFile.name : 'Выбрать или перетащить файл русских субтитров'}
                  </span>
                  <Upload className="w-3.5 h-3.5 text-slate-400 shrink-0 ml-2" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200/50 shrink-0">
          <button
            type="button"
            disabled={isProcessing}
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            Отмена
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isProcessing}
            className="px-5 py-2 rounded-xl text-xs font-semibold text-white shadow-md active:scale-95 transition-all cursor-pointer flex items-center gap-2 bg-slate-900 hover:bg-black disabled:opacity-40 disabled:pointer-events-none"
          >
            {isProcessing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Обработка...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Сохранить и запустить</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
