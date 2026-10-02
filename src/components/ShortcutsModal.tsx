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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-xl shadow-2xl border border-stone-200 w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Command className="w-5 h-5 text-stone-700" />
            <h2 className="text-base font-semibold text-stone-900 font-serif">Keyboard Shortcuts</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-3">
          {shortcuts.map((sc, i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-1.5 border-b border-stone-100 last:border-0">
              <span className="text-xs text-stone-600">{sc.desc}</span>
              <kbd className="px-2 py-1 bg-stone-100 border border-stone-300 rounded font-mono text-xs font-semibold text-stone-800 shadow-2xs whitespace-nowrap">
                {sc.key}
              </kbd>
            </div>
          ))}
        </div>

        <div className="px-6 py-3 bg-stone-50 border-t border-stone-100 text-center">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-stone-700 hover:text-stone-900 bg-white border border-stone-200 rounded-md transition-colors shadow-2xs"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
