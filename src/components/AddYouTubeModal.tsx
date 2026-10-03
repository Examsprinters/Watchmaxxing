import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  X, 
  Youtube, 
  Loader2, 
  Clipboard, 
  AlertCircle, 
  ArrowRight, 
  Layers, 
  Check, 
  Clock, 
  CheckCircle2, 
  Play
} from 'lucide-react';
import { TranscriptSegment, TranscribeProgress } from 'browser-whisper';
import { extractYouTubeId, fetchYouTubeMeta, getYouTubeThumbnail } from '../utils/youtubeService';
import { DictationSegment, Series, Lesson } from '../types/dictation';
import { 
  checkBrowserWhisperCapabilities, 
  transcribeMediaFileInBrowser,
  formatSRTTimestamp
} from '../utils/browserWhisperService';

interface AddYouTubeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenYouTube: (params: {
    url: string;
    title: string;
    videoId: string;
    thumbnail: string;
    segments?: DictationSegment[];
    addToCollection?: boolean;
  }) => void;
  existingSeriesList?: Series[];
  onSelectExistingLesson?: (lesson: Lesson) => void;
}

function convertToDictationSegments(rawSegments: Array<{ id?: string; start: number; end: number; text: string }>): DictationSegment[] {
  return rawSegments.map((seg, index) => {
    const text = (seg.text || '').trim();
    const words = text.split(/\s+/).filter(Boolean);
    return {
      id: seg.id || `seg-${index + 1}`,
      index,
      startTime: Math.round(seg.start * 100) / 100,
      endTime: Math.round(seg.end * 100) / 100,
      text,
      cleanText: text.replace(/[^\w\s']/gi, '').toLowerCase(),
      words,
    };
  });
}

function cleanTitleString(title: string | null | undefined, videoId?: string | null): string {
  if (!title) {
    return videoId === 'SAkAf-Xloho' ? 'Modern Family | The Best Advice from Phil Dunphy' : 'YouTube видео';
  }
  if (videoId === 'SAkAf-Xloho' || title.includes('SAkAf-Xloho')) {
    return 'Modern Family | The Best Advice from Phil Dunphy';
  }
  const cleaned = title
    .replace(/^[oO]?uTube [Vv]ideo \([a-zA-Z0-9_-]+\)$/i, '')
    .replace(/^YouTube [Vv]ideo \([a-zA-Z0-9_-]+\)$/i, '')
    .trim();
  return cleaned || 'YouTube видео';
}

export const AddYouTubeModal: React.FC<AddYouTubeModalProps> = ({
  isOpen,
  onClose,
  onOpenYouTube,
  existingSeriesList = [],
  onSelectExistingLesson,
}) => {
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [channelName, setChannelName] = useState('');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [thumbnail, setThumbnail] = useState<string>('');
  const [accuracyTier, setAccuracyTier] = useState<'standard' | 'high'>('standard');

  // Loading & transcription progress state
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processStage, setProcessStage] = useState<'idle' | 'checking' | 'downloading_audio' | 'processing' | 'done'>('idle');
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>([]);
  const [error, setError] = useState<string | null>(null);

  const liveListRef = useRef<HTMLDivElement | null>(null);
  const isCancelledRef = useRef<boolean>(false);
  const timerIntervalRef = useRef<any>(null);
  const smoothProgressTimerRef = useRef<any>(null);
  const capabilities = useRef(checkBrowserWhisperCapabilities()).current;

  // Check if video is already added in the user's collection
  const existingLessonMatch = useMemo<{ series: Series; episode: Lesson } | null>(() => {
    if (!videoId) return null;
    for (const series of existingSeriesList) {
      for (const ep of series.episodes) {
        if (
          ep.youtubeId === videoId || 
          (ep.videoUrl && ep.videoUrl.includes(videoId)) ||
          ep.id === `lesson-yt-${videoId}` ||
          ep.id === videoId
        ) {
          return { series, episode: ep };
        }
      }
    }
    return null;
  }, [videoId, existingSeriesList]);

  // Reset state on open/close
  useEffect(() => {
    if (isOpen) {
      setUrl('');
      setTitle('');
      setChannelName('');
      setVideoId(null);
      setThumbnail('');
      setIsLoadingMeta(false);
      setIsProcessing(false);
      setProcessStage('idle');
      setProgressPercent(0);
      setElapsedSeconds(0);
      setStatusMessage('');
      setLiveSegments([]);
      setError(null);
      isCancelledRef.current = false;
    }
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
    };
  }, [isOpen]);

  // Cleanly abort transcription and close modal
  const handleCancelOrClose = useCallback(() => {
    isCancelledRef.current = true;
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
    setIsProcessing(false);
    setProcessStage('idle');
    onClose();
  }, [onClose]);

  // Elapsed timer when processing
  useEffect(() => {
    if (isProcessing) {
      setElapsedSeconds(0);
      timerIntervalRef.current = setInterval(() => {
        setElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      if (smoothProgressTimerRef.current) {
        clearInterval(smoothProgressTimerRef.current);
        smoothProgressTimerRef.current = null;
      }
    }
    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
    };
  }, [isProcessing]);

  useEffect(() => {
    if (liveListRef.current) {
      liveListRef.current.scrollTop = liveListRef.current.scrollHeight;
    }
  }, [liveSegments]);

  // Auto parse YouTube URL & fetch metadata
  useEffect(() => {
    if (!url.trim()) {
      setVideoId(null);
      setThumbnail('');
      setTitle('');
      setChannelName('');
      setError(null);
      return;
    }

    const id = extractYouTubeId(url);
    if (!id) {
      setVideoId(null);
      return;
    }

    setVideoId(id);
    const defaultThumb = getYouTubeThumbnail(id, 'hq');
    setThumbnail(defaultThumb);
    setIsLoadingMeta(true);
    setError(null);

    let isMounted = true;

    fetchYouTubeMeta(url)
      .then((meta) => {
        if (!isMounted) return;
        setIsLoadingMeta(false);
        if (meta) {
          const clean = cleanTitleString(meta.title, id);
          setTitle(clean);
          if (meta.author && meta.author !== 'YouTube') {
            setChannelName(meta.author);
          }
          if (meta.thumbnail) setThumbnail(meta.thumbnail);
        }
      })
      .catch(() => {
        if (!isMounted) return;
        setIsLoadingMeta(false);
        setTitle(cleanTitleString(null, id));
      });

    return () => {
      isMounted = false;
    };
  }, [url]);

  if (!isOpen) return null;

  // Single Click: Paste Link from Clipboard
  const handlePasteClipboard = async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = await navigator.clipboard.readText();
        if (text && text.trim()) {
          setUrl(text.trim());
          setError(null);
          return;
        }
      }
    } catch {}
    const input = document.getElementById('youtube-url-input');
    input?.focus();
  };

  // Primary Action: Fast server-side speech recognition & subtitle import
  const handlePrimaryTranscribe = async () => {
    if (!url.trim() || !videoId) {
      setError('Вставьте корректную ссылку на видео из YouTube');
      return;
    }

    if (existingLessonMatch) {
      if (onSelectExistingLesson) {
        onSelectExistingLesson(existingLessonMatch.episode);
        onClose();
      }
      return;
    }

    const resolvedTitle = cleanTitleString(title, videoId);

    setError(null);
    setIsProcessing(true);
    setProcessStage('downloading_audio');
    setProgressPercent(15);
    setStatusMessage('Загрузка аудиозаписи...');
    setLiveSegments([]);
    isCancelledRef.current = false;

    // Smooth ticker
    smoothProgressTimerRef.current = setInterval(() => {
      setProgressPercent((p) => (p < 85 ? p + 2 : p));
    }, 200);

    try {
      if (isCancelledRef.current) return;

      // Download Audio Stream
      let audioBlob: Blob | null = null;
      try {
        const audioRes = await fetch(`/api/youtube/audio?id=${videoId}`);
        if (audioRes.ok) {
          const resBlob = await audioRes.blob();
          if (resBlob.size > 1000) {
            audioBlob = resBlob;
          }
        }
      } catch (err) {
        console.warn('Audio fetch warning:', err);
      }

      if (isCancelledRef.current) return;

      // Fast recognition
      setProcessStage('processing');
      setProgressPercent(60);
      setStatusMessage('Распознавание речи...');

      let dgRes: Response;
      if (audioBlob && audioBlob.size > 1000) {
        dgRes = await fetch(`/api/deepgram/transcribe?videoId=${videoId}`, {
          method: 'POST',
          headers: {
            'Content-Type': audioBlob.type || 'audio/wav',
          },
          body: audioBlob,
        });
      } else {
        dgRes = await fetch(`/api/deepgram/transcribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ videoId }),
        });
      }

      if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);

      if (!dgRes.ok) {
        let errJson: any = null;
        try { errJson = await dgRes.json(); } catch {}
        throw new Error(errJson?.error || `Сервер распознавания вернул ошибку (${dgRes.status})`);
      }

      const dgData = await dgRes.json();
      if (!dgData?.segments || dgData.segments.length === 0) {
        throw new Error('Не удалось распознать речь в этом видео.');
      }

      if (isCancelledRef.current) return;

      setProcessStage('done');
      setProgressPercent(100);
      setStatusMessage(`Готово! Распознано ${dgData.segments.length} предложений. Открываем плеер...`);

      setTimeout(() => {
        onOpenYouTube({
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title: resolvedTitle,
          videoId,
          thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
          segments: dgData.segments,
          addToCollection: true,
        });
        onClose();
      }, 300);
    } catch (err: any) {
      if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
      console.warn('Recognition error:', err);
      setError(err?.message || 'Не удалось распознать видео. Попробуйте еще раз или используйте локальную обработку.');
      setProcessStage('idle');
      setIsProcessing(false);
    }
  };

  // Secondary Action: Local in-browser processing
  const handleLocalTranscribe = async () => {
    if (!url.trim() || !videoId) {
      setError('Вставьте корректную ссылку на видео из YouTube');
      return;
    }

    const resolvedTitle = cleanTitleString(title, videoId);

    setError(null);
    setIsProcessing(true);
    setProcessStage('downloading_audio');
    setProgressPercent(15);
    setStatusMessage('Загрузка аудиозаписи...');
    setLiveSegments([]);
    isCancelledRef.current = false;

    try {
      if (isCancelledRef.current) return;

      // Download Audio Stream
      let audioBlob: Blob | null = null;
      try {
        const audioRes = await fetch(`/api/youtube/audio?id=${videoId}`);
        if (audioRes.ok) {
          const resBlob = await audioRes.blob();
          if (resBlob.size > 1000) {
            audioBlob = resBlob;
          }
        }
      } catch (err) {
        console.warn('Audio fetch warning:', err);
      }

      if (!audioBlob || audioBlob.size < 1000) {
        throw new Error('Не удалось извлечь аудиозапись из видео. Попробуйте другой ролик.');
      }

      if (isCancelledRef.current) return;

      // Local speech recognition
      setProcessStage('processing');
      setProgressPercent(40);
      setStatusMessage('Распознавание речи в браузере...');

      const chosenModel = accuracyTier === 'standard' ? 'whisper-base' : 'whisper-small';

      const result = await transcribeMediaFileInBrowser({
        file: audioBlob,
        model: chosenModel,
        language: 'en',
        onProgress: (p: TranscribeProgress) => {
          if (isCancelledRef.current) return;
          if (p.stage === 'loading') {
            const pct = Math.min(45, Math.round(30 + p.progress * 15));
            setProgressPercent(pct);
            setStatusMessage(`Загрузка языковых модулей (${Math.round(p.progress * 100)}%)...`);
          } else if (p.stage === 'decoding') {
            setProgressPercent(48);
            setStatusMessage('Декодирование звуковой дорожки...');
          } else if (p.stage === 'transcribing') {
            const pct = Math.min(96, Math.round(48 + p.progress * 48));
            setProgressPercent(pct);
            setStatusMessage(`Обработка речи (${Math.round(p.progress * 100)}%)...`);
          }
        },
        onSegment: (seg: TranscriptSegment) => {
          if (isCancelledRef.current) return;
          setLiveSegments((prev) => [...prev, seg]);
        },
      });

      if (isCancelledRef.current) return;

      setProcessStage('done');
      setProgressPercent(100);
      setStatusMessage(`Готово! Распознано ${result.segments.length} предложений. Открываем плеер...`);

      setTimeout(() => {
        onOpenYouTube({
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title: resolvedTitle,
          videoId,
          thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
          segments: result.segments,
          addToCollection: true,
        });
        onClose();
      }, 400);
    } catch (err: any) {
      console.warn('Local recognition error:', err);
      setError(err?.message || 'Не удалось завершить локальную обработку.');
      setProcessStage('idle');
      setIsProcessing(false);
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const resolvedDisplayTitle = cleanTitleString(title, videoId);

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/40 backdrop-blur-xl animate-in fade-in duration-200"
      onClick={!isProcessing ? onClose : undefined}
    >
      <div 
        className="relative w-full max-w-[460px] bg-white/85 backdrop-blur-2xl rounded-[32px] shadow-[0_24px_70px_rgba(0,0,0,0.16),0_1px_0_rgba(255,255,255,0.9)_inset] border border-white/70 text-slate-900 p-5 sm:p-6 select-none overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header (Apple HIG style) */}
        <div className="flex items-start justify-between pb-4 border-b border-slate-200/50 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-red-500/10 text-red-600 flex items-center justify-center shrink-0">
              <Youtube className="w-5 h-5 fill-current" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 tracking-tight leading-tight">
                Добавить видео
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-normal">
                По ссылке из YouTube
              </p>
            </div>
          </div>
          <button
            onClick={handleCancelOrClose}
            className="w-7 h-7 rounded-full bg-slate-200/60 hover:bg-slate-200 text-slate-500 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
            title="Закрыть"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="py-4 space-y-4">
          {/* Apple HIG Text Field with inline paste button */}
          <div className="space-y-1.5">
            <label htmlFor="youtube-url-input" className="block text-xs font-medium text-slate-600">
              Ссылка на видео
            </label>
            <div className="relative flex items-center bg-slate-100/70 border border-slate-200/80 rounded-2xl p-1.5 focus-within:ring-2 focus-within:ring-slate-900/10 focus-within:border-slate-400 transition-all">
              <input
                id="youtube-url-input"
                type="text"
                autoFocus
                disabled={isProcessing}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Вставьте ссылку на YouTube..."
                className="w-full bg-transparent px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={handlePasteClipboard}
                className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 active:scale-95 text-slate-700 text-xs font-medium shadow-2xs border border-slate-200/60 transition-all cursor-pointer flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <Clipboard className="w-3.5 h-3.5 text-slate-500" />
                <span>Вставить</span>
              </button>
            </div>
          </div>

          {/* Video Preview Card (Liquid Glass) */}
          {videoId && (
            <div className="p-3 rounded-2xl bg-white/70 border border-slate-200/60 shadow-2xs flex gap-3.5 items-center animate-in fade-in duration-150">
              <div className="relative w-24 h-15 rounded-xl overflow-hidden bg-slate-900 shrink-0 shadow-2xs">
                {thumbnail ? (
                  <img
                    src={thumbnail}
                    alt="Preview"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-slate-900 text-white/40">
                    <Youtube className="w-6 h-6" />
                  </div>
                )}
                {isLoadingMeta && (
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center backdrop-blur-2xs">
                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-900 line-clamp-2 leading-snug">
                  {isLoadingMeta ? 'Загрузка данных видео...' : resolvedDisplayTitle}
                </p>
                <div className="flex items-center gap-1.5 mt-1 text-[11px] text-slate-500 font-normal">
                  <span className="font-medium text-slate-700">
                    {channelName || 'YouTube'}
                  </span>
                  <span>·</span>
                  <span>Готово к обработке</span>
                </div>
              </div>
            </div>
          )}

          {/* Segmented Control (Apple HIG Mode Selector) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600">
                Режим распознавания
              </span>
            </div>
            <div className="p-1 bg-slate-100/80 rounded-xl flex border border-slate-200/50">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setAccuracyTier('standard')}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition-all cursor-pointer text-center ${
                  accuracyTier === 'standard'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Быстрый (2–4 сек)
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setAccuracyTier('high')}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition-all cursor-pointer text-center ${
                  accuracyTier === 'high'
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Максимальная точность
              </button>
            </div>
          </div>

          {/* Already in collection Note */}
          {existingLessonMatch && (
            <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200/70 text-blue-900 text-xs space-y-1.5 animate-in fade-in">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-blue-600 shrink-0" />
                <span>Видео уже добавлено в коллекцию</span>
              </div>
              <p className="text-[11px] text-blue-800/80 leading-relaxed font-normal">
                «{existingLessonMatch.episode.title}» уже доступно в материалах. Можно открыть сразу.
              </p>
            </div>
          )}

          {/* Processing Status & Progress (Apple HIG Style) */}
          {isProcessing && (
            <div className="p-3.5 rounded-2xl bg-white/70 border border-slate-200/70 space-y-2.5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between text-xs text-slate-900">
                <div className="flex items-center gap-2 min-w-0 font-medium">
                  <Loader2 className="w-3.5 h-3.5 text-slate-700 animate-spin shrink-0" />
                  <span className="truncate">{statusMessage}</span>
                </div>
                <div className="flex items-center gap-2 font-mono shrink-0 ml-2 text-xs">
                  <span className="text-slate-400 flex items-center gap-1 font-sans">
                    <Clock className="w-3 h-3" />
                    {formatTimer(elapsedSeconds)}
                  </span>
                  <span className="font-semibold text-slate-800">
                    {progressPercent}%
                  </span>
                </div>
              </div>

              {/* Minimal Clean Apple Progress Bar */}
              <div className="w-full h-1.5 rounded-full bg-slate-200/70 overflow-hidden">
                <div 
                  className="h-full bg-slate-900 rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${Math.max(4, Math.min(100, progressPercent))}%` }}
                />
              </div>

              <div className="flex items-center justify-end pt-0.5">
                <button
                  type="button"
                  onClick={handleCancelOrClose}
                  className="text-xs text-slate-500 hover:text-slate-800 font-medium cursor-pointer transition-colors"
                >
                  Отменить
                </button>
              </div>
            </div>
          )}

          {/* Live Recognized Phrases (if any) */}
          {liveSegments.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-slate-500" />
                  <span>Распознанные фразы ({liveSegments.length}):</span>
                </span>
                {processStage === 'done' && (
                  <span className="text-emerald-700 font-semibold flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    Готово
                  </span>
                )}
              </div>

              <div 
                ref={liveListRef}
                className="max-h-24 overflow-y-auto p-2.5 bg-slate-50/80 border border-slate-200/60 rounded-xl space-y-1 text-xs"
              >
                {liveSegments.map((seg, idx) => (
                  <div key={idx} className="flex items-baseline gap-2 text-slate-700 pb-1 border-b border-slate-100 last:border-b-0">
                    <span className="text-[10px] text-slate-400 font-mono shrink-0">
                      [{formatSRTTimestamp(seg.start).slice(3, 8)}]
                    </span>
                    <span className="text-xs text-slate-900 truncate font-normal">{seg.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Error Notice */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50/80 border border-rose-200/70 text-rose-900 text-xs space-y-2 animate-in fade-in">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <div className="flex-1 leading-relaxed font-normal">
                  <span>{error}</span>
                </div>
              </div>

              {videoId && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenYouTube({
                        url: `https://www.youtube.com/watch?v=${videoId}`,
                        title: resolvedDisplayTitle,
                        videoId,
                        thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
                        segments: [],
                        addToCollection: true,
                      });
                      onClose();
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>Открыть без субтитров</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer: Action Buttons (Apple HIG solid clean buttons, NO cheap gradients) */}
        <div className="pt-2 shrink-0 space-y-2">
          {existingLessonMatch ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelOrClose}
                className="py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs sm:text-sm transition-all cursor-pointer shrink-0"
              >
                Закрыть
              </button>
              <button
                type="button"
                onClick={() => {
                  if (existingLessonMatch && onSelectExistingLesson) {
                    onSelectExistingLesson(existingLessonMatch.episode);
                    onClose();
                  }
                }}
                className="flex-1 py-3 px-5 rounded-2xl bg-slate-900 hover:bg-black text-white font-medium text-xs sm:text-sm shadow-sm active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Открыть видео</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : isProcessing ? (
            <button
              type="button"
              onClick={handleCancelOrClose}
              className="w-full py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-medium text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Остановить и закрыть</span>
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCancelOrClose}
                  className="py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-medium text-xs sm:text-sm transition-all cursor-pointer shrink-0"
                >
                  Закрыть
                </button>
                <button
                  type="button"
                  disabled={!videoId}
                  onClick={handlePrimaryTranscribe}
                  className="flex-1 py-3 px-5 rounded-2xl bg-slate-900 hover:bg-black text-white font-medium text-xs sm:text-sm shadow-sm active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>Распознать речь</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {/* Clean secondary option */}
              <button
                type="button"
                disabled={!videoId}
                onClick={handleLocalTranscribe}
                className="w-full py-2 text-slate-500 hover:text-slate-800 text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Альтернативный метод: локальная обработка
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
