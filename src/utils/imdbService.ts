import { stripSubtitleTags } from './srtParser';

export interface ImdbMetadata {
  title: string;
  posterUrl?: string;
  originalPosterUrl?: string;
  year?: number;
  genres: string[];
  rating?: string;
  summary?: string;
  country?: string;
  imdbId?: string;
  creator?: string;
  actors?: string;
  type?: 'series' | 'movie';
}

/**
 * Normalizes an image URL through a reliable CDN proxy to prevent Amazon/IMDb 403 hotlinking blocks
 */
export function getSafePosterUrl(url: string | undefined): string {
  if (!url || url === 'N/A') {
    return 'https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?w=600&auto=format&fit=crop&q=80';
  }
  if (url.startsWith('https://wsrv.nl/') || url.startsWith('data:')) {
    return url;
  }
  // Wrap Amazon / IMDb CDN images so they load reliably in any browser
  if (url.includes('media-amazon.com') || url.includes('imdb.com')) {
    return `https://wsrv.nl/?url=${encodeURIComponent(url)}&w=600&fit=cover`;
  }
  return url;
}

export const DEFAULT_OMDB_KEY = '404781c5';

/**
 * Extracts IMDb ID (e.g. tt10986410, tt0903747, tt3896198) from any IMDb URL, text, or OMDb query
 */
export function extractImdbId(input: string): string | null {
  const match = input.match(/tt\d{6,10}/i);
  return match ? match[0].toLowerCase() : null;
}

/**
 * Helper to query OMDb API with proxy support + direct HTTPS fallback
 */
async function queryOmdb(params: Record<string, string>): Promise<any | null> {
  const query = new URLSearchParams(params).toString();

  // 1. Try local server proxy first (avoids browser adblockers and CORS issues)
  try {
    const res = await fetch(`/api/omdb?${query}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.Response === 'True') {
        return data;
      }
    }
  } catch {
    // try direct
  }

  // 2. Direct HTTPS query fallback
  try {
    const res = await fetch(`https://www.omdbapi.com/?${query}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.Response === 'True') {
        return data;
      }
    }
  } catch {
    // fallback
  }

  return null;
}

/**
 * Fetches show/movie metadata and poster from OMDB API (www.omdbapi.com) with TVMaze fallback
 */
export async function fetchImdbMetadata(input: string, userApiKey?: string): Promise<ImdbMetadata> {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Введите ссылку на IMDb или ID');
  }

  const imdbId = extractImdbId(trimmed);
  const apiKey = (userApiKey || localStorage.getItem('dictalearn_omdb_key') || DEFAULT_OMDB_KEY).trim();

  // 1. PRIMARY: Fetch from OMDb API (www.omdbapi.com) by IMDb ID
  if (imdbId) {
    const data = await queryOmdb({ i: imdbId, plot: 'full', apikey: apiKey });
    if (data && data.Title) {
      const rawYear = data.Year ? parseInt(data.Year.replace(/[^0-9]/g, '').slice(0, 4), 10) : undefined;
      const rawPoster = data.Poster && data.Poster !== 'N/A' ? data.Poster : undefined;
      const genres = data.Genre && data.Genre !== 'N/A' 
        ? data.Genre.split(',').map((g: string) => g.trim()) 
        : ['Сериал'];

      const detectedType = data.Type === 'movie' ? 'movie' : (data.Type === 'series' ? 'series' : undefined);

      return {
        title: data.Title,
        posterUrl: getSafePosterUrl(rawPoster),
        originalPosterUrl: rawPoster,
        year: isNaN(rawYear!) ? undefined : rawYear,
        genres,
        rating: data.imdbRating && data.imdbRating !== 'N/A' ? data.imdbRating : '—',
        summary: data.Plot && data.Plot !== 'N/A' ? data.Plot : undefined,
        country: data.Country && data.Country !== 'N/A' ? data.Country : undefined,
        creator: data.Writer && data.Writer !== 'N/A' ? data.Writer : data.Actors,
        actors: data.Actors && data.Actors !== 'N/A' ? data.Actors : undefined,
        imdbId,
        type: detectedType,
      };
    }
  }

  // 2. FALLBACK A: TVMaze lookup by IMDb ID
  if (imdbId) {
    try {
      const tvRes = await fetch(`https://api.tvmaze.com/lookup/shows?imdb=${imdbId}`);
      if (tvRes.ok) {
        const tvData = await tvRes.json();
        if (tvData && tvData.name) {
          const rawPoster = tvData.image?.original || tvData.image?.medium;
          const yr = tvData.premiered ? parseInt(tvData.premiered.slice(0, 4), 10) : undefined;
          return {
            title: tvData.name,
            posterUrl: getSafePosterUrl(rawPoster),
            originalPosterUrl: rawPoster,
            year: isNaN(yr!) ? undefined : yr,
            genres: Array.isArray(tvData.genres) && tvData.genres.length > 0 ? tvData.genres : ['Сериал'],
            rating: tvData.rating?.average ? String(tvData.rating.average) : '—',
            summary: tvData.summary ? stripSubtitleTags(tvData.summary) : undefined,
            country: tvData.network?.country?.name || tvData.webChannel?.country?.name,
            imdbId,
          };
        }
      }
    } catch {
      // fallback
    }
  }

  // 3. FALLBACK B: Search by title via OMDb
  const titleQuery = (imdbId ? '' : trimmed.replace(/https?:\/\/[^\s]+/g, '').trim()) || trimmed;
  if (titleQuery) {
    const data = await queryOmdb({ t: titleQuery, apikey: apiKey });
    if (data && data.Title) {
      const rawYear = data.Year ? parseInt(data.Year.replace(/[^0-9]/g, '').slice(0, 4), 10) : undefined;
      const rawPoster = data.Poster && data.Poster !== 'N/A' ? data.Poster : undefined;
      return {
        title: data.Title,
        posterUrl: getSafePosterUrl(rawPoster),
        originalPosterUrl: rawPoster,
        year: isNaN(rawYear!) ? undefined : rawYear,
        genres: data.Genre ? data.Genre.split(',').map((g: string) => g.trim()) : ['Сериал'],
        rating: data.imdbRating && data.imdbRating !== 'N/A' ? data.imdbRating : '—',
        summary: data.Plot && data.Plot !== 'N/A' ? data.Plot : undefined,
        imdbId: data.imdbID,
      };
    }
  }

  throw new Error('Не удалось найти данные по этой ссылке IMDb. Проверьте правильность ссылки.');
}
