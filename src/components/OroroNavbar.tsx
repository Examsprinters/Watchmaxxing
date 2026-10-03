import React from 'react';
import { Headphones } from 'lucide-react';
import { Series } from '../types/dictation';
import { SeriesSearchDropdown } from './SeriesSearchDropdown';

interface OroroNavbarProps {
  onGoToHome?: () => void;
  onOpenAddVideoModal?: () => void;
  existingSeriesList?: Series[];
  onAddSeries?: (newSeries: Series) => void;
  onSelectSeries?: (series: Series) => void;
}

export const OroroNavbar: React.FC<OroroNavbarProps> = ({
  onGoToHome,
  existingSeriesList = [],
  onAddSeries,
  onSelectSeries,
}) => {
  return (
    <nav className="bg-white/80 backdrop-blur-2xl text-slate-900 border-b border-black/[0.06] sticky top-0 z-40 transition-colors shadow-[0_1px_0_rgba(255,255,255,0.9)_inset]">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
        
        {/* Left: Brand Logo & Title (Apple HIG Minimal Elegance) */}
        <div 
          onClick={onGoToHome}
          className="flex items-center gap-3 cursor-pointer group select-none shrink-0"
          title="На главную"
        >
          <div className="w-9 h-9 rounded-2xl bg-black/[0.035] border border-black/[0.06] text-slate-900 flex items-center justify-center transition-all duration-200 group-hover:bg-black/[0.06] group-active:scale-95 shadow-[0_1px_0_rgba(255,255,255,0.9)_inset]">
            <Headphones className="w-4.5 h-4.5 text-slate-800" />
          </div>
          
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-slate-900 tracking-tight leading-tight group-hover:text-blue-600 transition-colors">
              Ещё один тренажёр по аудированию
            </span>
          </div>
        </div>

        {/* Right: Search Bar with Dropdown */}
        <div className="flex items-center gap-2 sm:gap-3">
          {onAddSeries && (
            <SeriesSearchDropdown 
              existingSeriesList={existingSeriesList}
              onAddSeries={onAddSeries}
              onSelectSeries={onSelectSeries}
            />
          )}
        </div>

      </div>
    </nav>
  );
};
