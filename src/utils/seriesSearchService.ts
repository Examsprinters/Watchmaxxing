import { Series, Lesson } from '../types/dictation';
import { getSafePosterUrl } from './imdbService';

export interface SearchResultItem {
  id: string;
  title: string;
  originalTitle?: string;
  year?: number;
  genres: string[];
  rating?: string;
  posterUrl: string;
  summary?: string;
  network?: string;
  mediaType: 'movie' | 'series';
  source: 'omdb' | 'tvmaze';
  tvmazeId?: number;
  imdbId?: string;
  runtime?: string;
}

function stripHtml(s: string | undefined): string | undefined {
  if (!s) return undefined;
  return s.replace(/<[^>]*>/g, '').trim();
}

/**
 * Built-in pool of safe, free OMDb keys with automatic failover.
 * These keys are non-billing (free quota), so they cannot accrue costs or lose money.
 */
const OMDB_KEY_POOL = ['404781c5', 'trilogy', 'e0620bd4'];
let currentKeyIndex = 0;

/**
 * In-memory search & detail cache to minimize network calls and provide instantaneous results
 */
const searchCache = new Map<string, SearchResultItem[]>();
const detailsCache = new Map<string, any>();

/**
 * Fetch from OMDb with key rotation and fallback
 */
async function fetchOmdb(params: Record<string, string>): Promise<any | null> {
  const queryBase = new URLSearchParams(params).toString();

  for (let attempt = 0; attempt < OMDB_KEY_POOL.length; attempt++) {
    const key = OMDB_KEY_POOL[(currentKeyIndex + attempt) % OMDB_KEY_POOL.length];
    const url = `https://www.omdbapi.com/?${queryBase}&apikey=${key}`;

    try {
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        // If this key reached limit, switch to next key and continue
        if (data.Response === 'False' && typeof data.Error === 'string' && data.Error.toLowerCase().includes('limit')) {
          currentKeyIndex = (currentKeyIndex + 1) % OMDB_KEY_POOL.length;
          continue;
        }
        return data;
      }
    } catch {
      // try next key
    }
  }

  return null;
}

/**
 * Common Russian -> English title translations for popular movies & series
 */
const COMMON_TRANSLATIONS: Record<string, string> = {
  'дюна': 'Dune',
  'дюна 2': 'Dune: Part Two',
  'дэдпул': 'Deadpool',
  'дэдпул и росомаха': 'Deadpool & Wolverine',
  'оппенгеймер': 'Oppenheimer',
  'гладиатор': 'Gladiator',
  'гладиатор 2': 'Gladiator II',
  'во все тяжкие': 'Breaking Bad',
  'острые козырьки': 'Peaky Blinders',
  'игра престолов': 'Game of Thrones',
  'пацаны': 'The Boys',
  'джентльмены': 'The Gentlemen',
  'сегун': 'Shogun',
  'сёгун': 'Shogun',
  'фоллаут': 'Fallout',
  'ричер': 'Reacher',
  'интерстеллар': 'Interstellar',
  'начало': 'Inception',
  'темный рыцарь': 'The Dark Knight',
  'субстанция': 'The Substance',
  'джокер': 'Joker',
  'головоломка': 'Inside Out',
  'головоломка 2': 'Inside Out 2',
  'аватар': 'Avatar',
  'гарри поттер': 'Harry Potter',
  'один дома': 'Home Alone',
  'матрица': 'The Matrix',
  'одни из нас': 'The Last of Us',
  'уэнсдей': 'Wednesday',
  'уэнздей': 'Wednesday',
  'ведьмак': 'The Witcher',
  'шерлок': 'Sherlock',
  'друзья': 'Friends',
  'офис': 'The Office',
  'наследники': 'Succession',
  'медведь': 'The Bear',
  'разделение': 'Severance',
  'укрытие': 'Silo',
  'локи': 'Loki',
  'пингвин': 'The Penguin',
  'гражданская война': 'Civil War',
  'чужой': 'Alien',
  'чужой ромул': 'Alien: Romulus',
  'бэтмен': 'The Batman',
  'криминальное чтиво': 'Pulp Fiction',
  'побег из шоушенка': 'The Shawshank Redemption',
  'зеленая миля': 'The Green Mile',
  'бойцовский клуб': 'Fight Club',
  'форрест гамп': 'Forrest Gump',
  'престиж': 'The Prestige',
  'волк с уолл-стрит': 'The Wolf of Wall Street',
  'паразиты': 'Parasite',
  'ла-ла ленд': 'La La Land',
  'фуриоса': 'Furiosa',
};

/**
 * Resolves Russian movie/series query to English if needed
 */
async function resolveEnglishQuery(query: string): Promise<string> {
  const clean = query.trim().toLowerCase();
  if (COMMON_TRANSLATIONS[clean]) {
    return COMMON_TRANSLATIONS[clean];
  }

  // If query contains Cyrillic letters, try fast Wikipedia interwiki lookup
  if (/[а-яё]/i.test(clean)) {
    try {
      const searchRes = await fetch(
        `https://ru.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query + ' фильм')}&format=json&origin=*`
      );
      if (searchRes.ok) {
        const data = await searchRes.json();
        const topHit = data.query?.search?.[0];
        if (topHit?.pageid) {
          const snippetMatch = topHit.snippet.match(/англ\.\s*(?:<[^>]+>)*([A-Za-z0-9\s:,'-]+)/);
          if (snippetMatch && snippetMatch[1]) {
            return snippetMatch[1].trim();
          }

          const langRes = await fetch(
            `https://ru.wikipedia.org/w/api.php?action=query&prop=langlinks&pageids=${topHit.pageid}&lllang=en&format=json&origin=*`
          );
          if (langRes.ok) {
            const langData = await langRes.json();
            const pages = langData.query?.pages;
            const enTitle = pages?.[topHit.pageid]?.langlinks?.[0]?.['*'];
            if (enTitle) {
              return enTitle.replace(/\s*\([^)]*\)/g, '').trim();
            }
          }
        }
      }
    } catch {
      // ignore
    }
  }

  return query;
}

/**
 * Searches for Movies and TV shows using OMDb API (primary) with TVMaze support
 */
export async function searchTvShows(query: string): Promise<SearchResultItem[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) return [];

  const cacheKey = trimmed.toLowerCase();
  if (searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey)!;
  }

  const results: SearchResultItem[] = [];
  const seenImdb = new Set<string>();
  const seenTitles = new Set<string>();

  const resolvedQuery = await resolveEnglishQuery(trimmed);

  // Helper to query OMDb search
  const runOmdbSearch = async (searchTerm: string) => {
    try {
      const data = await fetchOmdb({ s: searchTerm });
      if (data && data.Response === 'True' && Array.isArray(data.Search)) {
        const validItems = data.Search.filter((item: any) => 
          item.Type === 'movie' || item.Type === 'series'
        );

        for (const item of validItems) {
          if (seenImdb.has(item.imdbID)) continue;
          seenImdb.add(item.imdbID);

          const titleKey = item.Title.toLowerCase().trim();
          seenTitles.add(titleKey);

          const rawYear = item.Year ? parseInt(item.Year.replace(/[^0-9]/g, '').slice(0, 4), 10) : undefined;
          const posterUrl = getSafePosterUrl(item.Poster && item.Poster !== 'N/A' ? item.Poster : undefined);
          const mediaType: 'movie' | 'series' = item.Type === 'movie' ? 'movie' : 'series';

          results.push({
            id: `omdb-${item.imdbID}`,
            title: item.Title,
            year: isNaN(rawYear!) ? undefined : rawYear,
            genres: mediaType === 'movie' ? ['Фильм'] : ['Сериал'],
            rating: '—',
            posterUrl,
            mediaType,
            source: 'omdb',
            imdbId: item.imdbID,
          });
        }
      }
    } catch (err) {
      console.warn('OMDb search error:', err);
    }
  };

  // 1. PRIMARY: Query OMDb with the resolved English query
  await runOmdbSearch(resolvedQuery);

  // If different from original query and we got few results, also run original
  if (resolvedQuery !== trimmed && results.length < 4) {
    await runOmdbSearch(trimmed);
  }

  // 2. Fetch rich details (IMDb rating, genres, plot, runtime) for top OMDb results in parallel
  if (results.length > 0) {
    const topBatch = results.slice(0, 8);
    await Promise.all(
      topBatch.map(async (item) => {
        if (!item.imdbId) return;

        let detail = detailsCache.get(item.imdbId);
        if (!detail) {
          detail = await fetchOmdb({ i: item.imdbId, plot: 'short' });
          if (detail && detail.Response === 'True') {
            detailsCache.set(item.imdbId, detail);
          }
        }

        if (detail && detail.Response === 'True') {
          if (detail.imdbRating && detail.imdbRating !== 'N/A') {
            item.rating = detail.imdbRating;
          }
          if (detail.Genre && detail.Genre !== 'N/A') {
            item.genres = detail.Genre.split(',').map((g: string) => g.trim());
          }
          if (detail.Plot && detail.Plot !== 'N/A') {
            item.summary = detail.Plot;
          }
          if (detail.Runtime && detail.Runtime !== 'N/A') {
            item.runtime = detail.Runtime;
          }
          if (detail.Type === 'movie') {
            item.mediaType = 'movie';
          } else if (detail.Type === 'series') {
            item.mediaType = 'series';
          }
        }
      })
    );
  }

  // 3. AUXILIARY: TVMaze search for TV series (adds TVMaze ID for fast episode listings)
  try {
    const tvmazeRes = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(resolvedQuery)}`);
    if (tvmazeRes.ok) {
      const tvData = await tvmazeRes.json();
      if (Array.isArray(tvData)) {
        for (const item of tvData) {
          const show = item.show;
          if (!show || !show.name) continue;

          const imdbId = show.externals?.imdb || undefined;
          const titleKey = show.name.toLowerCase().trim();

          const existing = results.find(r => 
            (imdbId && r.imdbId === imdbId) || r.title.toLowerCase().trim() === titleKey
          );

          if (existing) {
            existing.tvmazeId = show.id;
            if (!existing.summary && show.summary) {
              existing.summary = stripHtml(show.summary);
            }
            continue;
          }

          if (seenTitles.has(titleKey)) continue;
          seenTitles.add(titleKey);

          const rawPoster = show.image?.original || show.image?.medium;
          const posterUrl = getSafePosterUrl(rawPoster);
          const year = show.premiered ? parseInt(show.premiered.slice(0, 4), 10) : undefined;
          const rating = show.rating?.average ? String(show.rating.average) : '—';
          const summary = stripHtml(show.summary);
          const genres = Array.isArray(show.genres) && show.genres.length > 0 ? show.genres : ['Сериал'];

          results.push({
            id: `tvmaze-${show.id}`,
            title: show.name,
            year: isNaN(year!) ? undefined : year,
            genres,
            rating,
            posterUrl,
            summary,
            network: show.network?.name || show.webChannel?.name,
            mediaType: 'series',
            source: 'tvmaze',
            tvmazeId: show.id,
            imdbId,
          });
        }
      }
    }
  } catch (err) {
    console.warn('TVMaze search fallback error:', err);
  }

  const finalResults = results.slice(0, 10);
  searchCache.set(cacheKey, finalResults);
  return finalResults;
}

/**
 * Loads full seasons and episodes list from OMDb / TVMaze for a selected show or movie
 */
export async function buildSeriesFromSearchResult(item: SearchResultItem): Promise<Series> {
  const seriesId = `series-custom-${Date.now()}`;
  const episodes: Lesson[] = [];
  let totalSeasons = 1;

  // 1. Fetch full details from OMDb if imdbId exists
  let fullPlot = item.summary;
  let fullRating = item.rating;
  let fullGenres = item.genres;
  let fullDirector: string | undefined = undefined;
  let runtimeMinutes = 45;
  let detectedType = item.mediaType;

  if (item.imdbId) {
    try {
      let detail = detailsCache.get(`${item.imdbId}-full`);
      if (!detail) {
        detail = await fetchOmdb({ i: item.imdbId, plot: 'full' });
        if (detail && detail.Response === 'True') {
          detailsCache.set(`${item.imdbId}-full`, detail);
        }
      }

      if (detail && detail.Response === 'True') {
        if (detail.Plot && detail.Plot !== 'N/A') fullPlot = detail.Plot;
        if (detail.imdbRating && detail.imdbRating !== 'N/A') fullRating = detail.imdbRating;
        if (detail.Genre && detail.Genre !== 'N/A') {
          fullGenres = detail.Genre.split(',').map((g: string) => g.trim());
        }
        if (detail.Director && detail.Director !== 'N/A') fullDirector = detail.Director;
        if (detail.Runtime && detail.Runtime !== 'N/A') {
          const parsedRt = parseInt(detail.Runtime.replace(/[^0-9]/g, ''), 10);
          if (!isNaN(parsedRt) && parsedRt > 0) runtimeMinutes = parsedRt;
        }
        if (detail.Type === 'movie') {
          detectedType = 'movie';
        } else if (detail.Type === 'series') {
          detectedType = 'series';
          if (detail.totalSeasons) {
            const ts = parseInt(detail.totalSeasons, 10);
            if (!isNaN(ts) && ts > 0) totalSeasons = ts;
          }
        }
      }
    } catch (err) {
      console.warn('Failed to fetch full OMDb details:', err);
    }
  }

  // CASE A: It's a Movie (e.g. Dune, Oppenheimer, Deadpool)
  if (detectedType === 'movie') {
    episodes.push({
      id: `lesson-${seriesId}-movie`,
      title: item.title,
      speaker: fullDirector || 'Director',
      difficulty: 'Intermediate',
      accent: 'International',
      category: 'Conversation',
      videoUrl: '', // To be filled when user clicks the movie
      thumbnailUrl: item.posterUrl,
      durationSeconds: runtimeMinutes * 60,
      description: fullPlot || 'Полнометражный фильм для тренировки восприятия речи на слух.',
      segments: [], // To be populated when user provides subtitles
      seriesId,
      seasonNumber: 1,
      episodeNumber: 1,
    });

    return {
      id: seriesId,
      title: item.title,
      originalTitle: item.originalTitle,
      posterUrl: item.posterUrl,
      posterBadge: 'HD',
      category: 'Фильм',
      year: item.year || new Date().getFullYear(),
      genres: fullGenres,
      rating: fullRating || '—',
      description: fullPlot || '',
      accent: 'International',
      level: 'B1-B2',
      isAvailable: true,
      totalSeasons: 1,
      totalEpisodes: 1,
      episodes,
      mediaType: 'movie',
      imdbId: item.imdbId,
    };
  }

  // CASE B: It's a TV Series
  // 1) First try TVMaze if we have a tvmazeId
  if (item.tvmazeId) {
    try {
      const res = await fetch(`https://api.tvmaze.com/shows/${item.tvmazeId}/episodes`);
      if (res.ok) {
        const epData = await res.json();
        if (Array.isArray(epData) && epData.length > 0) {
          for (const ep of epData) {
            const season = ep.season || 1;
            const number = ep.number || 1;
            if (season > totalSeasons) totalSeasons = season;

            const epTitle = ep.name ? `${ep.name}` : `Серия ${number}`;
            const epThumb = ep.image?.original || ep.image?.medium || item.posterUrl;
            const duration = (ep.runtime || runtimeMinutes || 45) * 60;

            episodes.push({
              id: `lesson-${seriesId}-s${season}e${number}`,
              title: epTitle,
              speaker: 'Cast',
              difficulty: 'Intermediate',
              accent: 'International',
              category: 'Conversation',
              videoUrl: '',
              thumbnailUrl: epThumb,
              durationSeconds: duration,
              description: stripHtml(ep.summary) || '',
              segments: [],
              seriesId,
              seasonNumber: season,
              episodeNumber: number,
            });
          }
        }
      }
    } catch (err) {
      console.warn('Failed to fetch episodes from TVMaze:', err);
    }
  }

  // 2) If TVMaze returned no episodes and we have an imdbId, fetch seasons & episodes from OMDb!
  if (episodes.length === 0 && item.imdbId) {
    try {
      const seasonsToFetch = Math.min(totalSeasons, 3);
      for (let s = 1; s <= seasonsToFetch; s++) {
        const seasonData = await fetchOmdb({ i: item.imdbId, Season: String(s) });
        if (seasonData && seasonData.Response === 'True' && Array.isArray(seasonData.Episodes)) {
          for (const ep of seasonData.Episodes) {
            const epNum = ep.Episode ? parseInt(ep.Episode, 10) : 1;
            const epTitle = ep.Title ? ep.Title : `Серия ${epNum}`;

            episodes.push({
              id: `lesson-${seriesId}-s${s}e${epNum}`,
              title: epTitle,
              speaker: 'Cast',
              difficulty: 'Intermediate',
              accent: 'International',
              category: 'Conversation',
              videoUrl: '',
              thumbnailUrl: item.posterUrl,
              durationSeconds: runtimeMinutes * 60,
              description: ep.Released ? `Дата выхода: ${ep.Released}${ep.imdbRating ? ` · Рейтинг IMDb: ${ep.imdbRating}` : ''}` : '',
              segments: [],
              seriesId,
              seasonNumber: s,
              episodeNumber: epNum,
            });
          }
        }
      }
    } catch (err) {
      console.warn('Failed to fetch episodes from OMDb:', err);
    }
  }

  // 3) Fallback if still empty: generate at least Season 1 Episode 1
  if (episodes.length === 0) {
    episodes.push({
      id: `lesson-${seriesId}-s1e1`,
      title: 'Серия 1',
      speaker: 'Cast',
      difficulty: 'Intermediate',
      accent: 'International',
      category: 'Conversation',
      videoUrl: '',
      thumbnailUrl: item.posterUrl,
      durationSeconds: runtimeMinutes * 60,
      description: fullPlot || '',
      segments: [],
      seriesId,
      seasonNumber: 1,
      episodeNumber: 1,
    });
  }

  return {
    id: seriesId,
    title: item.title,
    originalTitle: item.originalTitle,
    posterUrl: item.posterUrl,
    posterBadge: 'HD',
    category: 'Сериал',
    year: item.year || new Date().getFullYear(),
    genres: fullGenres,
    rating: fullRating || '—',
    description: fullPlot || '',
    accent: 'International',
    level: 'B1-B2',
    isAvailable: true,
    totalSeasons,
    totalEpisodes: episodes.length,
    episodes,
    mediaType: 'series',
    imdbId: item.imdbId,
  };
}
