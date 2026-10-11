import React, { useState, useRef, useEffect } from 'react';
import { 
  X, 
  Upload, 
  FileText, 
  Check, 
  AlertCircle,
  Clock,
  HelpCircle,
  Layers,
  ArrowRight,
  FileVideo,
  Loader2,
  ShieldCheck,
  Zap,
  Globe,
  Languages,
  Volume2,
  CheckCircle2,
  Play
} from 'lucide-react';
import { ASRModel, TranscriptSegment, TranscribeProgress } from 'browser-whisper';
import { DictationSegment } from '../types/dictation';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../utils/srtParser';
import { 
  WHISPER_MODELS, 
  checkBrowserWhisperCapabilities, 
  transcribeMediaFileInBrowser,
  formatSRTTimestamp 
} from '../utils/browserWhisperService';

interface QuickSubtitleModalProps {
  isOpen: boolean;
  onClose: () => void;
  videoDuration: number;
  initialFile?: File | null;
  onSaveSegments: (enSegments: DictationSegment[], ruSegments?: DictationSegment[]) => void;
}

export const QuickSubtitleModal: React.FC<QuickSubtitleModalProps> = ({
  isOpen,
  onClose,
  videoDuration,
  initialFile,
  onSaveSegments,
}) => {
  const [activeTab, setActiveTab] = useState<'whisper' | 'paste' | 'upload' | 'autogen'>('whisper');
  const [pastedEnText, setPastedEnText] = useState('');
  const [pastedRuText, setPastedRuText] = useState('');
  const [chunkDuration, setChunkDuration] = useState<number>(5);
  const [error, setError] = useState<string | null>(null);

  // File upload state
  const fileInputEnRef = useRef<HTMLInputElement | null>(null);
  const fileInputRuRef = useRef<HTMLInputElement | null>(null);
  const [enFileName, setEnFileName] = useState<string | null>(null);
  const [ruFileName, setRuFileName] = useState<string | null>(null);
  const [parsedEnSegments, setParsedEnSegments] = useState<DictationSegment[]>([]);
  const [parsedRuSegments, setParsedRuSegments] = useState<DictationSegment[]>([]);

  // Whisper AI tab state
  const [whisperFile, setWhisperFile] = useState<File | null>(initialFile || null);
  const [whisperModel, setWhisperModel] = useState<ASRModel>('whisper-base');
  const [whisperLanguage, setWhisperLanguage] = useState<string>('en');
  const [isWhisperRunning, setIsWhisperRunning] = useState<boolean>(false);
  const [whisperStage, setWhisperStage] = useState<'idle' | 'loading' | 'decoding' | 'transcribing' | 'done'>('idle');
  const [whisperProgress, setWhisperProgress] = useState<number>(0);
  const [whisperStatusText, setWhisperStatusText] = useState<string>('');
  const [whisperElapsedSeconds, setWhisperElapsedSeconds] = useState<number>(0);
  const [whisperLiveSegments, setWhisperLiveSegments] = useState<TranscriptSegment[]>([]);
  const [whisperResultSegments, setWhisperResultSegments] = useState<DictationSegment[]>([]);

  const whisperFileInputRef = useRef<HTMLInputElement | null>(null);
  const whisperStreamListRef = useRef<HTMLDivElement | null>(null);
  const whisperTimerRef = useRef<any>(null);
  const capabilities = useRef(checkBrowserWhisperCapabilities()).current;

  useEffect(() => {
    if (initialFile) {
      setWhisperFile(initialFile);
    }
  }, [initialFile]);

  useEffect(() => {
    if (isWhisperRunning) {
      setWhisperElapsedSeconds(0);
      whisperTimerRef.current = setInterval(() => {
        setWhisperElapsedSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (whisperTimerRef.current) {
        clearInterval(whisperTimerRef.current);
        whisperTimerRef.current = null;
      }
    }
    return () => {
      if (whisperTimerRef.current) clearInterval(whisperTimerRef.current);
    };
  }, [isWhisperRunning]);

  useEffect(() => {
    if (whisperStreamListRef.current) {
      whisperStreamListRef.current.scrollTop = whisperStreamListRef.current.scrollHeight;
    }
  }, [whisperLiveSegments]);

  if (!isOpen) return null;

  const handleParseText = () => {
    setError(null);
    if (!pastedEnText.trim()) {
      setError('Пожалуйста, вставьте текст английских субтитров');
      return;
    }

    try {
      let cues = [];
      const text = pastedEnText.trim();
      if (text.includes('WEBVTT')) {
        cues = parseVTT(text);
      } else if (text.includes('-->')) {
        cues = parseSRT(text);
      } else {
        // Plain text lines: auto-assign timestamps every 5 seconds
        const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
        let curTime = 0;
        cues = lines.map((line, idx) => {
          const start = curTime;
          const end = curTime + chunkDuration;
          curTime = end + 0.5;
          return {
            id: `cue-${idx}`,
            startTime: start,
            endTime: end,
            text: line,
          };
        });
      }

      if (cues.length === 0) {
        setError('Не удалось распознать фразы. Проверьте формат таймкодов (00:00:01 --> 00:00:05) или вставьте текст построчно.');
        return;
      }

      const enSegments = processCuesIntoDictationSegments(cues, { mergeShortSentences: false });

      let ruSegments: DictationSegment[] | undefined;
      if (pastedRuText.trim()) {
        try {
          const ruCues = pastedRuText.includes('WEBVTT') ? parseVTT(pastedRuText) : parseSRT(pastedRuText);
          ruSegments = processCuesIntoDictationSegments(ruCues);
        } catch {}
      }

      onSaveSegments(enSegments, ruSegments);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Ошибка парсинга субтитров');
    }
  };

  const handleFile = (file: File, isRu = false) => {
    const name = file.name.toLowerCase();
    if (!name.endsWith('.srt') && !name.endsWith('.vtt') && !name.endsWith('.txt')) {
      setError('Поддерживаются файлы субтитров формата .srt или .vtt');
      return;
    }
    setError(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      try {
        const isVtt = name.endsWith('.vtt') || content.includes('WEBVTT');
        const cues = isVtt ? parseVTT(content) : parseSRT(content);
        if (cues.length === 0) {
          setError(`В файле ${file.name} не найдено меток времени.`);
          return;
        }

        const segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: false });
        if (isRu) {
          setRuFileName(file.name);
          setParsedRuSegments(segments);
        } else {
          setEnFileName(file.name);
          setParsedEnSegments(segments);
        }
      } catch (err: any) {
        setError(`Ошибка чтения файла ${file.name}: ${err?.message}`);
      }
    };
    reader.readAsText(file);
  };

  const handleApplyUploaded = () => {
    if (parsedEnSegments.length === 0) {
      setError('Сначала выберите файл английских субтитров (.srt или .vtt)');
      return;
    }
    onSaveSegments(parsedEnSegments, parsedRuSegments.length > 0 ? parsedRuSegments : undefined);
    onClose();
  };

  const handleGenerateTimeChunks = () => {
    const totalSec = videoDuration > 0 ? videoDuration : 180;
    const dur = Math.max(3, Math.min(15, chunkDuration));
    const cues = [];
    let cur = 0;
    let idx = 1;

    while (cur < totalSec) {
      const end = Math.min(totalSec, cur + dur);
      cues.push({
        id: `chunk-${idx}`,
        startTime: cur,
        endTime: end,
        text: `[Фраза ${idx} для диктанта]`,
      });
      cur = end;
      idx++;
    }

    const segments = processCuesIntoDictationSegments(cues);
    onSaveSegments(segments);
    onClose();
  };

  const handleRunWhisper = async () => {
    if (!whisperFile) {
      setError('Пожалуйста, выберите видео или аудио файл для распознавания');
      return;
    }

    setError(null);
    setIsWhisperRunning(true);
    setWhisperStage('loading');
    setWhisperProgress(5);
    setWhisperStatusText('Загрузка модели Whisper в браузер...');
    setWhisperLiveSegments([]);
    setWhisperResultSegments([]);

    try {
      const result = await transcribeMediaFileInBrowser({
        file: whisperFile,
        model: whisperModel,
        language: whisperLanguage,
        onProgress: (p: TranscribeProgress) => {
          setWhisperStage(p.stage);
          const percent = Math.min(99, Math.round(p.progress * 100));
          setWhisperProgress(percent);

          if (p.stage === 'loading') {
            setWhisperStatusText(`Загрузка весов модели (${percent}%)...`);
          } else if (p.stage === 'decoding') {
            setWhisperStatusText(`Декодирование аудиопотока (${percent}%)...`);
          } else if (p.stage === 'transcribing') {
            setWhisperStatusText(`Распознавание речи через WebGPU (${percent}%)...`);
          }
        },
        onSegment: (seg: TranscriptSegment) => {
          setWhisperLiveSegments((prev) => [...prev, seg]);
        },
      });

      setWhisperStage('done');
      setWhisperProgress(100);
      setWhisperStatusText('Распознавание завершено!');
      setWhisperResultSegments(result.segments);
    } catch (err: any) {
      console.error('Whisper in QuickSubtitleModal error:', err);
      setError(err?.message || 'Ошибка распознавания речи в браузере.');
      setWhisperStage('idle');
    } finally {
      setIsWhisperRunning(false);
    }
  };

  const handleApplyWhisperResult = () => {
    if (whisperResultSegments.length === 0) return;
    onSaveSegments(whisperResultSegments);
    onClose();
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-200"
      onClick={isWhisperRunning ? undefined : onClose}
    >
      <div 
        className="relative w-full max-w-xl bg-white/95 backdrop-blur-2xl rounded-[32px] shadow-[0_24px_70px_rgba(0,0,0,0.18),0_1px_0_rgba(255,255,255,0.95)_inset] border border-black/[0.08] text-slate-800 p-6 sm:p-7 select-none overflow-hidden max-h-[92vh] flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-black/[0.06] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-2xs">
              <Languages className="w-5 h-5 stroke-[2]" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900 tracking-tight">Субтитры для видео</h2>
              <p className="text-xs text-slate-500 font-normal">Добавьте или распознайте речь прямо в браузере</p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isWhisperRunning}
            className="w-8 h-8 rounded-full bg-black/[0.04] hover:bg-black/[0.08] text-slate-500 hover:text-slate-800 transition-colors flex items-center justify-center cursor-pointer disabled:opacity-40 active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab switcher */}
        <div className="flex p-1 bg-black/[0.04] rounded-xl my-3.5 shrink-0 text-xs font-medium text-slate-600 border border-black/[0.04]">
          <button
            onClick={() => setActiveTab('whisper')}
            className={`flex-1 py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'whisper' ? 'bg-white text-slate-900 shadow-2xs font-semibold' : 'hover:text-slate-900'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
            <span>Whisper</span>
          </button>
          <button
            onClick={() => setActiveTab('paste')}
            className={`flex-1 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'paste' ? 'bg-white text-slate-900 shadow-sm font-bold' : 'hover:text-slate-900'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Вставить текст</span>
          </button>
          <button
            onClick={() => setActiveTab('upload')}
            className={`flex-1 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'upload' ? 'bg-white text-slate-900 shadow-sm font-bold' : 'hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Файлы .srt</span>
          </button>
          <button
            onClick={() => setActiveTab('autogen')}
            className={`flex-1 py-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'autogen' ? 'bg-white text-slate-900 shadow-sm font-bold' : 'hover:text-slate-900'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Тайминг</span>
          </button>
        </div>

        {/* Error notification */}
        {error && (
          <div className="mb-3 p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2 shrink-0 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        {/* Tab 0: Whisper AI in browser */}
        {activeTab === 'whisper' && (
          <div className="flex-1 overflow-y-auto pr-1 space-y-3.5 text-xs">
            <input
              ref={whisperFileInputRef}
              type="file"
              accept="video/*,audio/*,.mp4,.webm,.mkv,.mov,.mp3,.wav,.m4a,.ogg"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  setWhisperFile(e.target.files[0]);
                  setError(null);
                }
                e.target.value = '';
              }}
              className="hidden"
            />

            <div className="p-3 bg-gradient-to-r from-sky-50 to-indigo-50 border border-sky-100 rounded-2xl flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="text-[11px] text-slate-700 font-medium">
                  {capabilities.hasWebGPU 
                    ? 'Аппаратное ускорение WebGPU активно • 100% в браузере' 
                    : 'Режим WebAssembly • локально без отправки на сервер'}
                </span>
              </div>
              <span className="text-[10px] text-sky-700 font-bold bg-white px-2 py-0.5 rounded-full shadow-sm">
                OpenAI Whisper
              </span>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1">
                Видео или аудио файл для распознавания:
              </label>
              <div
                onClick={() => !isWhisperRunning && whisperFileInputRef.current?.click()}
                className={`p-3.5 rounded-2xl border-2 border-dashed transition-all cursor-pointer flex items-center justify-between ${
                  whisperFile ? 'bg-sky-50/60 border-sky-300' : 'bg-slate-50 border-slate-200 hover:border-sky-400'
                } ${isWhisperRunning ? 'pointer-events-none opacity-80' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                    whisperFile ? 'bg-sky-500 text-white' : 'bg-slate-200 text-slate-500'
                  }`}>
                    <FileVideo className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block text-xs truncate max-w-xs">
                      {whisperFile ? whisperFile.name : 'Нажмите, чтобы выбрать файл с компьютера'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {whisperFile ? `${(whisperFile.size / (1024 * 1024)).toFixed(1)} МБ` : 'Поддерживаются MP4, WebM, MKV, MP3, WAV'}
                    </span>
                  </div>
                </div>
                <span className="text-xs text-sky-600 font-semibold underline shrink-0">
                  {whisperFile ? 'Изменить' : 'Выбрать'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Модель:</label>
                <select
                  value={whisperModel}
                  disabled={isWhisperRunning}
                  onChange={(e) => setWhisperModel(e.target.value as ASRModel)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-medium text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                >
                  <option value="whisper-tiny">Whisper Tiny (~64 МБ, Быстрый)</option>
                  <option value="whisper-base">Whisper Base (~136 МБ, Базовый)</option>
                  <option value="whisper-small">Whisper Small (~510 МБ, Точный)</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Язык речи:</label>
                <select
                  value={whisperLanguage}
                  disabled={isWhisperRunning}
                  onChange={(e) => setWhisperLanguage(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-medium text-xs focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
                >
                  <option value="en">English (Английский)</option>
                  <option value="ru">Русский (Russian)</option>
                  <option value="auto">Автоопределение</option>
                </select>
              </div>
            </div>

            {/* Progress status */}
            {isWhisperRunning && (
              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 space-y-2.5 animate-in fade-in">
                <div className="flex items-center justify-between text-xs font-semibold text-sky-900">
                  <div className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 text-sky-600 animate-spin" />
                    <span className="truncate max-w-[220px] sm:max-w-[280px]">{whisperStatusText}</span>
                  </div>
                  <div className="flex items-center gap-2 font-mono">
                    <span className="text-[11px] text-sky-600 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {String(Math.floor(whisperElapsedSeconds / 60)).padStart(2, '0')}:{String(whisperElapsedSeconds % 60).padStart(2, '0')}
                    </span>
                    <span className="font-bold text-sky-700 bg-white px-2 py-0.5 rounded-lg border border-sky-200">
                      {whisperProgress}%
                    </span>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-sky-200/60 overflow-hidden">
                  <div 
                    className="h-full bg-gradient-to-r from-sky-500 to-indigo-600 transition-all duration-300 rounded-full"
                    style={{ width: `${Math.max(5, whisperProgress)}%` }}
                  />
                </div>
              </div>
            )}

            {/* Live stream */}
            {whisperLiveSegments.length > 0 && (
              <div>
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 mb-1">
                  <span>Распознано фраз: {whisperLiveSegments.length}</span>
                  {whisperStage === 'done' && (
                    <span className="text-emerald-600 font-bold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      Готово
                    </span>
                  )}
                </div>
                <div 
                  ref={whisperStreamListRef}
                  className="max-h-36 overflow-y-auto p-2.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1 text-[11px] font-mono"
                >
                  {whisperLiveSegments.map((seg, idx) => (
                    <div key={idx} className="flex items-baseline gap-2 text-slate-800">
                      <span className="text-sky-600 font-bold shrink-0">
                        [{formatSRTTimestamp(seg.start).slice(3, 8)}]
                      </span>
                      <span className="font-sans text-slate-900">{seg.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="pt-2">
              {whisperStage === 'done' ? (
                <button
                  type="button"
                  onClick={handleApplyWhisperResult}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-medium text-xs sm:text-sm shadow-2xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Применить субтитры ({whisperResultSegments.length} фраз)</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!whisperFile || isWhisperRunning}
                  onClick={handleRunWhisper}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black disabled:opacity-50 disabled:pointer-events-none text-white font-medium text-xs sm:text-sm shadow-2xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isWhisperRunning ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Идет распознавание...</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>Распознать речь через Whisper</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tab 1: Paste Text */}
        {activeTab === 'paste' && (
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <span>Текст английских субтитров (SRT, VTT или по строкам)</span>
                  <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPastedEnText(`1
00:00:01,000 --> 00:00:05,000
Hello everyone, welcome to the lesson!

2
00:00:05,500 --> 00:00:09,000
Today we are practicing listening comprehension.`);
                  }}
                  className="text-amber-600 hover:text-amber-700 font-medium underline cursor-pointer"
                >
                  Вставить пример
                </button>
              </div>
              <textarea
                value={pastedEnText ?? ''}
                onChange={(e) => setPastedEnText(e.target.value)}
                placeholder="Вставьте содержимое .srt файла или текст с таймкодами (например: 00:00:01 --> 00:00:05 Hello!). Можно также вставить фразы построчно."
                rows={6}
                className="w-full p-3 font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all resize-none text-slate-800"
              />
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1.5">
                Русский перевод (необязательно)
              </label>
              <textarea
                value={pastedRuText ?? ''}
                onChange={(e) => setPastedRuText(e.target.value)}
                placeholder="Вставьте перевод .srt для подсказки по клавише T..."
                rows={3}
                className="w-full p-3 font-mono text-[11px] bg-slate-50 border border-slate-200 rounded-2xl focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all resize-none text-slate-800"
              />
            </div>

            <div className="p-3 bg-amber-50 rounded-2xl border border-amber-100 flex items-start gap-2.5 text-slate-600">
              <HelpCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <p className="leading-relaxed text-[11px]">
                Если вставить просто английские фразы построчно (без таймкодов), плеер автоматически расставит их каждые 5 секунд по видео!
              </p>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleParseText}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black active:scale-[0.98] text-white font-medium text-xs sm:text-sm shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Применить субтитры и начать тренировку</span>
              </button>
            </div>
          </div>
        )}

        {/* Tab 2: Upload Files */}
        {activeTab === 'upload' && (
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 text-xs">
            <input
              ref={fileInputEnRef}
              type="file"
              accept=".srt,.vtt,.txt"
              onChange={(e) => {
                if (e.target.files?.[0]) handleFile(e.target.files[0], false);
                e.target.value = '';
              }}
              className="hidden"
            />
            <input
              ref={fileInputRuRef}
              type="file"
              accept=".srt,.vtt,.txt"
              onChange={(e) => {
                if (e.target.files?.[0]) handleFile(e.target.files[0], true);
                e.target.value = '';
              }}
              className="hidden"
            />

            <div>
              <label className="font-semibold text-slate-700 block mb-1.5">
                1. Английские субтитры (.srt / .vtt) <span className="text-red-500">*</span>
              </label>
              <div
                onClick={() => fileInputEnRef.current?.click()}
                className={`p-4 rounded-2xl border-2 border-dashed transition-all cursor-pointer flex items-center justify-between ${
                  enFileName ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-200 hover:border-amber-400'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${enFileName ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                    {enFileName ? <Check className="w-5 h-5" /> : <Upload className="w-4 h-4" />}
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block text-xs">
                      {enFileName || 'Нажмите, чтобы выбрать .srt / .vtt'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {parsedEnSegments.length > 0 ? `Распознано фраз: ${parsedEnSegments.length}` : 'Файл субтитров для упражнений'}
                    </span>
                  </div>
                </div>
                <span className="text-xs text-amber-600 font-semibold underline">Выбрать</span>
              </div>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1.5">
                2. Русские субтитры (перевод, необязательно)
              </label>
              <div
                onClick={() => fileInputRuRef.current?.click()}
                className={`p-4 rounded-2xl border-2 border-dashed transition-all cursor-pointer flex items-center justify-between ${
                  ruFileName ? 'bg-emerald-50/70 border-emerald-300' : 'bg-slate-50 border-slate-200 hover:border-amber-400'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${ruFileName ? 'bg-emerald-500 text-white' : 'bg-slate-200 text-slate-500'}`}>
                    {ruFileName ? <Check className="w-5 h-5" /> : <Upload className="w-4 h-4" />}
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 block text-xs">
                      {ruFileName || 'Выбрать файл перевода (.srt / .vtt)'}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {parsedRuSegments.length > 0 ? `Распознано фраз: ${parsedRuSegments.length}` : 'Для подсказки перевода по клавише T'}
                    </span>
                  </div>
                </div>
                <span className="text-xs text-amber-600 font-semibold underline">Выбрать</span>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleApplyUploaded}
                disabled={parsedEnSegments.length === 0}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-black disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98] text-white font-medium text-xs sm:text-sm shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Прикрепить и начать ({parsedEnSegments.length} фраз)</span>
              </button>
            </div>
          </div>
        )}

        {/* Tab 3: Split Video By Time Chunks */}
        {activeTab === 'autogen' && (
          <div className="flex-1 overflow-y-auto pr-1 space-y-4 text-xs">
            <div className="p-4 bg-sky-50 rounded-2xl border border-sky-100 text-slate-700 space-y-2">
              <div className="flex items-center gap-2 text-sky-800 font-bold text-sm">
                <Clock className="w-4 h-4 text-sky-600" />
                <span>Быстрый диктант без субтитров</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Если у вас нет готового файла субтитров, плеер разобьёт видео на равномерные отрезки (по 5 или 7 секунд).
                Видео будет автоматически делать паузу в конце каждого отрезка, позволяя вам слушать фразу и сразу записывать слова на слух!
              </p>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-2">
                Длительность одного отрывка для тренировки:
              </label>
              <div className="grid grid-cols-3 gap-2.5">
                {[4, 5, 7].map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => setChunkDuration(dur)}
                    className={`py-3 rounded-2xl border text-center font-bold text-xs transition-all cursor-pointer ${
                      chunkDuration === dur
                        ? 'bg-amber-500 border-amber-500 text-white shadow-md'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{dur} секунд</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={handleGenerateTimeChunks}
                className="w-full py-3 rounded-2xl bg-amber-500 hover:bg-amber-600 active:scale-[0.99] text-white font-bold text-sm shadow-lg shadow-amber-500/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>Создать отрезки и начать диктант</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
