/**
 * YouTube Utility Service for video ID extraction, metadata fetching,
 * thumbnails, and IFrame API loading.
 */

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/**
 * Extracts YouTube video ID from various URL formats or returns the 11-char ID.
 */
export function extractYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();

  // If already an 11-char YouTube ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // Common YouTube URL regex patterns
  const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/;
  const match = trimmed.match(regExp);
  if (match && match[1]) {
    return match[1];
  }

  return null;
}

/**
 * Checks whether a given string is a valid YouTube URL or ID.
 */
export function isYouTubeUrl(url: string | null | undefined): boolean {
  return Boolean(extractYouTubeId(url));
}

/**
 * Returns a high quality thumbnail URL for a YouTube video.
 */
export function getYouTubeThumbnail(videoIdOrUrl: string, quality: 'default' | 'hq' | 'maxres' = 'hq'): string {
  const id = extractYouTubeId(videoIdOrUrl) || videoIdOrUrl;
  if (!id) return '';
  if (quality === 'maxres') {
    return `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  }
  if (quality === 'default') {
    return `https://img.youtube.com/vi/${id}/default.jpg`;
  }
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

/**
 * Fetches YouTube video title, channel, and thumbnail using YouTube Data API v3, official oEmbed, or noembed fallback.
 */
export async function fetchYouTubeMeta(url: string): Promise<{ title: string; author?: string; thumbnail?: string; videoId: string } | null> {
  const videoId = extractYouTubeId(url);
  if (!videoId) return null;

  const defaultThumbnail = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  const targetUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // 1. Check YouTube Data API v3 key (if provided via VITE_YOUTUBE_API_KEY)
  const apiKey = (import.meta as any)?.env?.VITE_YOUTUBE_API_KEY;
  if (apiKey) {
    try {
      const apiRes = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}&key=${apiKey}`);
      if (apiRes.ok) {
        const data = await apiRes.json();
        if (data.items && data.items.length > 0) {
          const item = data.items[0].snippet;
          return {
            videoId,
            title: item.title || `YouTube Video (${videoId})`,
            author: item.channelTitle || 'YouTube',
            thumbnail: item.thumbnails?.maxres?.url || item.thumbnails?.high?.url || item.thumbnails?.medium?.url || defaultThumbnail,
          };
        }
      }
    } catch (err) {
      console.warn('YouTube Data API v3 request failed:', err);
    }
  }

  // 2. Try backend YouTube meta endpoint (/api/youtube/meta)
  try {
    const backendRes = await fetch(`/api/youtube/meta?id=${videoId}`);
    if (backendRes.ok) {
      const data = await backendRes.json();
      if (data && data.title) {
        return {
          videoId,
          title: data.title,
          author: data.author || 'YouTube',
          thumbnail: data.thumbnail || defaultThumbnail,
        };
      }
    }
  } catch {}

  // 3. Try official YouTube oEmbed API
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`;
    const response = await fetch(oembedUrl, { signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      const data = await response.json();
      return {
        videoId,
        title: data.title || `YouTube Video (${videoId})`,
        author: data.author_name || 'YouTube',
        thumbnail: data.thumbnail_url || defaultThumbnail,
      };
    }
  } catch (err) {
    // Fall through
  }

  // 4. Try noembed fallback
  try {
    const targetNoembed = `https://noembed.com/embed?url=${encodeURIComponent(targetUrl)}`;
    const response = await fetch(targetNoembed, { signal: AbortSignal.timeout(5000) });
    if (response.ok) {
      const data = await response.json();
      return {
        videoId,
        title: data.title || `YouTube Video (${videoId})`,
        author: data.author_name || 'YouTube',
        thumbnail: data.thumbnail_url || defaultThumbnail,
      };
    }
  } catch (err) {
    console.warn('Could not fetch YouTube oEmbed meta:', err);
  }

  return {
    videoId,
    title: `YouTube Video (${videoId})`,
    author: 'YouTube',
    thumbnail: defaultThumbnail,
  };
}

/**
 * Loads the YouTube IFrame API script tag once and resolves when ready.
 */
let ytApiPromise: Promise<any> | null = null;

export function loadYouTubeIFrameAPI(): Promise<any> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Window not available'));
  }

  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }

  if (ytApiPromise) {
    return ytApiPromise;
  }

  ytApiPromise = new Promise((resolve, reject) => {
    // Check if script element is already present
    const existingScript = document.getElementById('youtube-iframe-api-script');
    if (!existingScript) {
      const tag = document.createElement('script');
      tag.id = 'youtube-iframe-api-script';
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.onerror = () => reject(new Error('Failed to load YouTube IFrame API'));
      document.head.appendChild(tag);
    }

    // Hook existing or new callback
    const prevReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prevReady) prevReady();
      resolve(window.YT);
    };

    // Polling backup in case the callback already fired
    const interval = setInterval(() => {
      if (window.YT && window.YT.Player) {
        clearInterval(interval);
        resolve(window.YT);
      }
    }, 100);

    // Timeout after 15 seconds
    setTimeout(() => {
      clearInterval(interval);
      if (window.YT && window.YT.Player) {
        resolve(window.YT);
      } else {
        reject(new Error('YouTube IFrame API load timeout'));
      }
    }, 15000);
  });

  return ytApiPromise;
}
