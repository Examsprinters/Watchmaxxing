import React from 'react';
import { Settings as SettingsIcon, X } from 'lucide-react';
import { DictationSettings } from '../../types/dictation';

interface PlayerSettingsPopoverProps {
  isOpen: boolean;
  subtitleOffset: number;
  autoPlayNext: boolean;
  replayAfterCorrect: boolean;
  skipCompletedOnRewind: boolean;
  phraseEndTailSeconds: number;
  difficulty: 'easy' | 'medium' | 'normal';
  settings: DictationSettings;
  onClose: () => void;
  onUpdateSubtitleOffset: (delta: number) => void;
  onResetSubtitleOffset: () => void;
  onToggleAutoPlayNext: () => void;
  onToggleReplayAfterCorrect: () => void;
  onToggleSkipCompletedOnRewind: () => void;
  onUpdateSettings?: (settings: DictationSettings) => void;
  onUpdateDifficulty?: (mode: 'easy' | 'medium' | 'normal') => void;
  onShowFeedback: (msg: string, durationMs?: number) => void;
}

/**
 * Floating Liquid Glass settings menu inside the player.
 */
export const PlayerSettingsPopover: React.FC<PlayerSettingsPopoverProps> = ({
  isOpen,
  subtitleOffset,
  autoPlayNext,
  replayAfterCorrect,
  skipCompletedOnRewind,
  phraseEndTailSeconds,
  difficulty,
  settings,
  onClose,
  onUpdateSubtitleOffset,
  onResetSubtitleOffset,
  onToggleAutoPlayNext,
  onToggleReplayAfterCorrect,
  onToggleSkipCompletedOnRewind,
  onUpdateSettings,
  onUpdateDifficulty,
  onShowFeedback,
}) => {
  if (!isOpen) return null;

  return (
    <>
      <div onClick={onClose} className="absolute inset-0 z-38 bg-transparent" />
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-16 sm:bottom-20 right-3 sm:right-6 z-40 w-[calc(100%-1.5rem)] sm:w-[350px] bg-stone-950/70 sm:bg-black/65 backdrop-blur-2xl border border-white/15 rounded-3xl shadow-2xl p-4 sm:p-5 text-stone-100 select-none animate-in fade-in zoom-in-95 duration-200"
      >
        <div className="absolute inset-x-8 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none" />

        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-xl bg-white/10 text-white/90 border border-white/10">
              <SettingsIcon className="w-4 h-4" />
            </div>
            <span className="font-semibold text-sm text-white tracking-wide">Настройки</span>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-white/60 hover:text-white transition-colors cursor-pointer"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Settings Body */}
        <div className="space-y-4 pt-3.5 text-xs">
          {/* SUBTITLE TIMING SYNC */}
          <div className="flex items-center justify-between">
            <div>
              <span className="font-medium text-white/90">Синхронизация субтитров</span>
              <p className="text-[11px] text-white/40 mt-0.5">
                {subtitleOffset === 0
                  ? '0.0 сек (точно)'
                  : `${subtitleOffset > 0 ? '+' : ''}${subtitleOffset.toFixed(1)} сек (${subtitleOffset > 0 ? 'позже' : 'раньше'})`}
              </p>
            </div>
            <div className="flex items-center gap-1 bg-white/10 border border-white/15 rounded-xl p-0.5">
              <button
                onClick={() => onUpdateSubtitleOffset(-0.1)}
                className="px-2 py-1 rounded-lg hover:bg-white/20 text-white font-mono text-xs transition-colors cursor-pointer"
                title="Субтитры раньше (-0.1 сек)"
              >
                -0.1s
              </button>
              {subtitleOffset !== 0 && (
                <button
                  onClick={onResetSubtitleOffset}
                  className="px-1.5 py-1 rounded-lg hover:bg-white/20 text-white/60 hover:text-white font-mono text-[10px] transition-colors cursor-pointer"
                  title="Сбросить синхронизацию"
                >
                  0
                </button>
              )}
              <button
                onClick={() => onUpdateSubtitleOffset(0.1)}
                className="px-2 py-1 rounded-lg hover:bg-white/20 text-white font-mono text-xs transition-colors cursor-pointer"
                title="Субтитры позже (+0.1 сек)"
              >
                +0.1s
              </button>
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* AUTOPLAY NEXT EPISODE */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <div className="font-medium text-white/90">Автовоспроизведение серий (A)</div>
              <p className="text-[11px] text-white/40 mt-0.5 leading-tight">
                Автоматически переходить к следующей серии в конце
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleAutoPlayNext}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                autoPlayNext ? 'bg-sky-500' : 'bg-white/15'
              }`}
              title={autoPlayNext ? 'Включено' : 'Выключено'}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                  autoPlayNext ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* REPLAY AFTER CORRECT */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <div className="font-medium text-white/90">Проигрывать после правильного ответа</div>
              <p className="text-[11px] text-white/40 mt-0.5 leading-tight">
                Повтор фразы с субтитрами для закрепления на слух
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleReplayAfterCorrect}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                replayAfterCorrect ? 'bg-sky-500' : 'bg-white/15'
              }`}
              title={replayAfterCorrect ? 'Включено' : 'Выключено'}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                  replayAfterCorrect ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* SKIP COMPLETED ON REWIND */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1">
              <div className="font-medium text-white/90">Просмотр пройденных фраз</div>
              <p className="text-[11px] text-white/40 mt-0.5 leading-tight">
                При перемотке назад не повторять диктант для уже выполненных предложений
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleSkipCompletedOnRewind}
              className={`w-12 h-6.5 rounded-full transition-colors relative p-0.5 shrink-0 cursor-pointer ${
                skipCompletedOnRewind ? 'bg-sky-500' : 'bg-white/15'
              }`}
              title={skipCompletedOnRewind ? 'Включено (по умолчанию)' : 'Выключено'}
            >
              <div
                className={`w-5.5 h-5.5 rounded-full bg-white shadow-md transition-transform duration-200 ${
                  skipCompletedOnRewind ? 'translate-x-5.5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* PHRASE END TAIL PADDING */}
          <div>
            <div className="font-medium text-white/90 mb-1">Хвост в конце фразы</div>
            <p className="text-[11px] text-white/40 mb-2 leading-tight">
              Доигрывает концовку, не смещая начало субтитров
            </p>
            <div className="flex bg-black/40 p-1 rounded-2xl border border-white/10 w-full gap-0.5">
              {[0, 0.2, 0.4, 0.6].map((tail) => {
                const isActive = phraseEndTailSeconds === tail;
                return (
                  <button
                    key={tail}
                    type="button"
                    onClick={() => {
                      onUpdateSettings?.({ ...settings, phraseEndTailSeconds: tail });
                      onShowFeedback(tail === 0 ? 'Хвост фразы: 0с (выкл)' : `Хвост фразы: +${tail}с`);
                    }}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-mono font-medium transition-all cursor-pointer ${
                      isActive
                        ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40 shadow-sm font-semibold'
                        : 'text-white/50 hover:text-white'
                    }`}
                  >
                    {tail === 0 ? '0с' : `+${tail}с`}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="h-[1px] bg-white/10" />

          {/* DIFFICULTY SEGMENTED CONTROL */}
          <div>
            <div className="font-medium text-white/90 mb-1.5">Сложность диктанта</div>
            <p className="text-[11px] text-white/40 mb-2 leading-tight">
              {difficulty === 'easy'
                ? 'Простой: квадраты слов с первой буквой и пунктуацией'
                : difficulty === 'medium'
                ? 'Средний: без первой буквы, вся пунктуация сохранена'
                : 'Обычный: свободный ввод текста без подсказок'}
            </p>
            <div className="flex bg-black/40 p-1 rounded-2xl border border-white/10 w-full gap-0.5">
              {(['easy', 'medium', 'normal'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => onUpdateDifficulty?.(mode)}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                    difficulty === mode
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40 shadow-sm font-semibold'
                      : 'text-white/50 hover:text-white'
                  }`}
                >
                  {mode === 'easy' ? 'Простой' : mode === 'medium' ? 'Средний' : 'Обычный'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
