import React, { useEffect } from 'react';
import { X, HelpCircle, Languages } from 'lucide-react';

interface PlayerControlsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PlayerControlsHelpModal: React.FC<PlayerControlsHelpModalProps> = ({
  isOpen,
  onClose,
}) => {
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'h' || e.key === 'H' || e.key === 'р' || e.key === 'Р') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-3xl bg-stone-950/80 sm:bg-black/75 backdrop-blur-3xl p-6 sm:p-8 shadow-[0_25px_80px_rgba(0,0,0,0.85)] relative border-0 text-white select-none animate-in fade-in zoom-in-95 duration-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Frosted specular top rim highlight without borders */}
        <div className="absolute inset-x-10 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/40 to-transparent pointer-events-none" />

        {/* Subtle Ambient Light Glows */}
        <div className="absolute -top-16 -right-16 w-56 h-56 bg-sky-500/15 blur-[90px] pointer-events-none rounded-full" />
        <div className="absolute -bottom-16 -left-16 w-56 h-56 bg-cyan-500/10 blur-[90px] pointer-events-none rounded-full" />

        {/* Header */}
        <div className="flex items-center justify-between pb-5 relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center text-sky-300 shadow-inner">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Управление плеером
              </h2>
              <p className="text-xs text-white/50 mt-0.5">
                Горячие клавиши и возможности режима просмотра
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-white/60 hover:text-white rounded-full hover:bg-white/10 transition-colors cursor-pointer"
            title="Закрыть (Esc или H)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Shortcuts Content Grid (matching reference screenshot) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3.5 pt-2 relative z-10 text-xs sm:text-[13px] leading-relaxed">
          {/* Left Column */}
          <div className="space-y-3.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">enter</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">переключить полноэкранный режим</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">T</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">перевести фразу субтитров</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">D</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">переключить режим (Просмотр / Диктант)</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">V</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">голосовой режим (произнесите фразу в микрофон)</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">A</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">автовоспроизведение серий</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">C</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">показать/скрыть субтитры</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-amber-300 shrink-0">B / M</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">шторка: скрыть встроенные субтитры в видео/YouTube</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">1,2...9</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">переключить язык субтитров</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">- (минус)</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">уменьшить размер субтитров</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">←</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">назад к предыдущей фразе или на 5 сек.</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">SHIFT + ← и SHIFT + →</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">изменить тайминг субтитров</span>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-3.5">
            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">space</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">поставить на паузу/начать проигрывание</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">H</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">справка по управлению плеером</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">P</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">автопауза при переходе на другие вкладки</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">S</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">переключить субтитры (en / en+ru / ru)</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">SHIFT + F</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">поиск и загрузка субтитров</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">= (равно)</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">увеличить размер субтитров</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">→</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">вперед к следующей фразе или на 5 сек.</span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-mono font-bold text-sky-300 shrink-0">SHIFT + &lt; и SHIFT + &gt;</span>
              <span className="text-white/40">—</span>
              <span className="text-white/80">изменить скорость воспроизведения</span>
            </div>
          </div>
        </div>

        {/* Feature Badges Footer */}
        <div className="mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs text-white/50 relative z-10">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 text-sky-200">
              <Languages className="w-3.5 h-3.5 text-sky-400" />
              <span>Двойные субтитры (EN + RU)</span>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white/5 text-cyan-200">
              <span>Режим: Просмотр / Диктант</span>
            </span>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-medium transition-colors cursor-pointer ml-auto"
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
};
