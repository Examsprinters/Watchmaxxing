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

  // 1. Try secure backend YouTube meta endpoint (/api/youtube/meta)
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
 * Parses YouTube timedtext XML string into segments
 */
export function parseYouTubeTimedTextXml(xmlStr: string): Array<{ id: string; start: number; end: number; text: string }> {
  if (!xmlStr || typeof window === 'undefined') return [];
  try {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlStr, 'text/xml');
    const textNodes = Array.from(xmlDoc.getElementsByTagName('text'));
    const segments: Array<{ id: string; start: number; end: number; text: string }> = [];

    for (let i = 0; i < textNodes.length; i++) {
      const node = textNodes[i];
      const rawStart = parseFloat(node.getAttribute('start') || '0');
      const rawDur = parseFloat(node.getAttribute('dur') || '2.0');
      let text = (node.textContent || '').trim();

      text = text
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!text) continue;

      const start = Math.round(rawStart * 100) / 100;
      const end = Math.round((rawStart + Math.max(0.8, rawDur)) * 100) / 100;

      const prev = segments[segments.length - 1];
      if (prev && prev.text.toLowerCase() === text.toLowerCase()) {
        prev.end = Math.max(prev.end, end);
      } else if (prev && text.startsWith(prev.text)) {
        prev.text = text;
        prev.end = Math.max(prev.end, end);
      } else {
        segments.push({
          id: `seg-${segments.length + 1}`,
          start,
          end,
          text,
        });
      }
    }
    return segments;
  } catch (e) {
    console.warn('TimedText XML parse error:', e);
    return [];
  }
}

/**
 * Fetches YouTube official or auto-generated subtitles directly in the browser
 * using YouTube timedtext XML API, Piped API, and public CORS proxies.
 * Works 100% on Vercel and all deployments without needing server binaries or yt-dlp.
 */
export async function fetchYouTubeSubtitlesClientSide(videoId: string): Promise<Array<{ id: string; start: number; end: number; text: string }> | null> {
  const cleanId = extractYouTubeId(videoId) || videoId;
  if (!cleanId) return null;

  // 1. Direct YouTube TimedText API endpoints via CORS proxies
  const directTimedTextUrls = [
    `https://www.youtube.com/api/timedtext?v=${cleanId}&lang=en`,
    `https://www.youtube.com/api/timedtext?v=${cleanId}&lang=en&kind=asr`,
    `https://www.youtube.com/api/timedtext?v=${cleanId}&lang=ru`,
    `https://www.youtube.com/api/timedtext?v=${cleanId}&lang=ru&kind=asr`,
  ];

  const corsProxies = [
    (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
  ];

  for (const timedUrl of directTimedTextUrls) {
    for (const proxyFn of corsProxies) {
      try {
        const res = await fetch(proxyFn(timedUrl), { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const xmlText = await res.text();
          if (xmlText && xmlText.includes('<text')) {
            const parsed = parseYouTubeTimedTextXml(xmlText);
            if (parsed.length > 0) {
              return parsed;
            }
          }
        }
      } catch {}
    }
  }

  // 2. Piped / Invidious API subtitle tracks
  const pipedInstances = [
    'https://pipedapi.kavin.rocks',
    'https://api.piped.privacydev.net',
    'https://pipedapi.colossal.ro',
  ];

  for (const instance of pipedInstances) {
    try {
      const pipedRes = await fetch(`${instance}/streams/${cleanId}`, { signal: AbortSignal.timeout(4000) });
      if (pipedRes.ok) {
        const pipedData = await pipedRes.json();
        if (pipedData && Array.isArray(pipedData.subtitles) && pipedData.subtitles.length > 0) {
          const subTrack = pipedData.subtitles.find((s: any) => s.code === 'en' || s.code?.includes('en')) || pipedData.subtitles[0];
          if (subTrack?.url) {
            const vttRes = await fetch(subTrack.url, { signal: AbortSignal.timeout(4000) });
            if (vttRes.ok) {
              const vttText = await vttRes.text();
              const lines = vttText.split('\n');
              const segments: Array<{ id: string; start: number; end: number; text: string }> = [];

              for (let i = 0; i < lines.length; i++) {
                if (lines[i].includes('-->')) {
                  const match = lines[i].match(/(\d{2}:\d{2}:\d{2}[\.,]\d{3}|\d{2}:\d{2}[\.,]\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}[\.,]\d{3}|\d{2}:\d{2}[\.,]\d{3})/);
                  if (match) {
                    const parseSec = (t: string) => {
                      const parts = t.replace(',', '.').split(':');
                      if (parts.length === 3) return parseFloat(parts[0]) * 3600 + parseFloat(parts[1]) * 60 + parseFloat(parts[2]);
                      return parseFloat(parts[0]) * 60 + parseFloat(parts[1]);
                    };
                    const start = parseSec(match[1]);
                    const end = parseSec(match[2]);
                    const text = (lines[i + 1] || '').replace(/<[^>]+>/g, '').trim();
                    if (text && end > start) {
                      segments.push({
                        id: `seg-${segments.length + 1}`,
                        start: Math.round(start * 100) / 100,
                        end: Math.round(end * 100) / 100,
                        text,
                      });
                    }
                  }
                }
              }

              if (segments.length > 0) {
                return segments;
              }
            }
          }
        }
      }
    } catch {}
  }

  // 3. Fallback: Parse captionTracks in ytInitialPlayerResponse HTML
  const targetWatchUrl = `https://www.youtube.com/watch?v=${cleanId}`;
  for (const proxyFn of corsProxies) {
    try {
      const response = await fetch(proxyFn(targetWatchUrl), { signal: AbortSignal.timeout(5000) });
      if (!response.ok) continue;
      const htmlText = await response.text();

      const match = htmlText.match(/"captionTracks":\s*(\[[^\]]+\])/);
      if (!match || !match[1]) continue;

      let tracks: any[] = [];
      try { tracks = JSON.parse(match[1]); } catch { continue; }
      if (!Array.isArray(tracks) || tracks.length === 0) continue;

      const targetTrack = tracks.find(t => t.languageCode === 'en' || t.vssId?.includes('.en') || t.vssId?.includes('a.en')) || tracks[0];
      if (!targetTrack?.baseUrl) continue;

      const trackRes = await fetch(proxyFn(targetTrack.baseUrl + '&fmt=json3'), { signal: AbortSignal.timeout(5000) });
      if (!trackRes.ok) continue;

      const json3 = await trackRes.json();
      if (json3 && Array.isArray(json3.events) && json3.events.length > 0) {
        const segments: Array<{ id: string; start: number; end: number; text: string }> = [];

        for (const ev of json3.events) {
          if (!ev.segs || !Array.isArray(ev.segs)) continue;
          const rawText = ev.segs.map((s: any) => s.utf8 || '').join('').trim();
          const cleaned = rawText
            .replace(/<[^>]+>/g, '')
            .replace(/[♪♫#]/g, '')
            .replace(/\[[^\]]*\]/g, '')
            .replace(/\([^)]*\)/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/\s+/g, ' ')
            .trim();

          if (!cleaned || cleaned === '\n') continue;

          const start = Math.round(((ev.tStartMs || 0) / 1000) * 100) / 100;
          const duration = Math.round(((ev.dDurationMs || 2200) / 1000) * 100) / 100;
          const end = Math.round((start + Math.max(0.8, duration)) * 100) / 100;

          const prev = segments[segments.length - 1];
          if (prev && prev.text.toLowerCase() === cleaned.toLowerCase()) {
            prev.end = Math.max(prev.end, end);
          } else if (prev && cleaned.startsWith(prev.text)) {
            prev.text = cleaned;
            prev.end = Math.max(prev.end, end);
          } else {
            segments.push({
              id: `seg-${segments.length + 1}`,
              start,
              end,
              text: cleaned,
            });
          }
        }

        if (segments.length > 0) {
          return segments;
        }
      }
    } catch {}
  }

  return null;
}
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
