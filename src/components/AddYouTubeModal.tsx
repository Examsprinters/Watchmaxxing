import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  X, 
  Youtube, 
  Instagram,
  Loader2, 
  Clipboard, 
  AlertCircle, 
  ArrowRight, 
  Check, 
  Play
} from 'lucide-react';
import { TranscriptSegment, TranscribeProgress } from 'browser-whisper';
import { extractYouTubeId, fetchYouTubeMeta, getYouTubeThumbnail } from '../utils/youtubeService';
import { extractInstagramId, isInstagramUrl, fetchInstagramMeta } from '../utils/instagramService';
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
    isInstagram?: boolean;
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

function cleanTitleString(title: string | null | undefined, videoId?: string | null, isInstagram = false): string {
  if (!title) {
    if (isInstagram) return `Instagram Reel (${videoId || ''})`;
    return videoId === 'SAkAf-Xloho' ? 'Modern Family | The Best Advice from Phil Dunphy' : 'YouTube видео';
  }
  if (videoId === 'SAkAf-Xloho' || title.includes('SAkAf-Xloho')) {
    return 'Modern Family | The Best Advice from Phil Dunphy';
  }
  const cleaned = title
    .replace(/^[oO]?uTube [Vv]ideo \([a-zA-Z0-9_-]+\)$/i, '')
    .replace(/^YouTube [Vv]ideo \([a-zA-Z0-9_-]+\)$/i, '')
    .trim();
  return cleaned || (isInstagram ? `Instagram Reel (${videoId || ''})` : 'YouTube видео');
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
  const [isInstagramMedia, setIsInstagramMedia] = useState<boolean>(false);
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
          (ep as any).instagramId === videoId ||
          (ep.videoUrl && ep.videoUrl.includes(videoId)) ||
          ep.id === `lesson-yt-${videoId}` ||
          ep.id === `lesson-ig-${videoId}` ||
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
      setIsInstagramMedia(false);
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

  // Auto parse YouTube / Instagram URL & fetch metadata
  useEffect(() => {
    if (!url.trim()) {
      setVideoId(null);
      setThumbnail('');
      setTitle('');
      setChannelName('');
      setIsInstagramMedia(false);
      setError(null);
      return;
    }

    // 1. Check Instagram URL
    const igId = extractInstagramId(url);
    if (igId) {
      setVideoId(igId);
      setIsInstagramMedia(true);
      setIsLoadingMeta(true);
      setError(null);

      let isMounted = true;
      fetchInstagramMeta(url)
        .then((meta) => {
          if (!isMounted) return;
          setIsLoadingMeta(false);
          if (meta) {
            setTitle(meta.title);
            if (meta.author) setChannelName(meta.author);
            if (meta.thumbnail) setThumbnail(meta.thumbnail);
          }
        })
        .catch(() => {
          if (!isMounted) return;
          setIsLoadingMeta(false);
          setTitle(`Instagram Reel (${igId})`);
        });

      return () => {
        isMounted = false;
      };
    }

    // 2. Check YouTube URL
    const ytId = extractYouTubeId(url);
    if (ytId) {
      setVideoId(ytId);
      setIsInstagramMedia(false);
      const defaultThumb = getYouTubeThumbnail(ytId, 'hq');
      setThumbnail(defaultThumb);
      setIsLoadingMeta(true);
      setError(null);

      let isMounted = true;
      fetchYouTubeMeta(url)
        .then((meta) => {
          if (!isMounted) return;
          setIsLoadingMeta(false);
          if (meta) {
            const clean = cleanTitleString(meta.title, ytId, false);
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
          setTitle(cleanTitleString(null, ytId, false));
        });

      return () => {
        isMounted = false;
      };
    }

    setVideoId(null);
    setIsInstagramMedia(false);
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
      setError('Вставьте корректную ссылку на видео из YouTube или Instagram');
      return;
    }

    if (existingLessonMatch) {
      if (onSelectExistingLesson) {
        onSelectExistingLesson(existingLessonMatch.episode);
        onClose();
      }
      return;
    }

    const resolvedTitle = cleanTitleString(title, videoId, isInstagramMedia);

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
        const audioRes = await fetch(`/api/youtube/audio?id=${videoId}&url=${encodeURIComponent(url)}`);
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
      const MAX_VERCEL_BODY = 4 * 1024 * 1024; // 4MB safe threshold for Vercel serverless body

      if (audioBlob && audioBlob.size > 1000 && audioBlob.size < MAX_VERCEL_BODY) {
        try {
          dgRes = await fetch(`/api/deepgram/transcribe?videoId=${videoId}&url=${encodeURIComponent(url)}`, {
            method: 'POST',
            headers: {
              'Content-Type': audioBlob.type || 'audio/mpeg',
            },
            body: audioBlob,
          });
          // If Vercel returned 413 Payload Too Large, retry via server-side URL resolution
          if (dgRes.status === 413) {
            dgRes = await fetch(`/api/deepgram/transcribe`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ videoId, url }),
            });
          }
        } catch {
          dgRes = await fetch(`/api/deepgram/transcribe`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoId, url }),
          });
        }
      } else {
        dgRes = await fetch(`/api/deepgram/transcribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ videoId, url }),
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
          url: isInstagramMedia ? `/api/instagram/stream?id=${videoId}` : `https://www.youtube.com/watch?v=${videoId}`,
          title: resolvedTitle,
          videoId,
          thumbnail: thumbnail || (isInstagramMedia ? '' : getYouTubeThumbnail(videoId, 'hq')),
          segments: dgData.segments,
          addToCollection: true,
          isInstagram: isInstagramMedia,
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
      setError('Вставьте корректную ссылку на видео из YouTube или Instagram');
      return;
    }

    const resolvedTitle = cleanTitleString(title, videoId, isInstagramMedia);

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
        const audioRes = await fetch(`/api/youtube/audio?id=${videoId}&url=${encodeURIComponent(url)}`);
        if (!audioRes.ok) {
          throw new Error('Не удалось извлечь звук видео');
        }
        audioBlob = await audioRes.blob();
      } catch (e: any) {
        throw new Error('Не удалось загрузить аудиодорожку для локального распознавания.');
      }

      if (isCancelledRef.current || !audioBlob) return;

      const audioFile = new File([audioBlob], `${videoId}.wav`, { type: audioBlob.type || 'audio/wav' });

      setProcessStage('processing');
      setProgressPercent(35);
      setStatusMessage('Инициализация модели Whisper в браузере...');

      const chosenModel = accuracyTier === 'high' ? 'whisper-small' : 'whisper-base';

      const result = await transcribeMediaFileInBrowser({
        file: audioFile,
        model: chosenModel,
        language: 'en',
        onProgress: (prog: TranscribeProgress) => {
          if (isCancelledRef.current) return;
          if (typeof prog.progress === 'number') {
            setProgressPercent(Math.max(35, Math.min(96, Math.round(prog.progress * 100))));
          }
          if (prog.stage) {
            setStatusMessage(`Обработка: ${prog.stage}`);
          }
        },
        onSegment: (seg: TranscriptSegment) => {
          if (isCancelledRef.current) return;
          setLiveSegments((prev) => [...prev, seg]);
        },
      });

      if (isCancelledRef.current) return;

      if (!result.segments || result.segments.length === 0) {
        throw new Error('Whisper не обнаружил речь в аудиодорожке.');
      }

      const dictationSegments = result.segments;

      setProcessStage('done');
      setProgressPercent(100);
      setStatusMessage(`Готово! Распознано ${dictationSegments.length} предложений. Открываем плеер...`);

      setTimeout(() => {
        onOpenYouTube({
          url: isInstagramMedia ? `/api/instagram/stream?id=${videoId}` : `https://www.youtube.com/watch?v=${videoId}`,
          title: resolvedTitle,
          videoId,
          thumbnail: thumbnail || (isInstagramMedia ? '' : getYouTubeThumbnail(videoId, 'hq')),
          segments: dictationSegments,
          addToCollection: true,
          isInstagram: isInstagramMedia,
        });
        onClose();
      }, 300);
    } catch (err: any) {
      if (isCancelledRef.current) return;
      console.error('Local transcribe failed:', err);
      setError(err?.message || 'Ошибка распознавания в браузере. Попробуйте быстрый серверный режим.');
      setProcessStage('idle');
      setIsProcessing(false);
    }
  };

  const resolvedDisplayTitle = cleanTitleString(title, videoId, isInstagramMedia);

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
            <div className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs ${
              isInstagramMedia
                ? 'bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 text-white'
                : 'bg-red-500/10 text-red-600'
            }`}>
              {isInstagramMedia ? (
                <Instagram className="w-5 h-5 stroke-[2.2]" />
              ) : (
                <Youtube className="w-5 h-5 fill-current" />
              )}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 tracking-tight leading-tight">
                Добавить видео
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 font-normal">
                {isInstagramMedia ? 'Instagram Reel или Post' : 'По ссылке из YouTube или Instagram'}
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
                placeholder="Вставьте ссылку на YouTube или Instagram..."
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
                  <div className={`w-full h-full flex items-center justify-center ${
                    isInstagramMedia 
                      ? 'bg-gradient-to-tr from-amber-500 via-rose-500 to-purple-600 text-white' 
                      : 'bg-slate-900 text-white/40'
                  }`}>
                    {isInstagramMedia ? (
                      <Instagram className="w-6 h-6 stroke-[2.2]" />
                    ) : (
                      <Youtube className="w-6 h-6 fill-current" />
                    )}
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
                    {channelName || (isInstagramMedia ? 'Instagram' : 'YouTube')}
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
            <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-900 text-xs flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <Check className="w-4 h-4 text-amber-600 shrink-0" />
                <span className="truncate">Это видео уже есть в вашей коллекции!</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (onSelectExistingLesson) {
                    onSelectExistingLesson(existingLessonMatch.episode);
                    onClose();
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-medium text-[11px] shrink-0 cursor-pointer transition-colors shadow-2xs"
              >
                Открыть
              </button>
            </div>
          )}

          {/* Processing Progress Overlay */}
          {isProcessing && (
            <div className="p-4 rounded-2xl bg-slate-900 text-white space-y-3 shadow-md animate-in fade-in duration-200">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-200 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-400" />
                  {statusMessage || 'Обработка...'}
                </span>
                <span className="text-slate-400 font-mono text-[11px]">
                  {progressPercent}% · {elapsedSeconds}с
                </span>
              </div>

              {/* Progress bar */}
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-400 to-amber-500 transition-all duration-300 rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Real-time speech stream snippet */}
              {liveSegments.length > 0 && (
                <div
                  ref={liveListRef}
                  className="max-h-24 overflow-y-auto space-y-1 pr-1 font-mono text-[11px] text-slate-300 scrollbar-thin"
                >
                  {liveSegments.slice(-4).map((s, idx) => (
                    <div key={idx} className="flex gap-2 items-start py-0.5 border-b border-white/5 last:border-none">
                      <span className="text-amber-400/80 text-[10px] shrink-0 pt-0.5">
                        {formatSRTTimestamp(s.start)}
                      </span>
                      <span className="line-clamp-1">{s.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200/80 text-red-700 text-xs flex items-start gap-2.5 animate-in fade-in duration-150">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
              <div className="flex-1">
                <p className="font-medium">{error}</p>
                <p className="text-[11px] text-red-600/80 mt-0.5">
                  Вы также можете попробовать распознать локально в браузере или добавить другое видео.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-slate-200/50 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleCancelOrClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
          >
            Отмена
          </button>

          <div className="flex items-center gap-2">
            {/* Fallback Local Button */}
            <button
              type="button"
              disabled={isProcessing || !videoId}
              onClick={handleLocalTranscribe}
              className="px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/60 transition-colors cursor-pointer disabled:opacity-40"
              title="Локальное распознавание прямо в браузере через Whisper"
            >
              Локально
            </button>

            {/* Primary Action Button */}
            <button
              type="button"
              disabled={isProcessing || !videoId}
              onClick={handlePrimaryTranscribe}
              className={`px-5 py-2 rounded-xl text-xs font-semibold text-white shadow-md active:scale-95 transition-all cursor-pointer flex items-center gap-2 disabled:opacity-40 disabled:pointer-events-none ${
                isInstagramMedia
                  ? 'bg-gradient-to-r from-amber-500 via-rose-500 to-purple-600 hover:opacity-95'
                  : 'bg-slate-900 hover:bg-black'
              }`}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Обработка...</span>
                </>
              ) : (
                <>
                  <span>{existingLessonMatch ? 'Открыть' : 'Распознать и открыть'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
