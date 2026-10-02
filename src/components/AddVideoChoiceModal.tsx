import React, { useRef, useState } from 'react';
import { 
  X, 
  Film, 
  FileVideo, 
  UploadCloud,
  ChevronRight,
  Youtube,
  Sparkles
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-md animate-in fade-in duration-200"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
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

      {/* Light Theme Modal Container */}
      <div 
        className="relative w-full max-w-lg bg-white rounded-[32px] shadow-[0_20px_70px_rgba(0,0,0,0.12)] border border-slate-100 text-slate-800 p-6 sm:p-7 select-none overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag Overlay Feedback */}
        {isDragging && (
          <div className="absolute inset-0 z-30 bg-blue-500/10 backdrop-blur-xs border-2 border-dashed border-blue-500 rounded-[32px] flex flex-col items-center justify-center pointer-events-none p-6 text-center animate-in fade-in duration-150">
            <UploadCloud className="w-12 h-12 text-blue-600 mb-2 animate-bounce" />
            <p className="text-base font-bold text-slate-900">
              Отпустите видеофайл и субтитры
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Они мгновенно откроются в плеере
            </p>
          </div>
        )}

        {/* Modal Header */}
        <div className="flex items-center justify-between pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Добавить видео
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Выберите способ добавления видео или тренировки
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-all cursor-pointer active:scale-95"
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
            className="group p-4 rounded-2xl bg-slate-50 hover:bg-blue-50/60 border border-slate-100 hover:border-blue-200 active:scale-[0.985] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white transition-all duration-200 shadow-2xs">
                <Film className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                    Создать фильм или сериал
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-blue-100/70 text-blue-700 text-[10px] font-bold">
                    В коллекцию
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Создать карточку с обложкой, описанием, сезонами и субтитрами вручную
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-1 transition-all shrink-0" />
          </div>

          {/* Option 2: YouTube видео */}
          <div
            onClick={() => {
              onClose();
              onSelectAddYouTube();
            }}
            className="group p-4 rounded-2xl bg-slate-50 hover:bg-red-50/60 border border-slate-100 hover:border-red-200 active:scale-[0.985] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-red-600 group-hover:text-white transition-all duration-200 shadow-2xs">
                <Youtube className="w-5 h-5 fill-current" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-red-600 transition-colors">
                    YouTube видео
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-red-100/80 text-red-700 text-[10px] font-bold">
                    YouTube
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  По ссылке на YouTube: авто-обложка, просмотр и тренировка по субтитрам
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-red-600 group-hover:translate-x-1 transition-all shrink-0" />
          </div>

          {/* Option 3: Открыть видео с компьютера */}
          <div
            onClick={() => {
              fileInputRef.current?.click();
            }}
            className="group p-4 rounded-2xl bg-slate-50 hover:bg-blue-50/60 border border-slate-100 hover:border-blue-200 active:scale-[0.985] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0 group-hover:scale-105 group-hover:bg-blue-600 group-hover:text-white transition-all duration-200 shadow-2xs">
                <FileVideo className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 group-hover:text-blue-600 transition-colors">
                    Открыть видео с компьютера
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600 text-[10px] font-bold">
                    Локально
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                  Быстрый запуск любого файла (.mp4, .mkv, .mov) и субтитров (Drag & Drop)
                </p>
              </div>
            </div>
            <ChevronRight className="w-5 h-5 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-1 transition-all shrink-0" />
          </div>

          {/* Option 4: Whisper AI в браузере */}
          {onOpenWhisperTranscribe && (
            <div
              onClick={() => {
                onClose();
                onOpenWhisperTranscribe();
              }}
              className="group p-4 rounded-2xl bg-gradient-to-r from-sky-50/90 to-indigo-50/90 hover:from-sky-100 hover:to-indigo-100 border border-sky-200/80 hover:border-sky-300 active:scale-[0.985] transition-all duration-200 cursor-pointer flex items-center justify-between gap-4 shadow-sm"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-sky-500 to-indigo-600 text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-all duration-200 shadow-sm shadow-sky-500/20">
                  <Sparkles className="w-5 h-5 stroke-[2.2]" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      Распознать речь через Whisper AI
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold">
                      В браузере
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                    Создать субтитры с точными таймкодами через локальный Whisper (WebGPU, без сервера)
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-indigo-600 group-hover:translate-x-1 transition-all shrink-0" />
            </div>
          )}

        </div>

        {/* Footer info */}
        <div className="pt-2 text-center">
          <p className="text-[11px] text-slate-400">
            Или найдите любой фильм или сериал через поиск OMDb в шапке сайта
          </p>
        </div>
      </div>
    </div>
  );
};
