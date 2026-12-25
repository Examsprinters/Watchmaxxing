import React from 'react';
import { ChevronRight, Languages, Subtitles } from 'lucide-react';
import { SUBTITLE_SIZE_NAMES, SubtitleSize } from './playerTypes';

interface SubtitleMenuPopoverProps {
  isOpen: boolean;
  isYouTube: boolean;
  hasEnSegments: boolean;
  hasRuSegments: boolean;
  showEnSubtitles: boolean;
  showRuSubtitles: boolean;
  ytNativeCaptionsEnabled: boolean;
  subtitleSize: SubtitleSize;
  enSubFileInputRef: React.RefObject<HTMLInputElement | null>;
  ruSubFileInputRef: React.RefObject<HTMLInputElement | null>;
  videoFileInputRef: React.RefObject<HTMLInputElement | null>;
  onUploadEnglishSubtitles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUploadRussianSubtitles: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onUploadVideoFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onToggleEnSubtitles: (checked: boolean) => void;
  onToggleRuSubtitles: (checked: boolean) => void;
  onToggleYouTubeNativeCaptions: () => void;
  onOpenQuickSubModal: () => void;
  onDecreaseSubtitleSize: () => void;
  onIncreaseSubtitleSize: () => void;
}

/**
 * Subtitle track selector, font size adjuster, and Whisper/subtitle modal launcher.
 */
export const SubtitleMenuPopover: React.FC<SubtitleMenuPopoverProps> = ({
  isOpen,
  isYouTube,
  hasEnSegments,
  hasRuSegments,
  showEnSubtitles,
  showRuSubtitles,
  ytNativeCaptionsEnabled,
  subtitleSize,
  enSubFileInputRef,
  ruSubFileInputRef,
  videoFileInputRef,
  onUploadEnglishSubtitles,
  onUploadRussianSubtitles,
  onUploadVideoFile,
  onToggleMenu,
  onCloseMenu,
  onToggleEnSubtitles,
  onToggleRuSubtitles,
  onToggleYouTubeNativeCaptions,
  onOpenQuickSubModal,
  onDecreaseSubtitleSize,
  onIncreaseSubtitleSize,
}) => {
  return (
    <div className="relative">
      <input
        type="file"
        ref={enSubFileInputRef}
        accept=".srt,.vtt,.txt"
        className="hidden"
        onChange={onUploadEnglishSubtitles}
      />
      <input
        type="file"
        ref={ruSubFileInputRef}
        accept=".srt,.vtt,.txt"
        className="hidden"
        onChange={onUploadRussianSubtitles}
      />
      <input
        type="file"
        ref={videoFileInputRef}
        accept="video/*,.mkv,.mp4,.webm,.mov,.avi"
        className="hidden"
        onChange={onUploadVideoFile}
      />

      <button
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu();
        }}
        className={`px-2.5 py-1 rounded-full text-xs font-mono transition-all cursor-pointer flex items-center gap-1.5 ${
          showEnSubtitles || showRuSubtitles
            ? 'bg-sky-500/25 border border-sky-400/40 text-sky-200'
            : 'text-white/70 hover:text-white hover:bg-white/10'
        }`}
        title="Субтитры (S, 1, 2, C)"
      >
        <Subtitles className="w-3.5 h-3.5" />
        <span>
          {showEnSubtitles && showRuSubtitles
            ? 'EN + RU'
            : showEnSubtitles
            ? 'EN'
            : showRuSubtitles
            ? 'RU'
            : 'ВЫКЛ'}
        </span>
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-transparent"
            onClick={(e) => {
              e.stopPropagation();
              onCloseMenu();
            }}
          />
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-full mb-2 right-0 z-50 w-64 bg-stone-950/95 sm:bg-black/90 backdrop-blur-2xl border border-white/15 rounded-2xl shadow-2xl p-2.5 flex flex-col gap-2 select-none animate-in fade-in zoom-in-95 duration-150"
          >
            <div className="text-[10px] font-semibold text-white/40 uppercase tracking-wider px-1 pb-1 border-b border-white/10 flex items-center justify-between">
              <span>Субтитры</span>
              <Languages className="w-3 h-3 text-sky-400" />
            </div>

            <div className="space-y-1.5">
              {/* English track */}
              <label
                className={`flex items-center justify-between p-2 rounded-xl border transition-colors cursor-pointer ${
                  !hasEnSegments
                    ? 'opacity-60 border-dashed border-white/15 hover:bg-white/5'
                    : showEnSubtitles
                    ? 'bg-sky-500/20 border-sky-400/35 text-white'
                    : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    disabled={!hasEnSegments}
                    checked={Boolean(showEnSubtitles)}
                    onChange={(e) => onToggleEnSubtitles(e.target.checked)}
                    className="w-4 h-4 rounded accent-sky-500 cursor-pointer"
                  />
                  <span className="text-xs font-medium">Английские</span>
                </div>
                <span className="text-[10px] text-white/30 font-mono">[1]</span>
              </label>

              {/* Russian track */}
              <label
                className={`flex items-center justify-between p-2 rounded-xl border transition-colors ${
                  !hasRuSegments
                    ? 'opacity-60 border-dashed border-white/15 hover:bg-white/5'
                    : showRuSubtitles
                    ? 'bg-sky-500/20 border-sky-400/35 text-white cursor-pointer'
                    : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    disabled={!hasRuSegments}
                    checked={Boolean(showRuSubtitles)}
                    onChange={(e) => onToggleRuSubtitles(e.target.checked)}
                    className="w-4 h-4 rounded accent-sky-500 cursor-pointer disabled:cursor-not-allowed"
                  />
                  <span className="text-xs font-medium">Русские</span>
                </div>
                <span className="text-[10px] text-white/30 font-mono">[2]</span>
              </label>

              {/* YouTube Native CC */}
              {isYouTube && (
                <div
                  onClick={onToggleYouTubeNativeCaptions}
                  className={`flex items-center justify-between p-2 rounded-xl border transition-colors cursor-pointer ${
                    ytNativeCaptionsEnabled
                      ? 'bg-sky-500/20 border-sky-400/35 text-sky-200'
                      : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-4 h-4 rounded flex items-center justify-center text-[10px] font-bold ${
                        ytNativeCaptionsEnabled ? 'bg-sky-400 text-black' : 'bg-white/20 text-white/60'
                      }`}
                    >
                      {ytNativeCaptionsEnabled ? '✓' : ''}
                    </div>
                    <div>
                      <span className="text-xs font-medium block">Субтитры YouTube (CC)</span>
                      <span className="text-[9px] text-white/40 block">Встроенные автосубтитры</span>
                    </div>
                  </div>
                  <span className="text-[10px] text-white/30 font-mono">[C]</span>
                </div>
              )}

              {/* Quick Subtitle / Whisper AI Manager */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseMenu();
                  onOpenQuickSubModal();
                }}
                className="w-full flex items-center justify-between p-2 rounded-xl border border-sky-400/30 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 transition-colors cursor-pointer text-left"
                title="Распознать речь через Whisper AI или отредактировать субтитры"
              >
                <div className="flex items-center gap-2">
                  <Languages className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="text-xs font-medium">Whisper / Субтитры</span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-sky-400/70" />
              </button>
            </div>

            {/* Font size */}
            <div className="pt-2 border-t border-white/10 flex items-center justify-between">
              <div className="flex flex-col">
                <span className="text-xs font-medium text-white/90">Размер текста</span>
                <span className="text-[10px] text-white/45">{SUBTITLE_SIZE_NAMES[subtitleSize]}</span>
              </div>
              <div className="flex items-center bg-white/10 border border-white/15 rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDecreaseSubtitleSize();
                  }}
                  className="px-2.5 py-1 rounded-lg hover:bg-white/20 active:scale-95 text-white font-semibold text-xs transition-all cursor-pointer"
                  title="Уменьшить шрифт субтитров"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onIncreaseSubtitleSize();
                  }}
                  className="px-2.5 py-1 rounded-lg hover:bg-white/20 active:scale-95 text-white font-semibold text-xs transition-all cursor-pointer"
                  title="Увеличить шрифт субтитров"
                >
                  A+
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
