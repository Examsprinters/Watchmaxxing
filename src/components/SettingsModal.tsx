import React from 'react';
import { X, Settings as SettingsIcon } from 'lucide-react';
import { DictationSettings } from '../types/dictation';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: DictationSettings;
  onUpdateSettings: (newSettings: DictationSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  if (!isOpen) return null;

  const update = (key: keyof DictationSettings, value: any) => {
    onUpdateSettings({ ...settings, [key]: value });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-xl shadow-2xl border border-stone-200 w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SettingsIcon className="w-5 h-5 text-stone-700" />
            <h2 className="text-base font-semibold text-stone-900 font-serif">Practice Settings</h2>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Difficulty Level */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-stone-100">
            <div>
              <div className="text-sm font-medium text-stone-800">Уровень сложности</div>
              <p className="text-xs text-stone-500">
                {settings.difficultyMode === 'easy'
                  ? 'Простой: квадраты слов с первой буквой и пунктуацией'
                  : settings.difficultyMode === 'medium'
                  ? 'Средний: без первой буквы, вся пунктуация сохранена'
                  : 'Обычный: свободный ввод текста без подсказок'}
              </p>
            </div>
            <div className="flex bg-stone-100 p-0.5 rounded-lg border border-stone-200 text-xs font-medium gap-0.5">
              <button
                type="button"
                onClick={() => update('difficultyMode', 'easy')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  settings.difficultyMode === 'easy'
                    ? 'bg-amber-500 text-stone-950 font-bold shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Простой
              </button>
              <button
                type="button"
                onClick={() => update('difficultyMode', 'medium')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  settings.difficultyMode === 'medium'
                    ? 'bg-sky-500 text-white font-bold shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Средний
              </button>
              <button
                type="button"
                onClick={() => update('difficultyMode', 'normal')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  settings.difficultyMode === 'normal'
                    ? 'bg-stone-800 text-white font-bold shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Обычный
              </button>
            </div>
          </div>

          {/* Punctuation tolerance */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-stone-800">Strict Punctuation</div>
              <p className="text-xs text-stone-500">Require exact periods, commas, and hyphens</p>
            </div>
            <input
              type="checkbox"
              checked={settings.strictPunctuation}
              onChange={(e) => update('strictPunctuation', e.target.checked)}
              className="w-4 h-4 rounded text-stone-900 focus:ring-stone-800 border-stone-300"
            />
          </div>

          {/* Capitalization tolerance */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-stone-800">Strict Capitalization</div>
              <p className="text-xs text-stone-500">Enforce proper capitalization on first words and proper nouns</p>
            </div>
            <input
              type="checkbox"
              checked={settings.strictCapitalization}
              onChange={(e) => update('strictCapitalization', e.target.checked)}
              className="w-4 h-4 rounded text-stone-900 focus:ring-stone-800 border-stone-300"
            />
          </div>

          {/* Auto advance */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-stone-800">Auto-Advance on 100% Match</div>
              <p className="text-xs text-stone-500">Proceed to next sentence automatically after brief celebration</p>
            </div>
            <input
              type="checkbox"
              checked={settings.autoAdvanceOnSuccess}
              onChange={(e) => update('autoAdvanceOnSuccess', e.target.checked)}
              className="w-4 h-4 rounded text-stone-900 focus:ring-stone-800 border-stone-300"
            />
          </div>

          {/* Replay after correct answer */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-stone-800">Проигрывать после правильного ответа</div>
              <p className="text-xs text-stone-500">Повтор отрывка с субтитрами без размытия видео для закрепления на слух</p>
            </div>
            <input
              type="checkbox"
              checked={settings.replayAfterCorrect ?? true}
              onChange={(e) => update('replayAfterCorrect', e.target.checked)}
              className="w-4 h-4 rounded text-stone-900 focus:ring-stone-800 border-stone-300"
            />
          </div>

          {/* Skip Completed Cues on Rewind */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-medium text-stone-800">Просмотр пройденных фраз</div>
              <p className="text-xs text-stone-500">При перемотке назад уже выполненные предложения воспроизводятся для просмотра без остановки на диктант</p>
            </div>
            <input
              type="checkbox"
              checked={settings.skipCompletedOnRewind ?? true}
              onChange={(e) => update('skipCompletedOnRewind', e.target.checked)}
              className="w-4 h-4 rounded text-stone-900 focus:ring-stone-800 border-stone-300"
            />
          </div>

          {/* Default Playback Speed */}
          <div className="pt-2 border-t border-stone-100">
            <div className="text-sm font-medium text-stone-800 mb-1.5">Default Playback Speed</div>
            <div className="flex gap-2">
              {[0.75, 1.0, 1.25].map(speed => (
                <button
                  key={speed}
                  onClick={() => update('playbackSpeed', speed)}
                  className={`flex-1 py-1.5 text-xs font-mono font-medium rounded border transition-colors ${
                    settings.playbackSpeed === speed
                      ? 'bg-stone-900 text-stone-100 border-stone-900'
                      : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                  }`}
                >
                  {speed}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="px-6 py-3 bg-stone-50 border-t border-stone-100 text-right">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-md transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
