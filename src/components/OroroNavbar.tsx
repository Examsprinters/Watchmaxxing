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
    <nav className="bg-white/80 backdrop-blur-xl text-slate-800 border-b border-slate-200/60 sticky top-0 z-40 transition-colors">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 sm:h-18 flex items-center justify-between gap-4">
        
        {/* Left: Brand Logo & Title */}
        <div 
          onClick={onGoToHome}
          className="flex items-center gap-3 cursor-pointer group select-none shrink-0"
          title="На главную"
        >
          <div className="w-10 h-10 rounded-2xl bg-blue-100/90 text-blue-600 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform duration-200">
            <Headphones className="w-5 h-5 text-blue-600 fill-blue-600/20" />
          </div>
          
          <div className="flex flex-col">
            <span className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight leading-tight group-hover:text-blue-600 transition-colors">
              Ещё один тренажёр по аудированию
            </span>
          </div>
        </div>

        {/* Right: Search Bar with Dropdown (Replacing "Занятия лично") */}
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
