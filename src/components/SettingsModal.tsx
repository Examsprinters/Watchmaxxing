import React from 'react';
import { X, Sliders } from 'lucide-react';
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
              <Sliders className="w-4 h-4 text-slate-700" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 tracking-tight">Настройки тренировки</h2>
              <p className="text-[11px] text-slate-400 font-normal">Параметры проверки и воспроизведения</p>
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

        {/* Content */}
        <div className="p-6 space-y-4.5 max-h-[75vh] overflow-y-auto">
          {/* Difficulty Level */}
          <div className="pb-4 border-b border-black/[0.06]">
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm font-semibold text-slate-900">Уровень сложности</div>
            </div>
            <p className="text-xs text-slate-500 mb-3 font-normal leading-relaxed">
              {settings.difficultyMode === 'easy'
                ? 'Простой: квадраты слов с первой буквой и пунктуацией'
                : settings.difficultyMode === 'medium'
                ? 'Средний: без первой буквы, вся пунктуация сохранена'
                : 'Обычный: свободный ввод текста без подсказок'}
            </p>
            
            {/* Apple Segmented Control */}
            <div className="flex bg-black/[0.04] p-1 rounded-xl border border-black/[0.04] text-xs font-medium gap-1">
              <button
                type="button"
                onClick={() => update('difficultyMode', 'easy')}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  settings.difficultyMode === 'easy'
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Простой
              </button>
              <button
                type="button"
                onClick={() => update('difficultyMode', 'medium')}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  settings.difficultyMode === 'medium'
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Средний
              </button>
              <button
                type="button"
                onClick={() => update('difficultyMode', 'normal')}
                className={`flex-1 py-1.5 rounded-lg transition-all cursor-pointer ${
                  settings.difficultyMode === 'normal'
                    ? 'bg-white text-slate-900 font-semibold shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Обычный
              </button>
            </div>
          </div>

          {/* Strict Punctuation */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-black/[0.06]">
            <div>
              <div className="text-sm font-semibold text-slate-900">Строгая пунктуация</div>
              <p className="text-xs text-slate-500 font-normal">Требовать точные точки, запятые, дефисы и апострофы</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(settings.strictPunctuation)}
                onChange={(e) => update('strictPunctuation', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all after:shadow-sm peer-checked:bg-blue-600 transition-colors" />
            </label>
          </div>

          {/* Strict Capitalization */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-black/[0.06]">
            <div>
              <div className="text-sm font-semibold text-slate-900">Учитывать регистр (Заглавные буквы)</div>
              <p className="text-xs text-slate-500 font-normal">Проверять заглавные буквы в начале предложений и именах</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(settings.strictCapitalization)}
                onChange={(e) => update('strictCapitalization', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all after:shadow-sm peer-checked:bg-blue-600 transition-colors" />
            </label>
          </div>

          {/* Auto advance */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-black/[0.06]">
            <div>
              <div className="text-sm font-semibold text-slate-900">Автопереход при 100% совпадении</div>
              <p className="text-xs text-slate-500 font-normal">Автоматически переходить к следующей фразе после верного ввода</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={Boolean(settings.autoAdvanceOnSuccess)}
                onChange={(e) => update('autoAdvanceOnSuccess', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all after:shadow-sm peer-checked:bg-blue-600 transition-colors" />
            </label>
          </div>

          {/* Replay after correct answer */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-black/[0.06]">
            <div>
              <div className="text-sm font-semibold text-slate-900">Проигрывать после правильного ответа</div>
              <p className="text-xs text-slate-500 font-normal">Повтор отрывка с субтитрами без размытия видео для закрепления на слух</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.replayAfterCorrect !== undefined ? Boolean(settings.replayAfterCorrect) : true}
                onChange={(e) => update('replayAfterCorrect', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all after:shadow-sm peer-checked:bg-blue-600 transition-colors" />
            </label>
          </div>

          {/* Skip Completed Cues on Rewind */}
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-black/[0.06]">
            <div>
              <div className="text-sm font-semibold text-slate-900">Просмотр пройденных фраз</div>
              <p className="text-xs text-slate-500 font-normal">При перемотке назад уже выполненные фразы воспроизводятся без остановки</p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={settings.skipCompletedOnRewind !== undefined ? Boolean(settings.skipCompletedOnRewind) : true}
                onChange={(e) => update('skipCompletedOnRewind', e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all after:shadow-sm peer-checked:bg-blue-600 transition-colors" />
            </label>
          </div>

          {/* Default Playback Speed */}
          <div className="pt-1 pb-3 border-b border-black/[0.06]">
            <div className="text-sm font-semibold text-slate-900 mb-2">Скорость воспроизведения по умолчанию</div>
            <div className="flex gap-2">
              {[0.75, 1.0, 1.25].map(speed => (
                <button
                  key={speed}
                  onClick={() => update('playbackSpeed', speed)}
                  className={`flex-1 py-2 text-xs font-mono font-medium rounded-xl border transition-all cursor-pointer ${
                    settings.playbackSpeed === speed
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-black/[0.03] text-slate-700 border-black/[0.06] hover:bg-black/[0.06]'
                  }`}
                >
                  {speed}x
                </button>
              ))}
            </div>
          </div>

          {/* Phrase End Tail Padding */}
          <div className="pt-1 pb-3 border-b border-black/[0.06]">
            <div className="text-sm font-semibold text-slate-900">Хвост в конце фразы</div>
            <p className="text-xs text-slate-500 font-normal mb-2">
              Доигрывать концовку дольше, не смещая начало субтитров (не залезая на следующую фразу)
            </p>
            <div className="flex gap-2">
              {[0, 0.2, 0.4, 0.6].map(tail => {
                const isActive = (settings.phraseEndTailSeconds ?? 0) === tail;
                return (
                  <button
                    key={tail}
                    type="button"
                    onClick={() => update('phraseEndTailSeconds', tail)}
                    className={`flex-1 py-2 text-xs font-mono font-medium rounded-xl border transition-all cursor-pointer ${
                      isActive
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-black/[0.03] text-slate-700 border-black/[0.06] hover:bg-black/[0.06]'
                    }`}
                  >
                    {tail === 0 ? '0с' : `+${tail}с`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* API Keys Configuration (Only RapidAPI, Deepgram, OMDb) */}
          <div className="pt-1 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-900">Ключи сервисов</div>
              <span className="text-[10px] text-slate-400 bg-black/[0.04] px-2 py-0.5 rounded-full font-mono">Опционально</span>
            </div>
            
            {/* Deepgram API Key */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">Deepgram API Key (Распознавание речи Nova-3)</span>
                <a 
                  href="https://console.deepgram.com" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline text-[11px]"
                >
                  deepgram.com
                </a>
              </div>
              <p className="text-[11px] text-slate-400 font-normal">
                Для высокоточного распознавания речи Nova-3 с таймингами слов и пунктуацией.
              </p>
              <input
                type="password"
                defaultValue={typeof window !== 'undefined' ? localStorage.getItem('deepgram_api_key') || '' : ''}
                onChange={(e) => {
                  try {
                    if (e.target.value.trim()) localStorage.setItem('deepgram_api_key', e.target.value.trim());
                    else localStorage.removeItem('deepgram_api_key');
                  } catch {}
                }}
                placeholder="Вставьте ключ Deepgram API..."
                className="w-full px-3 py-1.5 text-xs bg-black/[0.03] border border-black/[0.08] rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            {/* RapidAPI Key */}
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">RapidAPI Key (YouTube Captions & MP3)</span>
                <a 
                  href="https://rapidapi.com/belchiorarkad-FqvHs2EDOtP/api/youtube-captions" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline text-[11px]"
                >
                  youtube-captions
                </a>
              </div>
              <p className="text-[11px] text-slate-400 font-normal">
                Для извлечения субтитров (youtube-captions) и аудиодорожки с YouTube через RapidAPI.
              </p>
              <input
                type="password"
                defaultValue={typeof window !== 'undefined' ? localStorage.getItem('rapidapi_key') || '' : ''}
                onChange={(e) => {
                  try {
                    if (e.target.value.trim()) localStorage.setItem('rapidapi_key', e.target.value.trim());
                    else localStorage.removeItem('rapidapi_key');
                  } catch {}
                }}
                placeholder="Вставьте ключ RapidAPI..."
                className="w-full px-3 py-1.5 text-xs bg-black/[0.03] border border-black/[0.08] rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            {/* OMDb API Key */}
            <div className="space-y-1 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">OMDb API Key (Постеры и данные сериалов)</span>
                <a 
                  href="https://www.omdbapi.com/apikey.aspx" 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:underline text-[11px]"
                >
                  omdbapi.com
                </a>
              </div>
              <p className="text-[11px] text-slate-400 font-normal">
                Для поиска сериалов, фильмов и загрузки оригинальных постеров IMDb/OMDb.
              </p>
              <input
                type="password"
                defaultValue={typeof window !== 'undefined' ? localStorage.getItem('omdb_api_key') || '' : ''}
                onChange={(e) => {
                  try {
                    if (e.target.value.trim()) localStorage.setItem('omdb_api_key', e.target.value.trim());
                    else localStorage.removeItem('omdb_api_key');
                  } catch {}
                }}
                placeholder="Вставьте ключ OMDb API..."
                className="w-full px-3 py-1.5 text-xs bg-black/[0.03] border border-black/[0.08] rounded-xl text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-black/[0.02] border-t border-black/[0.06] flex items-center justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-black rounded-xl transition-all cursor-pointer shadow-2xs active:scale-[0.98]"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
