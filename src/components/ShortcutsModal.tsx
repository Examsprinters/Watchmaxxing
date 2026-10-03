import React from 'react';
import { X, Command } from 'lucide-react';

interface ShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  const shortcuts = [
    { key: 'Enter', desc: 'Проверить введенный текст (сравнение верно / неверно)' },
    { key: 'V (или Alt+V)', desc: 'Голосовой ввод: сказать фразу в микрофон' },
    { key: 'R / Tab', desc: 'Повтор фразы в оригинале (1.0x)' },
    { key: '0.75x', desc: 'Замедленный повтор фразы (0.75x)' },
    { key: '< и > (или , и .)', desc: 'Изменить скорость видео (0.5x – 2.0x)' },
    { key: '← (Стрелка влево)', desc: 'Предыдущая фраза / перемотка на 5 сек.' },
    { key: '→ (Стрелка вправо)', desc: 'Следующая фраза / перемотка вперед' },
    { key: 'Space', desc: 'Воспроизведение / Пауза' },
    { key: 'C', desc: 'Включить / выключить субтитры (CC) на экране' },
    { key: 'D', desc: 'Переключить режим: Просмотр / Диктант' },
  ];

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/30 backdrop-blur-md animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="bg-white/95 backdrop-blur-2xl rounded-[32px] shadow-[0_24px_70px_rgba(0,0,0,0.16),0_1px_0_rgba(255,255,255,0.95)_inset] border border-black/[0.08] w-full max-w-lg overflow-hidden select-none animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4.5 border-b border-black/[0.06] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-black/[0.04] border border-black/[0.05] text-slate-800 flex items-center justify-center">
              <Command className="w-4 h-4 text-slate-700" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 tracking-tight">Горячие клавиши</h2>
              <p className="text-[11px] text-slate-400 font-normal">Управление воспроизведением без мыши</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/[0.04] hover:bg-black/[0.08] text-slate-500 hover:text-slate-800 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* List of shortcuts */}
        <div className="p-6 space-y-2 max-h-[70vh] overflow-y-auto">
          {shortcuts.map((sc, i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-2 border-b border-black/[0.04] last:border-0">
              <span className="text-xs text-slate-600 font-normal">{sc.desc}</span>
              <kbd className="px-2.5 py-1 bg-black/[0.04] border border-black/[0.08] rounded-lg font-mono text-[11px] font-semibold text-slate-800 shadow-[0_1px_0_rgba(255,255,255,0.9)_inset] whitespace-nowrap">
                {sc.key}
              </kbd>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-black/[0.02] border-t border-black/[0.06] flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-black rounded-xl transition-all cursor-pointer shadow-2xs active:scale-[0.98]"
          >
            Понятно
          </button>
        </div>
      </div>
    </div>
  );
};
