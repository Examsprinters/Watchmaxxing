import React from 'react';
import { Trash2, X } from 'lucide-react';
import { Series } from '../types/dictation';

interface ConfirmDeleteModalProps {
  series: Series | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  series,
  isOpen,
  onClose,
  onConfirm,
}) => {
  if (!isOpen || !series) return null;

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-md animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-sm rounded-[28px] bg-white/95 backdrop-blur-2xl border border-black/[0.08] p-6 shadow-[0_24px_70px_rgba(0,0,0,0.18),0_1px_0_rgba(255,255,255,0.95)_inset] relative text-slate-800 select-none animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3.5 border-b border-black/[0.06]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600 shadow-2xs">
              <Trash2 className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
              Удаление
            </h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-black/[0.04] hover:bg-black/[0.08] text-slate-400 hover:text-slate-700 flex items-center justify-center transition-all cursor-pointer active:scale-95"
            title="Закрыть"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-4">
          <p className="text-xs text-slate-700 leading-relaxed font-normal">
            Вы уверены, что хотите удалить <span className="font-semibold text-slate-900">«{series.title}»</span>?
          </p>
          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed font-normal">
            {series.mediaType === 'movie' ? 'Фильм' : 'Сериал'} и все связанные серии ({series.episodes.length}) будут удалены из библиотеки.
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-black/[0.06]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-black/[0.04] transition-all cursor-pointer active:scale-95"
          >
            Отмена
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="px-4.5 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 shadow-2xs transition-all cursor-pointer active:scale-95"
          >
            Удалить
          </button>
        </div>
      </div>
    </div>
  );
};
