import React from 'react';
import {
  BookOpen,
  Film,
  HelpCircle,
  Maximize,
  Minimize,
  Pause,
  Play,
  Settings as SettingsIcon,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PlayerMode, formatTime } from './playerTypes';

interface PlayerControlsBarProps {
  showControls: boolean;
  isPlaying: boolean;
  isSettingsOpen: boolean;
  showPracticeOverlay: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  isFullscreen: boolean;
  playerMode: PlayerMode;
  hoverScrubTime: number | null;
  hoverScrubPercent: number;
  scrubberRef: React.RefObject<HTMLDivElement | null>;
  subtitleMenuSlot: React.ReactNode;
  onTogglePlay: () => void;
  onSeekPrevCue: () => void;
  onSeekNextCue: () => void;
  onToggleMute: () => void;
  onVolumeChange: (val: number) => void;
  onNextEpisode?: () => void;
  onSwitchPlayerMode: (mode: PlayerMode) => void;
  onOpenHelp: () => void;
  onToggleSettings: () => void;
  onToggleFullscreen: () => void;
  onScrubberMouseDown: (e: React.MouseEvent<HTMLDivElement>) => void;
  onScrubberMouseMove: (e: React.MouseEvent<HTMLDivElement>) => void;
  onScrubberMouseLeave: () => void;
}

/**
 * Bottom player transport bar, timeline scrubber, mode switcher, and brand footer link.
 */
export const PlayerControlsBar: React.FC<PlayerControlsBarProps> = ({
  showControls,
  isPlaying,
  isSettingsOpen,
  showPracticeOverlay,
  currentTime,
  duration,
  volume,
  isMuted,
  isFullscreen,
  playerMode,
  hoverScrubTime,
  hoverScrubPercent,
  scrubberRef,
  subtitleMenuSlot,
  onTogglePlay,
  onSeekPrevCue,
  onSeekNextCue,
  onToggleMute,
  onVolumeChange,
  onNextEpisode,
  onSwitchPlayerMode,
  onOpenHelp,
  onToggleSettings,
  onToggleFullscreen,
  onScrubberMouseDown,
  onScrubberMouseMove,
  onScrubberMouseLeave,
}) => {
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className={`absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-4 py-3 sm:px-6 sm:py-4 flex flex-col gap-2 transition-opacity duration-300 z-30 pointer-events-none ${
        showControls || !isPlaying || isSettingsOpen ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* Subtle Brand & Course Links directly above controls - hidden in practice mode to keep view clean */}
      {!showPracticeOverlay && (
        <div className="flex flex-wrap items-center justify-end gap-x-1.5 gap-y-1 px-1 pb-0.5 pointer-events-auto">
          <a
            href="https://examsprint.ru"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium text-white/45 hover:text-sky-300 transition-all duration-200 select-none py-0.5 px-2 rounded-lg hover:bg-white/10"
            title="Подготовка к ОГЭ и ЕГЭ"
          >
            <span className="hover:underline underline-offset-2">ОГЭ / ЕГЭ</span>
          </a>
          <span className="text-white/20 text-[10px] select-none">·</span>
          <a
            href="https://t.me/storyansweringbot"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-[10px] sm:text-[11px] font-medium text-white/45 hover:text-sky-300 transition-all duration-200 select-none py-0.5 px-2 rounded-lg hover:bg-white/10"
            title="Курс английского для начинающих в Telegram"
          >
            <span className="hover:underline underline-offset-2">Курс для начинающих</span>
          </a>
          <span className="text-white/20 text-[10px] select-none">·</span>
          <a
            href="https://t.me/ilialenskikh"
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-medium text-white/40 hover:text-sky-300 transition-all duration-200 select-none py-0.5 px-2 rounded-lg hover:bg-white/10 group/brand"
            title="Запись на уроки в Telegram: @ilialenskikh"
          >
            <span className="opacity-75 group-hover/brand:opacity-100 group-hover/brand:underline underline-offset-2 transition-opacity">
              Английский с Ильёй Ленских · @ilialenskikh
            </span>
          </a>
        </div>
      )}

      {/* Timeline Scrubber */}
      <div
        ref={scrubberRef}
        onMouseDown={onScrubberMouseDown}
        onMouseMove={onScrubberMouseMove}
        onMouseLeave={onScrubberMouseLeave}
        className="group relative h-1.5 hover:h-2.5 bg-white/20 hover:bg-white/30 rounded-full cursor-pointer transition-all flex items-center pointer-events-auto"
        title="Перемотка фильма"
      >
        <div
          className="absolute left-0 top-0 bottom-0 bg-gradient-to-r from-sky-400 to-cyan-300 rounded-full pointer-events-none transition-[width] duration-75"
          style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
        />
        <div
          className="absolute -top-1 w-3 h-3 bg-white rounded-full shadow-md scale-0 group-hover:scale-100 transition-transform pointer-events-none -ml-1.5"
          style={{ left: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
        />
        {hoverScrubTime !== null && (
          <div
            className="absolute -top-8 px-2 py-0.5 rounded bg-black/90 text-white text-[11px] font-mono pointer-events-none -translate-x-1/2 shadow-xl border border-white/20"
            style={{ left: `${hoverScrubPercent * 100}%` }}
          >
            {formatTime(hoverScrubTime)}
          </div>
        )}
      </div>

      {/* Buttons Row */}
      <div className="flex items-center justify-between text-xs text-stone-200 pt-1 pointer-events-auto">
        {/* Left Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            onClick={onTogglePlay}
            className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white transition-all flex items-center justify-center cursor-pointer"
            title={isPlaying ? 'Пауза (Space)' : 'Воспроизведение (Space)'}
          >
            {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
          </button>

          <button
            onClick={onSeekPrevCue}
            className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer"
            title="Предыдущая фраза / -5 сек (←)"
          >
            <SkipBack className="w-4 h-4" />
          </button>

          <button
            onClick={onSeekNextCue}
            className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer"
            title="Следующая фраза / +5 сек (→)"
          >
            <SkipForward className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5 px-1 py-1 text-white/70 hover:text-white ml-0.5">
            <button
              onClick={onToggleMute}
              className="text-white/70 hover:text-white transition-colors cursor-pointer"
              title={isMuted ? 'Включить звук (M)' : 'Выключить звук (M)'}
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4 text-emerald-400" />
              )}
            </button>

            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume ?? 1}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              className="w-12 sm:w-16 h-1 accent-sky-400 bg-white/20 rounded-full cursor-pointer"
              title={`Громкость: ${Math.round((isMuted ? 0 : volume ?? 1) * 100)}%`}
            />
          </div>

          <div className="flex items-center gap-1.5 ml-1 sm:ml-2 font-mono text-xs text-white/60">
            <span className="text-white/80">{formatTime(currentTime)}</span>
            <span className="text-white/30 hidden sm:inline">/</span>
            <span className="text-white/50 hidden sm:inline">{formatTime(duration)}</span>
          </div>

          {onNextEpisode && (
            <button
              onClick={onNextEpisode}
              className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-full text-white/70 hover:text-white text-xs hover:bg-white/10 transition-colors cursor-pointer ml-1"
              title="Следующая серия"
            >
              <span>Вперед</span>
              <SkipForward className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Center Mode Switcher */}
        <div className="flex items-center bg-white/[0.08] backdrop-blur-md rounded-full p-0.5 border border-white/[0.08]">
          <button
            onClick={() => onSwitchPlayerMode('watch')}
            className={`px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
              playerMode === 'watch' ? 'bg-sky-500 text-white shadow-xs' : 'text-white/60 hover:text-white'
            }`}
            title="Режим просмотра (видео идет непрерывно, субтитры включены) (D)"
          >
            <Film className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Просмотр</span>
          </button>
          <button
            onClick={() => onSwitchPlayerMode('practice')}
            className={`px-3 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
              playerMode === 'practice' ? 'bg-sky-500 text-white shadow-xs' : 'text-white/60 hover:text-white'
            }`}
            title="Режим диктанта (интерактивная пауза для ввода текста) (D)"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Диктант</span>
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5">
          <button
            onClick={onOpenHelp}
            className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/50 hover:text-white transition-all cursor-pointer"
            title="Возможности и горячие клавиши плеера (H)"
          >
            <HelpCircle className="w-4 h-4 text-sky-300" />
          </button>

          {subtitleMenuSlot}

          <button
            onClick={onToggleSettings}
            className={`p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer ${
              isSettingsOpen ? 'bg-white/15 text-white' : ''
            }`}
            title="Настройки плеера"
          >
            <SettingsIcon className={`w-4 h-4 transition-transform duration-300 ${isSettingsOpen ? 'rotate-90 text-white' : ''}`} />
          </button>

          <button
            onClick={onToggleFullscreen}
            className="p-2 rounded-full hover:bg-white/10 active:scale-95 text-white/70 hover:text-white transition-all cursor-pointer"
            title={isFullscreen ? 'Выйти из полноэкранного режима (Enter/F)' : 'Во весь экран (Enter/F)'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
