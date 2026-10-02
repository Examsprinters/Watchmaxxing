import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Search, 
  X, 
  Loader2, 
  Plus, 
  Check, 
  Film, 
  Tv, 
  Star
} from 'lucide-react';
import { searchTvShows, buildSeriesFromSearchResult, SearchResultItem } from '../utils/seriesSearchService';
import { Series } from '../types/dictation';

interface SeriesSearchDropdownProps {
  existingSeriesList: Series[];
  onAddSeries: (newSeries: Series) => void;
  onSelectSeries?: (series: Series) => void;
}

export const SeriesSearchDropdown: React.FC<SeriesSearchDropdownProps> = ({
  existingSeriesList,
  onAddSeries,
  onSelectSeries,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [filterType, setFilterType] = useState<'all' | 'movie' | 'series'>('all');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set());

  const containerRef = useRef<HTMLDivElement>(null);
  const debounceTimerRef = useRef<any>(null);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Trigger search on query change
  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

    const trimmed = query.trim();
    if (!trimmed || trimmed.length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    debounceTimerRef.current = setTimeout(async () => {
      try {
        const items = await searchTvShows(trimmed);
        setResults(items);
        setIsOpen(true);
      } catch (err) {
        console.error('Search error:', err);
      } finally {
        setIsLoading(false);
      }
    }, 280);

    return () => clearTimeout(debounceTimerRef.current);
  }, [query]);

  // Filtered results based on tab
  const filteredResults = useMemo(() => {
    if (filterType === 'all') return results;
    return results.filter(r => r.mediaType === filterType);
  }, [results, filterType]);

  // Check if an item is already in user's series list
  const isAlreadyInLibrary = (item: SearchResultItem) => {
    if (addedIds.has(item.id)) return true;
    const cleanSearchTitle = item.title.toLowerCase().trim();
    return existingSeriesList.some(s => {
      const cleanExisting = s.title.toLowerCase().trim();
      return cleanExisting === cleanSearchTitle || (item.imdbId && s.imdbId === item.imdbId);
    });
  };

  const handleAdd = async (item: SearchResultItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (addingId || isAlreadyInLibrary(item)) return;

    setAddingId(item.id);
    try {
      const fullSeries = await buildSeriesFromSearchResult(item);
      onAddSeries(fullSeries);
      setAddedIds(prev => new Set(prev).add(item.id));
      if (onSelectSeries) {
        onSelectSeries(fullSeries);
      }
    } catch (err) {
      console.error('Failed to add item:', err);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      {/* Search Input Bar */}
      <div className="relative flex items-center w-52 sm:w-64 md:w-80 transition-all">
        <Search className="absolute left-3.5 w-4 h-4 text-slate-400 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => {
            if (results.length > 0) setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder="Поиск фильмов и сериалов..."
          className="w-full pl-9.5 pr-8 py-2 rounded-full bg-slate-100/90 hover:bg-slate-200/60 focus:bg-white border border-slate-200/70 focus:border-blue-500/80 focus:ring-3 focus:ring-blue-500/15 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 transition-all outline-hidden shadow-2xs"
        />

        {isLoading ? (
          <Loader2 className="absolute right-3 w-4 h-4 text-blue-500 animate-spin" />
        ) : query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              setIsOpen(false);
            }}
            className="absolute right-2.5 p-1 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>

      {/* Floating Dropdown under search input */}
      {isOpen && query.trim().length >= 2 && (
        <div 
          className="absolute right-0 top-full mt-2 w-[340px] sm:w-[500px] md:w-[560px] max-h-[78vh] overflow-y-auto bg-white/98 backdrop-blur-2xl rounded-[28px] border border-slate-200/90 shadow-[0_20px_60px_rgba(0,0,0,0.16)] p-3 sm:p-4 z-50 animate-in fade-in zoom-in-95 duration-150 flex flex-col gap-2.5"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header with OMDb & IMDb badge & filter tabs */}
          <div className="px-2 pt-0.5 pb-2 flex flex-col gap-2 border-b border-slate-100">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                База OMDb & IMDb
              </span>

              <span className="text-[11px] text-slate-400 font-mono">
                {filteredResults.length} {filteredResults.length === 1 ? 'найден' : 'найдено'}
              </span>
            </div>

            {/* Filter Chips: Все / Фильмы / Сериалы */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setFilterType('all')}
                className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  filterType === 'all'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                }`}
              >
                Все ({results.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterType('movie')}
                className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                  filterType === 'movie'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                }`}
              >
                <Film className="w-3 h-3" />
                <span>Фильмы ({results.filter(r => r.mediaType === 'movie').length})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterType('series')}
                className={`px-3 py-1 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                  filterType === 'series'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                }`}
              >
                <Tv className="w-3 h-3" />
                <span>Сериалы ({results.filter(r => r.mediaType === 'series').length})</span>
              </button>
            </div>
          </div>

          {/* Results List */}
          {filteredResults.length === 0 && !isLoading ? (
            <div className="py-8 text-center text-slate-400 text-xs flex flex-col items-center gap-1.5">
              <span>Ничего не найдено по запросу «{query}»</span>
              <span className="text-[11px] text-slate-400">
                Попробуйте ввести название на английском или русском языке (например, Dune, Deadpool, Gladiator, Oppenheimer)
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredResults.map((item) => {
                const inLibrary = isAlreadyInLibrary(item);
                const isAddingThis = addingId === item.id;
                const isMovie = item.mediaType === 'movie';

                return (
                  <div
                    key={item.id}
                    className="group bg-slate-50/70 hover:bg-white rounded-2xl p-3 sm:p-3.5 border border-slate-100/90 hover:border-slate-200/90 shadow-2xs hover:shadow-md transition-all duration-200 flex gap-3.5 items-center"
                  >
                    {/* Poster */}
                    <div className="relative w-16 sm:w-20 aspect-[2/3] shrink-0 rounded-xl overflow-hidden bg-slate-200 shadow-2xs">
                      <img
                        src={item.posterUrl}
                        alt={item.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (!target.dataset.triedProxy && item.posterUrl?.startsWith('http')) {
                            target.dataset.triedProxy = 'true';
                            target.src = `https://wsrv.nl/?url=${encodeURIComponent(item.posterUrl)}&w=300&fit=cover`;
                          }
                        }}
                      />

                      {item.rating && item.rating !== '—' && (
                        <div className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[9px] font-bold text-amber-400 flex items-center gap-0.5 shadow-2xs">
                          <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                          <span>{item.rating}</span>
                        </div>
                      )}
                    </div>

                    {/* Details */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between self-stretch py-0.5">
                      <div>
                        <div className="flex items-baseline justify-between gap-1.5">
                          <h4 className="text-sm sm:text-base font-bold text-slate-900 truncate group-hover:text-blue-600 transition-colors">
                            {item.title}
                          </h4>
                          {item.year && (
                            <span className="text-xs text-slate-400 font-mono shrink-0">
                              {item.year}
                            </span>
                          )}
                        </div>

                        {/* Badges: Type (Фильм / Сериал) + Genres */}
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {isMovie ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200/70 text-[10px] text-indigo-700 font-bold uppercase tracking-wider">
                              <Film className="w-2.5 h-2.5" />
                              <span>Фильм</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200/70 text-[10px] text-blue-700 font-bold uppercase tracking-wider">
                              <Tv className="w-2.5 h-2.5" />
                              <span>Сериал</span>
                            </span>
                          )}

                          {item.runtime && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200/60 text-[10px] text-slate-600 font-mono">
                              {item.runtime}
                            </span>
                          )}

                          {item.genres.slice(0, 2).map((genre, idx) => (
                            <span 
                              key={idx}
                              className="px-2 py-0.5 rounded-md bg-white border border-slate-200/60 text-[10px] text-slate-500 font-medium"
                            >
                              {genre}
                            </span>
                          ))}
                        </div>

                        {/* Summary / Plot */}
                        {item.summary && (
                          <p className="text-xs text-slate-500 line-clamp-2 mt-1.5 leading-snug">
                            {item.summary}
                          </p>
                        )}
                      </div>

                      {/* Add Button */}
                      <div className="mt-2.5 flex items-center justify-between pt-1">
                        <span className="text-[11px] text-slate-400 truncate font-mono">
                          {item.imdbId || (isMovie ? 'Фильм' : 'Сериал')}
                        </span>

                        {inLibrary ? (
                          <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-emerald-50 border border-emerald-200/60 text-emerald-700 font-bold text-xs">
                            <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                            <span>В коллекции</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => handleAdd(item, e)}
                            disabled={isAddingThis}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-bold text-xs shadow-xs shadow-blue-500/25 active:scale-95 transition-all cursor-pointer"
                          >
                            {isAddingThis ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>Загрузка...</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                <span>Добавить</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
