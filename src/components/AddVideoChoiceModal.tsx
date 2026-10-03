import React, { useRef, useState } from 'react';
import { 
  X, 
  Film, 
  FileVideo, 
  UploadCloud,
  ChevronRight,
  Youtube,
  Languages
} from 'lucide-react';

interface AddVideoChoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAddSeries: () => void;
  onSelectAddYouTube: () => void;
  onOpenLocalVideoFiles: (videoFile: File, subtitleFile?: File, ruSubtitleFile?: File) => void;
  onOpenWhisperTranscribe?: () => void;
}

export const AddVideoChoiceModal: React.FC<AddVideoChoiceModalProps> = ({
  isOpen,
  onClose,
  onSelectAddSeries,
  onSelectAddYouTube,
  onOpenLocalVideoFiles,
  onOpenWhisperTranscribe,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  if (!isOpen) return null;

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;

    let videoFile: File | null = null;
    let subFile: File | null = null;
    let ruSubFile: File | null = null;

    Array.from(files).forEach((f) => {
      const name = f.name.toLowerCase();
      if (name.endsWith('.mp4') || name.endsWith('.webm') || name.endsWith('.mkv') || name.endsWith('.mov') || name.endsWith('.avi')) {
        videoFile = f;
      } else if (name.includes('ru') || name.includes('rus') || name.includes('russian')) {
        ruSubFile = f;
      } else if (name.endsWith('.srt') || name.endsWith('.vtt') || name.endsWith('.txt')) {
        subFile = f;
      }
    });

    if (videoFile) {
      onOpenLocalVideoFiles(videoFile, subFile || undefined, ruSubFile || undefined);
      onClose();
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-md animate-in fade-in duration-200"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onClick={onClose}
    >
      {/* Hidden native file input for Option 2 */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,.mkv,.mp4,.webm,.mov,.avi,.srt,.vtt,.txt"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Apple Liquid Glass Modal Container */}
      <div 
        className="relative w-full max-w-lg bg-white/90 backdrop-blur-2xl rounded-[32px] shadow-[0_24px_70px_rgba(0,0,0,0.16),0_1px_0_rgba(255,255,255,0.95)_inset] border border-black/[0.08] text-slate-800 p-6 sm:p-7 select-none overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Overlay Feedback */}
        {isDragging && (
          <div className="absolute inset-0 z-30 bg-blue-500/10 backdrop-blur-xs border-2 border-dashed border-blue-500 rounded-[32px] flex flex-col items-center justify-center pointer-events-none p-6 text-center animate-in fade-in duration-150">
            <UploadCloud className="w-12 h-12 text-blue-600 mb-2 animate-bounce" />
            <p className="text-base font-semibold text-slate-900">
              Отпустите видеофайл и субтитры
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Они мгновенно откроются в плеере
            </p>
          </div>
        )}

        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-black/[0.06]">
          <div>
            <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
              Добавить видео
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 font-normal">
              Выберите способ добавления видео или тренировки
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/[0.04] hover:bg-black/[0.08] text-slate-500 hover:text-slate-800 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Menu Options */}
        <div className="space-y-2.5 relative z-10 py-3">
          
          {/* Option 1: Добавить фильм или сериал */}
          <div
            onClick={() => {
              onClose();
              onSelectAddSeries();
            }}
            className="group p-4 rounded-2xl bg-white/70 hover:bg-white border border-black/[0.06] hover:border-black/[0.12] hover:shadow-[0_8px_20px_rgba(0,0,0,0.04)] active:scale-[0.99] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white transition-all duration-200 shadow-2xs">
                <Film className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 group-hover:text-blue-600 transition-colors">
                    Создать фильм или сериал
                  </h3>
                  <span className="text-[11px] text-slate-400 font-normal">
                    · в коллекцию
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed font-normal">
                  Создать карточку с обложкой, описанием, сезонами и субтитрами вручную
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>

          {/* Option 2: YouTube видео */}
          <div
            onClick={() => {
              onClose();
              onSelectAddYouTube();
            }}
            className="group p-4 rounded-2xl bg-white/70 hover:bg-white border border-black/[0.06] hover:border-black/[0.12] hover:shadow-[0_8px_20px_rgba(0,0,0,0.04)] active:scale-[0.99] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-red-50 text-red-600 border border-red-100 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-red-600 group-hover:text-white transition-all duration-200 shadow-2xs">
                <Youtube className="w-5 h-5 fill-current" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 group-hover:text-red-600 transition-colors">
                    YouTube видео
                  </h3>
                  <span className="text-[11px] text-slate-400 font-normal">
                    · по ссылке
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed font-normal">
                  По ссылке на YouTube: авто-обложка, просмотр и тренировка по субтитрам
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-red-600 group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>

          {/* Option 3: Открыть видео с компьютера */}
          <div
            onClick={() => {
              fileInputRef.current?.click();
            }}
            className="group p-4 rounded-2xl bg-white/70 hover:bg-white border border-black/[0.06] hover:border-black/[0.12] hover:shadow-[0_8px_20px_rgba(0,0,0,0.04)] active:scale-[0.99] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-700 border border-black/[0.05] flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-slate-900 group-hover:text-white transition-all duration-200 shadow-2xs">
                <FileVideo className="w-5 h-5 stroke-[2]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 group-hover:text-slate-950 transition-colors">
                    Открыть видео с компьютера
                  </h3>
                  <span className="text-[11px] text-slate-400 font-normal">
                    · локально
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed font-normal">
                  Быстрый запуск любого файла (.mp4, .mkv, .mov) и субтитров (Drag & Drop)
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-slate-900 group-hover:translate-x-0.5 transition-all shrink-0" />
          </div>

          {/* Option 4: Распознать речь через Whisper */}
          {onOpenWhisperTranscribe && (
            <div
              onClick={() => {
                onClose();
                onOpenWhisperTranscribe();
              }}
              className="group p-4 rounded-2xl bg-white/70 hover:bg-white border border-black/[0.06] hover:border-black/[0.12] hover:shadow-[0_8px_20px_rgba(0,0,0,0.04)] active:scale-[0.99] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-indigo-600 group-hover:text-white transition-all duration-200 shadow-2xs">
                  <Languages className="w-5 h-5 stroke-[2]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      Распознать речь (Whisper)
                    </h3>
                    <span className="text-[11px] text-slate-400 font-normal">
                      · в браузере
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5 leading-relaxed font-normal">
                    Создать субтитры с точными таймкодами через локальный движок WebGPU без отправки на сервер
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-indigo-600 group-hover:translate-x-0.5 transition-all shrink-0" />
            </div>
          )}

        </div>

        {/* Footer info */}
        <div className="pt-2 text-center border-t border-black/[0.04]">
          <p className="text-[11px] text-slate-400 font-normal">
            Или найдите любой фильм или сериал через поиск OMDb в шапке сайта
          </p>
        </div>
      </div>
    </div>
  );
};
