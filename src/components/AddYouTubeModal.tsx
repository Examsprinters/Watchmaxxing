import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { 
  X, 
  Youtube, 
  Loader2, 
  Clipboard, 
  AlertCircle, 
  ArrowRight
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
  checkBrowserWhisperCapabilities();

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

    // Check YouTube URL
    const ytId = extractYouTubeId(url);
    if (ytId) {
      setVideoId(ytId);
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
            const clean = cleanTitleString(meta.title, ytId);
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
          setTitle(cleanTitleString(null, ytId));
        });

      return () => {
        isMounted = false;
      };
    }

    setVideoId(null);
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

  const executeTranscribe = async (options: { forceDeepgram: boolean }) => {
    if (!url.trim() || !videoId) {
      setError('Вставьте корректную ссылку на видео из YouTube');
      return;
    }

    if (existingLessonMatch && !options.forceDeepgram) {
      if (onSelectExistingLesson) {
        onSelectExistingLesson(existingLessonMatch.episode);
        onClose();
      }
      return;
    }

    const resolvedTitle = cleanTitleString(title, videoId);

    setError(null);
    setIsProcessing(true);
    setProcessStage('processing');
    setProgressPercent(20);
    setStatusMessage(options.forceDeepgram ? 'Запуск распознавания Deepgram AI...' : 'Загрузка субтитров YouTube...');
    setLiveSegments([]);
    isCancelledRef.current = false;

    // Smooth ticker
    smoothProgressTimerRef.current = setInterval(() => {
      setProgressPercent((p) => (p < 85 ? p + 2 : p));
    }, 200);

    try {
      if (isCancelledRef.current) return;

      let dgRes: Response | null = null;
      let lastErr: any = null;

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          if (attempt > 1) {
            setStatusMessage('Повторная попытка...');
            await new Promise((r) => setTimeout(r, 1000));
          }
          if (isCancelledRef.current) return;

          const res = await fetch(`/api/deepgram/transcribe`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ videoId, url, forceDeepgram: options.forceDeepgram }),
          });

          if (res.ok) {
            dgRes = res;
            break;
          } else {
            let errJson: any = null;
            try { errJson = await res.json(); } catch {}
            lastErr = new Error(errJson?.error || `Сервер вернул ошибку (${res.status})`);
          }
        } catch (fetchErr: any) {
          lastErr = fetchErr;
        }
      }

      if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);

      if (!dgRes || !dgRes.ok) {
        throw lastErr || new Error('Ошибка связи с сервером распознавания.');
      }

      const dgData = await dgRes.json();
      if (!dgData?.segments || dgData.segments.length === 0) {
        throw new Error('Не удалось найти субтитры или распознать речь в этом видео.');
      }

      if (isCancelledRef.current) return;

      setProcessStage('done');
      setProgressPercent(100);
      const isCaptions = dgData.source === 'rapidapi-captions';
      setStatusMessage(isCaptions ? `Готово! Субтитры загружены (${dgData.segments.length} предложений).` : `Готово! Распознано ${dgData.segments.length} предложений через Deepgram.`);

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
      setError(err?.message || 'Не удалось загрузить субтитры / распознать видео.');
      setProcessStage('idle');
      setIsProcessing(false);
    }
  };

  const handleLoadSubtitles = () => executeTranscribe({ forceDeepgram: false });
  const handleDeepgramTranscribe = () => executeTranscribe({ forceDeepgram: true });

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
        const audioRes = await fetch(`/api/youtube/audio?id=${videoId}&url=${encodeURIComponent(url)}`);
        if (!audioRes.ok) {
          let errJson: any = null;
          try { errJson = await audioRes.json(); } catch {}
          throw new Error(errJson?.error || 'Не удалось извлечь звук видео');
        }
        audioBlob = await audioRes.blob();
      } catch (e: any) {
        throw new Error(e?.message || 'Не удалось загрузить аудиодорожку для локального распознавания.');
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
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title: resolvedTitle,
          videoId,
          thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
          segments: dictationSegments,
          addToCollection: true,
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
            <div className="w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 shadow-2xs bg-red-500/10 text-red-600">
              <Youtube className="w-5 h-5 fill-current" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 tracking-tight leading-tight">
                Добавить YouTube видео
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
              Ссылка на YouTube видео
            </label>
            <div className="relative flex items-center bg-slate-100/70 border border-slate-200/80 rounded-2xl p-1.5 focus-within:ring-2 focus-within:ring-slate-900/10 focus-within:border-slate-400 transition-all">
              <input
                id="youtube-url-input"
                type="text"
                autoFocus
                disabled={isProcessing}
                value={url ?? ''}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Вставьте ссылку на YouTube (youtube.com/watch?v=...)"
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
                    <Youtube className="w-6 h-6 fill-current" />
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
                Высокая точность
              </button>
            </div>
          </div>

          {/* Error Message */}
          {error && (
            <div className="p-3 bg-red-50/80 border border-red-200/60 rounded-2xl flex items-start gap-2.5 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500 mt-0.5" />
              <div className="flex-1 leading-relaxed">{error}</div>
            </div>
          )}

          {/* Processing Status & Progress */}
          {isProcessing && (
            <div className="space-y-2.5 pt-1 animate-in fade-in duration-150">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-600 font-medium">
                  {statusMessage || 'Обработка...'}
                </span>
                <span className="text-slate-400 font-mono text-[11px]">
                  {progressPercent}% · {elapsedSeconds}с
                </span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden border border-slate-200/50">
                <div 
                  className="bg-slate-900 h-full rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Live recognized sentences scroll preview */}
              {liveSegments.length > 0 && (
                <div 
                  ref={liveListRef}
                  className="max-h-24 overflow-y-auto space-y-1 p-2 bg-slate-50/80 rounded-xl border border-slate-200/60 text-[11px] text-slate-700"
                >
                  {liveSegments.map((s, idx) => (
                    <div key={idx} className="flex gap-2">
                      <span className="text-slate-400 font-mono shrink-0">
                        {formatSRTTimestamp(s.start)}
                      </span>
                      <span className="line-clamp-1">{s.text}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200/50 shrink-0">
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleCancelOrClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            Отмена
          </button>

          <div className="flex items-center gap-2">
            {/* Load YouTube Subtitles Button */}
            <button
              type="button"
              disabled={isProcessing || !videoId}
              onClick={handleLoadSubtitles}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200/80 transition-all cursor-pointer disabled:opacity-40 active:scale-95"
              title="Загрузить готовые субтитры YouTube"
            >
              {isProcessing ? 'Загрузка...' : 'Загрузить субтитры'}
            </button>

            {/* Deepgram Transcribe Button */}
            <button
              type="button"
              disabled={isProcessing || !videoId}
              onClick={handleDeepgramTranscribe}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-md active:scale-95 transition-all cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:pointer-events-none bg-slate-900 hover:bg-black"
              title="Распознать речь через Deepgram AI"
            >
              {isProcessing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Обработка...</span>
                </>
              ) : (
                <>
                  <span>Распознать через Deepgram</span>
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
