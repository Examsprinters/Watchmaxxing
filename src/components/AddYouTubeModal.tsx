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
  Play,
  FileText
} from 'lucide-react';
import { TranscriptSegment, TranscribeProgress } from 'browser-whisper';
import { extractYouTubeId, fetchYouTubeMeta, getYouTubeThumbnail, fetchYouTubeSubtitlesClientSide } from '../utils/youtubeService';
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

function parseSrtOrVtt(content: string): DictationSegment[] {
  if (!content) return [];
  const lines = content.split(/\r?\n/);
  const segments: Array<{ start: number; end: number; text: string }> = [];

  const timeRegex = /(\d{2}:\d{2}:\d{2}[\.,]\d{3}|\d{2}:\d{2}[\.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[\.,]\d{3}|\d{2}:\d{2}[\.,]\d{3})/;

  const parseSec = (t: string) => {
    const parts = t.replace(',', '.').split(':');
    if (parts.length === 3) return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
    return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
  };

  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(timeRegex);
    if (match) {
      const start = parseSec(match[1]);
      const end = parseSec(match[2]);
      let textLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && lines[j].trim() !== '' && !lines[j].match(timeRegex)) {
        const cleaned = lines[j].replace(/<[^>]+>/g, '').trim();
        if (cleaned) textLines.push(cleaned);
        j++;
      }
      const text = textLines.join(' ').trim();
      if (text && end > start) {
        segments.push({ start, end, text });
      }
    }
  }

  return convertToDictationSegments(segments);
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
  const [videoId, setVideoId] = useState<string | null>(null);
  const [thumbnail, setThumbnail] = useState<string>('');
  const [modelTier, setModelTier] = useState<'fast' | 'quality'>('fast');

  // Loading & transcription progress state
  const [isLoadingMeta, setIsLoadingMeta] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processStage, setProcessStage] = useState<'idle' | 'checking' | 'downloading_audio' | 'loading_model' | 'transcribing' | 'done'>('idle');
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
          setTitle(meta.title || `YouTube Video (${id})`);
          if (meta.thumbnail) setThumbnail(meta.thumbnail);
        }
      })
      .catch(() => {
        if (!isMounted) return;
        setIsLoadingMeta(false);
        setTitle(`YouTube Video (${id})`);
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

  // Helper for smooth continuous progress updates
  const setSmoothProgress = (targetPct: number, maxLimit = 98) => {
    setProgressPercent((prev) => {
      if (prev >= targetPct) return prev;
      return Math.min(maxLimit, targetPct);
    });
  };

  // Main Action: Transcribe & Add
  const handleTranscribeAndAdd = async () => {
    if (!url.trim() || !videoId) {
      setError('Пожалуйста, вставьте ссылку на YouTube видео');
      return;
    }

    if (existingLessonMatch) {
      if (onSelectExistingLesson) {
        onSelectExistingLesson(existingLessonMatch.episode);
        onClose();
      }
      return;
    }

    setError(null);
    setIsProcessing(true);
    setProcessStage('checking');
    setProgressPercent(6);
    setStatusMessage('Поиск субтитров YouTube...');
    setLiveSegments([]);
    isCancelledRef.current = false;

    // Start small smooth ticker while connecting
    smoothProgressTimerRef.current = setInterval(() => {
      setProgressPercent((p) => {
        if (p < 30) return p + 1;
        return p;
      });
    }, 250);

    try {
      // Step 1: Check if official studio transcript is already available via backend API
      let officialFound = false;
      try {
        const res = await fetch(`/api/youtube/transcript?videoId=${videoId}`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && Array.isArray(data.segments) && data.segments.length > 0) {
            officialFound = true;
            if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
            setStatusMessage(`Субтитры найдены (${data.segments.length} предложений). Запуск...`);
            setProgressPercent(100);
            setProcessStage('done');

            setTimeout(() => {
              onOpenYouTube({
                url: `https://www.youtube.com/watch?v=${videoId}`,
                title: title || `YouTube Video (${videoId})`,
                videoId,
                thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
                segments: convertToDictationSegments(data.segments),
                addToCollection: true,
              });
              onClose();
            }, 300);
            return;
          }
        }
      } catch {
        // Fall back to client-side subtitle extraction
      }

      if (isCancelledRef.current) return;

      // Step 1.5: Client-side direct YouTube subtitle extraction via browser CORS proxy
      try {
        setStatusMessage('Поиск официальных или авто-субтитров YouTube...');
        const clientSegments = await fetchYouTubeSubtitlesClientSide(videoId);
        if (clientSegments && clientSegments.length > 0) {
          if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
          setStatusMessage(`Субтитры загружены (${clientSegments.length} предложений). Запуск...`);
          setProgressPercent(100);
          setProcessStage('done');

          setTimeout(() => {
            onOpenYouTube({
              url: `https://www.youtube.com/watch?v=${videoId}`,
              title: title || `YouTube Video (${videoId})`,
              videoId,
              thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
              segments: convertToDictationSegments(clientSegments),
              addToCollection: true,
            });
            onClose();
          }, 300);
          return;
        }
      } catch (clientErr) {
        console.warn('Client subtitle fetch warning:', clientErr);
      }

      if (isCancelledRef.current) return;

      // Step 2: Download Audio Stream from YouTube via secure server endpoint /api/youtube/audio
      setProcessStage('downloading_audio');
      setSmoothProgress(20);
      setStatusMessage('Загрузка аудиопотока...');

      let audioBlob: Blob | null = null;

      try {
        const audioRes = await fetch(`/api/youtube/audio?id=${videoId}`);
        if (audioRes.ok) {
          const resBlob = await audioRes.blob();
          if (resBlob.size > 1000) {
            audioBlob = resBlob;
          }
        } else {
          let errJson: any = null;
          try { errJson = await audioRes.json(); } catch {}
          if (errJson?.error) {
            console.warn('Audio endpoint error:', errJson.error);
          }
        }
      } catch (err) {
        console.warn('Server audio proxy fetch warning:', err);
      }

      if (!audioBlob || audioBlob.size < 1000) {
        if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
        throw new Error('Не удалось извлечь аудиозапись через RapidAPI. Проверьте, добавлен ли RAPIDAPI_KEY в Vercel Environment Variables и выполнен ли Redeploy.');
      }

      if (isCancelledRef.current) return;
      if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);

      // Step 3: Run in-browser Whisper speech recognition
      setProcessStage('loading_model');
      setProgressPercent(36);
      const chosenModel = modelTier === 'fast' ? 'whisper-base' : 'whisper-small';
      const modelLabel = modelTier === 'fast' ? 'Whisper Base (~136 МБ)' : 'Whisper Small (~510 МБ)';
      setStatusMessage(`Инициализация нейросети ${modelLabel}...`);

      const result = await transcribeMediaFileInBrowser({
        file: audioBlob,
        model: chosenModel,
        language: 'en',
        onProgress: (p: TranscribeProgress) => {
          if (isCancelledRef.current) return;
          if (p.stage === 'loading') {
            setProcessStage('loading_model');
            const pct = Math.min(46, Math.round(36 + p.progress * 10));
            setProgressPercent(pct);
            setStatusMessage(`Подготовка AI модели (${Math.round(p.progress * 100)}%)...`);
          } else if (p.stage === 'decoding') {
            setProcessStage('loading_model');
            setProgressPercent(48);
            setStatusMessage('Декодирование аудио...');
          } else if (p.stage === 'transcribing') {
            setProcessStage('transcribing');
            // Smoothly map 48% -> 96%
            const pct = Math.min(96, Math.round(48 + p.progress * 48));
            setProgressPercent(pct);
            setStatusMessage(`Распознавание речи (${Math.round(p.progress * 100)}%)...`);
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

      // Automatically launch player with recognized segments
      setTimeout(() => {
        onOpenYouTube({
          url: `https://www.youtube.com/watch?v=${videoId}`,
          title: title || `YouTube Video (${videoId})`,
          videoId,
          thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
          segments: result.segments,
          addToCollection: true,
        });
        onClose();
      }, 400);
    } catch (err: any) {
      if (smoothProgressTimerRef.current) clearInterval(smoothProgressTimerRef.current);
      console.warn('YouTube Whisper error:', err);
      setError(err?.message || 'Не удалось распознать видео. Попробуйте еще раз.');
      setProcessStage('idle');
      setIsProcessing(false);
    }
  };

  // Handle local file upload (.mp3, .m4a, .wav, .srt, .vtt)
  const handleLocalFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setIsProcessing(true);
    setProcessStage('loading_model');
    setProgressPercent(10);
    setStatusMessage(`Чтение файла ${file.name}...`);

    try {
      // Check if subtitle file (.srt / .vtt)
      if (file.name.endsWith('.srt') || file.name.endsWith('.vtt')) {
        const text = await file.text();
        const segments = parseSrtOrVtt(text);
        if (segments.length === 0) {
          throw new Error('Не удалось прочитать субтитры из этого файла. Проверьте формат SRT.');
        }

        const cleanId = videoId || extractYouTubeId(url) || 'local-file';
        onOpenYouTube({
          url: url.trim() || `https://www.youtube.com/watch?v=${cleanId}`,
          title: title || file.name.replace(/\.[^/.]+$/, ''),
          videoId: cleanId,
          thumbnail: thumbnail || (cleanId !== 'local-file' ? getYouTubeThumbnail(cleanId, 'hq') : ''),
          segments,
          addToCollection: true,
        });
        onClose();
        return;
      }

      // Audio / Video file -> Transcribe with Whisper
      const chosenModel = modelTier === 'fast' ? 'whisper-base' : 'whisper-small';
      const modelLabel = modelTier === 'fast' ? 'Whisper Base (~136 МБ)' : 'Whisper Small (~510 МБ)';
      setStatusMessage(`Запуск нейросети ${modelLabel} для файла ${file.name}...`);

      const result = await transcribeMediaFileInBrowser({
        file,
        model: chosenModel,
        language: 'en',
        onProgress: (p: TranscribeProgress) => {
          setStatusMessage('Распознавание речи через Whisper...');
          const pct = typeof p.progress === 'number' ? (p.progress <= 1 ? Math.round(p.progress * 100) : Math.round(p.progress)) : 20;
          setProgressPercent(Math.min(98, Math.max(10, pct)));
        },
        onSegment: (seg: any) => {
          setLiveSegments(prev => [...prev, {
            id: `seg-${prev.length + 1}`,
            start: seg.start,
            end: seg.end,
            text: seg.text,
          }]);
        },
      });

      if (!result.segments || result.segments.length === 0) {
        throw new Error('Нейросеть не смогла распознать речь в этом файле.');
      }

      const cleanId = videoId || extractYouTubeId(url) || 'local-file';
      onOpenYouTube({
        url: url.trim() || `https://www.youtube.com/watch?v=${cleanId}`,
        title: title || file.name.replace(/\.[^/.]+$/, ''),
        videoId: cleanId,
        thumbnail: thumbnail || (cleanId !== 'local-file' ? getYouTubeThumbnail(cleanId, 'hq') : ''),
        segments: result.segments,
        addToCollection: true,
      });
      onClose();
    } catch (err: any) {
      console.warn('Local file processing error:', err);
      setError(err?.message || 'Ошибка обработки файла.');
      setIsProcessing(false);
      setProcessStage('idle');
    }
  };

  const formatTimer = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200"
      onClick={!isProcessing ? onClose : undefined}
    >
      <div 
        className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 text-slate-900 p-5 sm:p-6 select-none overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-red-600 text-white flex items-center justify-center shadow-xs">
              <Youtube className="w-5 h-5 fill-current" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 leading-tight">
                Добавить видео из YouTube
              </h2>
              <p className="text-[11px] text-slate-500">Автоматическое распознавание субтитров</p>
            </div>
          </div>
          <button
            onClick={handleCancelOrClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-all cursor-pointer"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="py-4 space-y-3.5">
          {/* Input with Paste button */}
          <div className="space-y-1.5">
            <div className="relative flex items-center">
              <input
                id="youtube-url-input"
                type="text"
                autoFocus
                disabled={isProcessing}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Вставьте ссылку на YouTube видео..."
                className="w-full pl-3.5 pr-32 py-3 bg-slate-50 border border-slate-300 rounded-2xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-red-500/20 focus:border-red-600 transition-all font-mono disabled:opacity-50"
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={handlePasteClipboard}
                className="absolute right-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 active:scale-95 text-slate-800 border border-slate-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shadow-xs disabled:opacity-50"
              >
                <Clipboard className="w-3.5 h-3.5 text-red-600" />
                <span>Вставить</span>
              </button>
            </div>

            {/* Quick sample link or Local file upload */}
            <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 pt-0.5">
              {!url ? (
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <span className="text-slate-400">Пример:</span>
                  <button
                    type="button"
                    onClick={() => setUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')}
                    className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer"
                  >
                    Rick Astley
                  </button>
                </div>
              ) : <div />}

              <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-[11px] font-semibold text-slate-700 cursor-pointer transition-all">
                <FileText className="w-3.5 h-3.5 text-red-600" />
                <span>Загрузить .mp3 / .srt файл</span>
                <input
                  type="file"
                  accept="audio/*,video/*,.srt,.vtt,.mp3,.m4a,.wav"
                  onChange={handleLocalFileSelect}
                  disabled={isProcessing}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Model Quality / Speed Selector (Быстрее vs Точнее) */}
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <span className="text-xs font-bold text-slate-900 block leading-tight">
                Модель распознавания
              </span>
              <span className="text-[11px] text-slate-500 block leading-tight mt-0.5">
                {modelTier === 'fast'
                  ? 'Быстрее (Whisper Base, ~136 МБ)'
                  : 'Точнее — более крутая модель (Whisper Small, ~510 МБ)'}
              </span>
            </div>
            <div className="flex items-center bg-slate-200/90 p-1 rounded-xl shrink-0">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setModelTier('fast')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  modelTier === 'fast'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Быстрее
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => setModelTier('quality')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  modelTier === 'quality'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Точнее
              </button>
            </div>
          </div>

          {/* Video Preview Card */}
          {videoId && (
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex gap-3 items-center animate-in fade-in duration-150">
              <div className="relative w-24 h-16 rounded-xl overflow-hidden bg-slate-900 shrink-0 shadow-xs">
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
                  <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                  {title || `Видео ID: ${videoId}`}
                </p>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-red-100 text-red-700 font-semibold">
                    YouTube
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 font-mono">
                    1 мин видео ≈ 4–8 сек
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Already in collection Notice */}
          {existingLessonMatch && (
            <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-1.5 animate-in fade-in">
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-4 h-4 text-amber-700 shrink-0" />
                <span>Это видео уже добавлено в вашу коллекцию</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                «{existingLessonMatch.episode.title}» уже есть в ваших материалах. Дубликат создавать не нужно.
              </p>
            </div>
          )}

          {/* Real-time Progress Bar with continuous smooth increment */}
          {isProcessing && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="w-4 h-4 text-red-600 animate-spin shrink-0" />
                  <span className="truncate">{statusMessage}</span>
                </div>
                <div className="flex items-center gap-2 font-mono shrink-0 ml-2">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatTimer(elapsedSeconds)}
                  </span>
                  <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded-lg border border-slate-200 text-xs shadow-2xs">
                    {progressPercent}%
                  </span>
                </div>
              </div>

              {/* Smooth Progress Bar with clean transition */}
              <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                <div 
                  className="h-full bg-red-600 rounded-full transition-all duration-300 ease-out shadow-xs"
                  style={{ width: `${Math.max(4, Math.min(100, progressPercent))}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono pt-0.5">
                <span>1 мин видео ≈ 4–8 сек</span>
                <button
                  type="button"
                  onClick={handleCancelOrClose}
                  className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-sans font-semibold cursor-pointer transition-colors text-xs flex items-center gap-1"
                >
                  <X className="w-3 h-3" />
                  <span>Остановить и закрыть</span>
                </button>
              </div>
            </div>
          )}

          {/* Live Recognized Subtitle Phrases Stream */}
          {liveSegments.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-slate-600" />
                  <span>Распознанные фразы ({liveSegments.length}):</span>
                </span>
                {processStage === 'done' && (
                  <span className="text-[11px] text-emerald-700 font-bold flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    Готово
                  </span>
                )}
              </div>

              <div 
                ref={liveListRef}
                className="max-h-28 overflow-y-auto p-2.5 bg-slate-50 border border-slate-200 rounded-2xl space-y-1 text-xs font-mono"
              >
                {liveSegments.map((seg, idx) => (
                  <div key={idx} className="flex items-baseline gap-2 text-slate-800 pb-1 border-b border-slate-100 last:border-b-0">
                    <span className="text-[10px] text-red-600 font-bold shrink-0">
                      [{formatSRTTimestamp(seg.start).slice(3, 8)} - {formatSRTTimestamp(seg.end).slice(3, 8)}]
                    </span>
                    <span className="font-sans text-xs text-slate-900 truncate">{seg.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs space-y-2 animate-in fade-in">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                <div className="flex-1 font-medium leading-relaxed">
                  <span>{error}</span>
                </div>
              </div>

              {/* Direct fallback action when audio stream cannot be extracted */}
              {videoId && (
                <div className="pt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenYouTube({
                        url: `https://www.youtube.com/watch?v=${videoId}`,
                        title: title || `YouTube Video (${videoId})`,
                        videoId,
                        thumbnail: thumbnail || getYouTubeThumbnail(videoId, 'hq'),
                        segments: [],
                        addToCollection: true,
                      });
                      onClose();
                    }}
                    className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 text-white font-bold text-xs shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-amber-400" />
                    <span>Открыть видео в плеере без субтитров</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer: Action Buttons */}
        <div className="pt-2 shrink-0 space-y-1.5">
          {existingLessonMatch ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelOrClose}
                className="py-3.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-600 font-bold text-xs sm:text-sm transition-all cursor-pointer shrink-0"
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
                className="flex-1 py-3.5 px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs sm:text-sm shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Открыть видео</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : isProcessing ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelOrClose}
                className="w-full py-3.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-700 font-bold text-xs sm:text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-slate-200"
              >
                <X className="w-4 h-4" />
                <span>Отменить и закрыть</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCancelOrClose}
                className="py-3.5 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 active:bg-slate-300 text-slate-600 font-bold text-xs sm:text-sm transition-all cursor-pointer shrink-0 border border-slate-200"
              >
                Закрыть
              </button>
              <button
                type="button"
                disabled={!videoId}
                onClick={handleTranscribeAndAdd}
                className={`flex-1 py-3.5 px-5 rounded-2xl font-bold text-xs sm:text-sm text-white shadow-md transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer ${
                  !videoId
                    ? 'bg-slate-200 shadow-none cursor-not-allowed text-slate-400'
                    : 'bg-red-600 hover:bg-red-700 active:bg-red-800 shadow-red-600/20 active:scale-[0.98]'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Распознать субтитры и добавить</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}
          {!isProcessing && videoId && (
            <p className="text-[11px] text-center text-slate-400">
              Скорость: 1 минута видео занимает ≈ 4–8 секунд распознавания
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
