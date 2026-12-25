import React from 'react';
import { Mic, Square, Loader2, Languages, RotateCcw, AlertCircle, X } from 'lucide-react';
import { VoiceState } from '../../utils/speechRecognition';

interface VoiceMicButtonProps {
  voiceState: VoiceState;
  hasPartialProgress: boolean;
  onStartVoiceInput: (mode?: 'auto' | 'full' | 'remainder') => void;
  onStopVoiceInput: () => void;
  onClearProgress: () => void;
}

/**
 * Primary microphone toggle button with progress reset pill.
 */
export const VoiceMicButton: React.FC<VoiceMicButtonProps> = ({
  voiceState,
  hasPartialProgress,
  onStartVoiceInput,
  onStopVoiceInput,
  onClearProgress,
}) => {
  if (voiceState === 'listening') {
    return (
      <button
        onClick={onStopVoiceInput}
        className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white flex items-center justify-center shadow-[0_0_30px_rgba(244,63,94,0.85)] cursor-pointer animate-pulse transition-all"
        title="Слушаю... Нажмите, чтобы остановить запись и проверить фразу (V)"
      >
        <Square className="w-5 h-5 fill-current" />
      </button>
    );
  }

  if (voiceState === 'processing') {
    return (
      <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-black/60 border border-sky-400/40 text-sky-300 flex items-center justify-center shadow-lg">
        <Loader2 className="w-6 h-6 animate-spin text-sky-400" />
      </div>
    );
  }

  if (voiceState === 'revealing') {
    return (
      <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-sky-500/20 border border-sky-400/40 text-sky-200 flex items-center justify-center shadow-lg animate-pulse">
        <Languages className="w-6 h-6 text-sky-300" />
      </div>
    );
  }

  return (
    <div className="relative inline-flex items-center justify-center">
      <button
        onClick={() => onStartVoiceInput('auto')}
        className="w-13 h-13 sm:w-14 sm:h-14 rounded-full bg-rose-500 hover:bg-rose-400 active:scale-95 text-white flex items-center justify-center shadow-[0_0_25px_rgba(244,63,94,0.6)] cursor-pointer transition-all group"
        title="Голосовой режим: произнесите фразу в микрофон (V)"
      >
        <Mic className="w-6 h-6 text-white group-hover:scale-110 transition-transform" />
      </button>

      {hasPartialProgress && (
        <button
          onClick={onClearProgress}
          className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-black/80 hover:bg-black text-white/70 hover:text-white border border-white/20 text-[10px] shadow-md transition-all cursor-pointer"
          title="Очистить и начать фразу заново (Shift+V)"
        >
          <RotateCcw className="w-3 h-3" />
        </button>
      )}
    </div>
  );
};

interface VoiceStatusBannerProps {
  voiceState: VoiceState;
  voiceErrorMessage: string | null;
  onRetry: () => void;
  onDismiss: () => void;
}

/**
 * Error / permission alert banner displayed above practice input controls.
 */
export const VoiceStatusBanner: React.FC<VoiceStatusBannerProps> = ({
  voiceState,
  voiceErrorMessage,
  onRetry,
  onDismiss,
}) => {
  if (voiceState !== 'error' || !voiceErrorMessage) return null;

  const isPermissionDenied =
    voiceErrorMessage.includes('Доступ к микрофону') ||
    voiceErrorMessage.includes('заблокирован') ||
    voiceErrorMessage.includes('разрешени');

  return (
    <div className="mb-2.5 px-4 py-2 rounded-2xl bg-rose-950/90 border border-rose-500/50 text-rose-100 text-xs shadow-xl backdrop-blur-xl flex flex-col sm:flex-row items-center justify-between gap-2 animate-in fade-in duration-150">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
        <span className="leading-snug">{voiceErrorMessage}</span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
        <button
          onClick={onRetry}
          className="px-2.5 py-1 bg-rose-700 hover:bg-rose-600 active:scale-95 text-white font-medium rounded-lg text-xs shadow transition-all cursor-pointer"
        >
          {isPermissionDenied ? 'Включить микрофон' : 'Повторить'}
        </button>
        <button
          onClick={onDismiss}
          className="p-1 hover:text-white text-rose-400 cursor-pointer"
          title="Закрыть"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
