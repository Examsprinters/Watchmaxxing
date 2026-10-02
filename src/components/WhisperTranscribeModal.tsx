import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Sparkles, 
  Cpu, 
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
  Globe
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
            setStatusMessage(`Распознавание речи через WebGPU / AI (${percent}%)...`);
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
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-md animate-in fade-in duration-200"
      onClick={isProcessing ? undefined : onClose}
    >
      <div 
        className="relative w-full max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-100 text-slate-800 p-6 sm:p-7 select-none overflow-hidden max-h-[92vh] flex flex-col animate-in zoom-in-95 duration-200"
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
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-sky-500 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-sky-500/25">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">Whisper AI в браузере</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  100% локально
                </span>
              </div>
              <p className="text-xs text-slate-500">Автоматическое создание субтитров с таймкодами без сервера</p>
            </div>
          </div>
          <button
            onClick={() => {
              isCancelledRef.current = true;
              setIsProcessing(false);
              setCurrentStage('idle');
              onClose();
            }}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 transition-colors flex items-center justify-center cursor-pointer"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Capabilities Banner */}
        <div className="mt-3.5 mb-2 px-3 py-2 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs text-slate-600 shrink-0">
          <div className="flex items-center gap-2">
            <Zap className={`w-3.5 h-3.5 ${capabilities.hasWebGPU ? 'text-amber-500' : 'text-slate-400'}`} />
            <span className="text-[11px]">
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
          <div className="mb-3 p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2 shrink-0 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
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
                  ? 'bg-sky-50/60 border-sky-300' 
                  : 'bg-slate-50 border-slate-200 hover:border-sky-400'
              } ${isProcessing ? 'pointer-events-none opacity-80' : ''}`}
            >
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  selectedFile ? 'bg-sky-500 text-white' : 'bg-slate-200 text-slate-500'
                }`}>
                  <FileVideo className="w-5 h-5" />
                </div>
                <div>
                  <span className="font-bold text-slate-800 block text-xs truncate max-w-xs sm:max-w-sm">
                    {selectedFile ? selectedFile.name : 'Нажмите, чтобы выбрать видео или аудио'}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {selectedFile 
                      ? `${(selectedFile.size / (1024 * 1024)).toFixed(1)} МБ • готово к распознаванию` 
                      : 'Поддерживаются MP4, WebM, MKV, MOV, MP3, WAV, M4A'}
                  </span>
                </div>
              </div>
              <span className="text-xs text-sky-600 font-semibold underline shrink-0">
                {selectedFile ? 'Изменить' : 'Выбрать'}
              </span>
            </div>
          </div>

          {/* Model & Language Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Model */}
            <div>
              <label className="font-semibold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5 text-sky-600" />
                <span>Модель Whisper:</span>
              </label>
              <div className="space-y-1.5">
                {WHISPER_MODELS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setSelectedModel(m.id)}
                    className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                      selectedModel === m.id
                        ? 'bg-sky-50 border-sky-400 text-sky-950 shadow-sm'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs">{m.name}</span>
                        {m.recommended && (
                          <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800">
                            Топ
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-0.5 line-clamp-1">{m.description}</span>
                    </div>
                    <span className="text-[10px] font-mono text-slate-500 shrink-0 font-medium ml-2">{m.size}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Language */}
            <div>
              <label className="font-semibold text-slate-700 block mb-1.5 flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-sky-600" />
                <span>Язык речи:</span>
              </label>
              <div className="space-y-1.5">
                {[
                  { id: 'en', name: 'English (Английский)', desc: 'Оптимизировано для тренировки диктанта' },
                  { id: 'ru', name: 'Русский (Russian)', desc: 'Распознавание русской речи' },
                  { id: 'auto', name: 'Автоопределение', desc: 'Автоматическое определение языка' },
                ].map((lang) => (
                  <button
                    key={lang.id}
                    type="button"
                    disabled={isProcessing}
                    onClick={() => setSelectedLanguage(lang.id)}
                    className={`w-full p-2.5 rounded-xl border text-left transition-all cursor-pointer flex items-center justify-between ${
                      selectedLanguage === lang.id
                        ? 'bg-sky-50 border-sky-400 text-sky-950 shadow-sm'
                        : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <div>
                      <span className="font-bold text-xs block">{lang.name}</span>
                      <span className="text-[10px] text-slate-400 block mt-0.5">{lang.desc}</span>
                    </div>
                    {selectedLanguage === lang.id && (
                      <Check className="w-4 h-4 text-sky-600 shrink-0 ml-2" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Real-time Progress Bar */}
          {isProcessing && (
            <div className="p-4 rounded-2xl bg-sky-50/80 border border-sky-200 space-y-2 animate-in fade-in">
              <div className="flex items-center justify-between text-xs font-semibold text-sky-900">
                <div className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 text-sky-600 animate-spin" />
                  <span>{statusMessage}</span>
                </div>
                <span className="font-mono text-sky-700">{progressPercent}%</span>
              </div>

              {/* Progress bar */}
              <div className="w-full h-2 rounded-full bg-sky-200/60 overflow-hidden">
                <div 
                  className="h-full bg-gradient-to-r from-sky-500 to-indigo-600 transition-all duration-300 rounded-full"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <div className="flex justify-between text-[10px] text-sky-600/70 pt-1 font-mono">
                <span className={currentStage === 'loading' ? 'font-bold text-sky-900' : ''}>1. Загрузка</span>
                <span className={currentStage === 'decoding' ? 'font-bold text-sky-900' : ''}>2. Декодирование</span>
                <span className={currentStage === 'transcribing' ? 'font-bold text-sky-900' : ''}>3. Whisper WebGPU</span>
              </div>
            </div>
          )}

          {/* Live streamed segments */}
          {(liveSegments.length > 0 || currentStage === 'done') && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-sky-600" />
                  <span>Распознанные фразы ({liveSegments.length}):</span>
                </span>
                {currentStage === 'done' && (
                  <span className="text-[11px] text-emerald-600 font-bold flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    Готово
                  </span>
                )}
              </div>

              <div 
                ref={liveListRef}
                className="max-h-48 overflow-y-auto p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs font-mono"
              >
                {liveSegments.map((seg, idx) => (
                  <div key={idx} className="flex items-baseline gap-2.5 text-slate-800 pb-1 border-b border-slate-100 last:border-b-0">
                    <span className="text-[10px] text-sky-600 font-bold shrink-0">
                      [{formatSRTTimestamp(seg.start).slice(3, 8)} - {formatSRTTimestamp(seg.end).slice(3, 8)}]
                    </span>
                    <span className="font-sans text-xs text-slate-900">{seg.text}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-4 border-t border-slate-100 shrink-0 flex items-center justify-between gap-3">
          {currentStage === 'done' ? (
            <>
              <button
                type="button"
                onClick={handleDownloadSRT}
                className="px-4 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Скачать .srt</span>
              </button>

              <button
                type="button"
                onClick={handleApply}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white font-bold text-xs sm:text-sm shadow-lg shadow-sky-500/25 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Применить субтитры и начать тренировку ({resultSegments.length} фраз)</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={isProcessing}
                className="px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                Отмена
              </button>

              <button
                type="button"
                disabled={!selectedFile || isProcessing}
                onClick={handleStartTranscription}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 disabled:opacity-50 disabled:pointer-events-none text-white font-bold text-xs sm:text-sm shadow-lg shadow-sky-500/25 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Распознавание речи...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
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
