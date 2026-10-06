import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Upload, 
  Check, 
  AlertCircle, 
  Loader2, 
  FileVideo, 
  Download, 
  Layers,
  ArrowRight,
  ShieldCheck,
  Zap,
  Globe,
  Languages,
  CheckCircle2,
  Play
} from 'lucide-react';
import { ASRModel, TranscriptSegment, TranscribeProgress } from 'browser-whisper';
import { DictationSegment } from '../types/dictation';
import { 
  WHISPER_MODELS, 
  checkBrowserWhisperCapabilities, 
  transcribeMediaFileInBrowser,
  formatSRTTimestamp 
} from '../utils/browserWhisperService';

interface WhisperTranscribeModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialFile?: File | null;
  onApplySegments: (segments: DictationSegment[], srtContent: string) => void;
}

export const WhisperTranscribeModal: React.FC<WhisperTranscribeModalProps> = ({
  isOpen,
  onClose,
  initialFile,
  onApplySegments,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(initialFile || null);
  const [selectedModel, setSelectedModel] = useState<ASRModel>('whisper-tiny');
  const [selectedLanguage, setSelectedLanguage] = useState<string>('en');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [currentStage, setCurrentStage] = useState<'idle' | 'loading' | 'decoding' | 'transcribing' | 'done'>('idle');
  const [progressPercent, setProgressPercent] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [liveSegments, setLiveSegments] = useState<TranscriptSegment[]>([]);
  const [resultSegments, setResultSegments] = useState<DictationSegment[]>([]);
  const [srtResult, setSrtResult] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const liveListRef = useRef<HTMLDivElement | null>(null);
  const isCancelledRef = useRef<boolean>(false);

  const capabilities = useRef(checkBrowserWhisperCapabilities()).current;

  useEffect(() => {
    if (initialFile) {
      setSelectedFile(initialFile);
    }
  }, [initialFile]);

  useEffect(() => {
    if (liveListRef.current) {
      liveListRef.current.scrollTop = liveListRef.current.scrollHeight;
    }
  }, [liveSegments]);

  if (!isOpen) return null;

  const handleStartTranscription = async () => {
    if (!selectedFile) {
      setErrorMessage('Пожалуйста, выберите видео или аудио файл для транскрибации');
      return;
    }

    setErrorMessage(null);
    setIsProcessing(true);
    setCurrentStage('loading');
    setProgressPercent(5);
    setStatusMessage('Инициализация модели Whisper...');
    setLiveSegments([]);
    setResultSegments([]);
    setSrtResult('');
    isCancelledRef.current = false;

    try {
      const result = await transcribeMediaFileInBrowser({
        file: selectedFile,
        model: selectedModel,
        language: selectedLanguage,
        onProgress: (p: TranscribeProgress) => {
          if (isCancelledRef.current) return;
          setCurrentStage(p.stage);
          const percent = Math.min(99, Math.round(p.progress * 100));
          setProgressPercent(percent);

          if (p.stage === 'loading') {
            setStatusMessage(`Загрузка весов модели Whisper (${percent}%)...`);
          } else if (p.stage === 'decoding') {
            setStatusMessage(`Декодирование аудиопотока через WebCodecs (${percent}%)...`);
          } else if (p.stage === 'transcribing') {
            setStatusMessage(`Распознавание речи через WebGPU (${percent}%)...`);
          }
        },
        onSegment: (seg: TranscriptSegment) => {
          if (isCancelledRef.current) return;
          setLiveSegments((prev) => [...prev, seg]);
        },
      });

      if (isCancelledRef.current) return;

      setCurrentStage('done');
      setProgressPercent(100);
      setStatusMessage('Транскрибация успешно завершена!');
      setResultSegments(result.segments);
      setSrtResult(result.srtContent);
    } catch (err: any) {
      console.error('Whisper transcription error:', err);
      setErrorMessage(
        err?.message || 
        'Не удалось транскрибировать файл. Убедитесь, что формат видео/аудио поддерживается браузером.'
      );
      setCurrentStage('idle');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleDownloadSRT = () => {
    if (!srtResult) return;
    const blob = new Blob([srtResult], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const originalName = selectedFile?.name.replace(/\.[^/.]+$/, '') || 'transcription';
    a.download = `${originalName}.whisper.srt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleApply = () => {
    if (resultSegments.length === 0) return;
    onApplySegments(resultSegments, srtResult);
    onClose();
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-200"
      onClick={isProcessing ? undefined : onClose}
    >
      <div 
        className="relative w-full max-w-2xl bg-white/95 backdrop-blur-2xl rounded-[32px] shadow-[0_24px_70px_rgba(0,0,0,0.18),0_1px_0_rgba(255,255,255,0.95)_inset] border border-black/[0.08] text-slate-800 p-6 sm:p-7 select-none overflow-hidden max-h-[92vh] flex flex-col animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*,audio/*,.mp4,.webm,.mkv,.mov,.mp3,.wav,.m4a,.ogg"
          onChange={(e) => {
            if (e.target.files?.[0]) {
              setSelectedFile(e.target.files[0]);
              setErrorMessage(null);
            }
            e.target.value = '';
          }}
          className="hidden"
        />

        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-black/[0.06] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-2xs">
              <Languages className="w-5 h-5 stroke-[2]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900 tracking-tight">Whisper в браузере</h2>
                <span className="text-xs text-slate-400 font-normal">
                  · 100% локально
                </span>
              </div>
              <p className="text-xs text-slate-500 font-normal">Автоматическое создание субтитров с таймкодами без отправки на сервер</p>
            </div>
          </div>
          <button
            onClick={() => {
              isCancelledRef.current = true;
              setIsProcessing(false);
              setCurrentStage('idle');
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-black/[0.04] hover:bg-black/[0.08] text-slate-500 hover:text-slate-800 transition-colors flex items-center justify-center cursor-pointer active:scale-95"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Capabilities Banner */}
        <div className="mt-3.5 mb-2 px-3.5 py-2.5 rounded-xl bg-black/[0.03] border border-black/[0.05] flex items-center justify-between text-xs text-slate-600 shrink-0">
          <div className="flex items-center gap-2">
            <Zap className={`w-3.5 h-3.5 ${capabilities.hasWebGPU ? 'text-amber-500' : 'text-slate-400'}`} />
            <span className="text-[11px] font-normal">
              {capabilities.hasWebGPU 
                ? 'Аппаратное ускорение WebGPU активно' 
                : 'Режим WebAssembly (WASM CPU fallback)'}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            {capabilities.hasWebCodecs ? 'WebCodecs: Да' : 'AudioContext'}
          </span>
        </div>

        {/* Error message */}
        {errorMessage && (
          <div className="mb-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 shrink-0 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Body content */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4 text-xs py-2">
          {/* File Picker */}
          <div>
            <label className="font-semibold text-slate-700 block mb-1.5">
              1. Медиафайл для распознавания речи:
            </label>
            <div
              onClick={() => !isProcessing && fileInputRef.current?.click()}
              className={`p-4 rounded-2xl border-2 border-dashed transition-all cursor-pointer flex items-center justify-between ${
                selectedFile 
                  ? 'bg-blue-50/50 border-blue-300' 
                  : 'bg-black/[0.02] border-black/[0.1] hover:border-black/[0.2] hover:bg-black/[0.03]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <FileVideo className={`w-6 h-6 shrink-0 ${selectedFile ? 'text-blue-600' : 'text-slate-400'}`} />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 truncate">
                    {selectedFile ? selectedFile.name : 'Нажмите для выбора видео или аудио файла'}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 font-normal">
                    {selectedFile 
                      ? `${(selectedFile.size / (1024 * 1024)).toFixed(1)} МБ · нажмите чтобы заменить`
                      : 'Поддерживаются MP4, MKV, MOV, MP3, WAV, M4A'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="px-3 py-1.5 rounded-xl bg-white border border-black/[0.08] text-slate-700 text-[11px] font-medium shadow-2xs hover:bg-slate-50 transition-colors shrink-0"
              >
                {selectedFile ? 'Заменить' : 'Выбрать'}
              </button>
            </div>
          </div>

          {/* Model & Language Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                <span>2. Размер модели Whisper:</span>
              </label>
              <select
                disabled={isProcessing}
                value={selectedModel ?? 'whisper-tiny'}
                onChange={(e) => setSelectedModel(e.target.value as ASRModel)}
                className="w-full px-3 py-2 rounded-xl bg-black/[0.03] border border-black/[0.08] text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                {WHISPER_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.size}) — {m.description}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="font-semibold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span>3. Язык аудио:</span>
              </label>
              <select
                disabled={isProcessing}
                value={selectedLanguage ?? 'en'}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-black/[0.03] border border-black/[0.08] text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="en">English (Английский)</option>
                <option value="ru">Русский</option>
                <option value="es">Español (Испанский)</option>
                <option value="fr">Français (Французский)</option>
                <option value="de">Deutsch (Немецкий)</option>
                <option value="it">Italiano (Итальянский)</option>
                <option value="auto">Автоопределение языка</option>
              </select>
            </div>
          </div>

          {/* Processing Progress */}
          {isProcessing && (
            <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-100 space-y-2.5 animate-in fade-in">
              <div className="flex items-center justify-between text-xs font-semibold text-blue-950">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />
                  <span>{statusMessage || 'Обработка...'}</span>
                </span>
                <span className="font-mono tabular-nums text-blue-700">{progressPercent}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-blue-100 overflow-hidden">
                <div 
                  className="h-full bg-blue-600 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>
          )}

          {/* Live transcript log */}
          {liveSegments.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="font-semibold text-slate-700">
                  Распознанные фразы ({liveSegments.length}):
                </label>
                {currentStage === 'done' && (
                  <span className="text-[11px] text-emerald-600 font-medium flex items-center gap-1">
                    <Check className="w-3 h-3 stroke-[2.5]" />
                    <span>Готово</span>
                  </span>
                )}
              </div>
              <div 
                ref={liveListRef}
                className="max-h-40 overflow-y-auto p-3 rounded-2xl bg-black/[0.02] border border-black/[0.06] space-y-1.5 font-mono text-[11px]"
              >
                {liveSegments.map((s, idx) => (
                  <div key={idx} className="flex gap-2 text-slate-700 leading-relaxed">
                    <span className="text-slate-400 shrink-0 font-medium">
                      [{formatSRTTimestamp(s.start)}]:
                    </span>
                    <span className="text-slate-900">{s.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="pt-4 border-t border-black/[0.06] flex items-center gap-3 shrink-0">
          {currentStage === 'done' ? (
            <>
              <button
                type="button"
                onClick={handleDownloadSRT}
                className="px-4 py-2.5 rounded-xl bg-black/[0.04] hover:bg-black/[0.07] text-slate-800 font-medium text-xs transition-colors flex items-center gap-2 cursor-pointer active:scale-95"
              >
                <Download className="w-4 h-4" />
                <span>Скачать .srt</span>
              </button>

              <button
                type="button"
                onClick={handleApply}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-black text-white font-medium text-xs sm:text-sm shadow-2xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Применить субтитры ({resultSegments.length} фраз)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={isProcessing}
                className="px-4.5 py-2.5 rounded-xl bg-black/[0.04] hover:bg-black/[0.07] text-slate-700 font-medium text-xs transition-colors cursor-pointer disabled:opacity-50 active:scale-95"
              >
                Отмена
              </button>

              <button
                type="button"
                disabled={!selectedFile || isProcessing}
                onClick={handleStartTranscription}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-black disabled:opacity-50 disabled:pointer-events-none text-white font-medium text-xs sm:text-sm shadow-2xs active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Распознавание речи...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Запустить Whisper в браузере</span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
