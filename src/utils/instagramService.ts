/**
 * Instagram Service
 * Utilities for extracting Instagram Reel / Post / TV IDs, thumbnails, and metadata.
 */

export interface InstagramMeta {
  title: string;
  author?: string;
  thumbnail?: string;
  videoUrl?: string;
  shortcode: string;
}

/**
 * Extracts 11-char (or variable length) shortcode from Instagram URLs.
 * Matches:
 * - https://www.instagram.com/reel/C8P7-R0u491/
 * - https://www.instagram.com/reels/C8P7-R0u491/
 * - https://www.instagram.com/p/C8P7-R0u491/
 * - https://www.instagram.com/tv/C8P7-R0u491/
 * - https://instagr.am/p/C8P7-R0u491/
 */
export function extractInstagramId(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const cleaned = url.trim();

  const match = cleaned.match(/(?:instagram\.com|instagr\.am)\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i) ||
                cleaned.match(/instagram\.com\/share\/reel\/([A-Za-z0-9_-]+)/i);

  return match ? match[1] : null;
}

export function isInstagramUrl(url: string): boolean {
  if (!url) return false;
  return /(?:instagram\.com|instagr\.am)/i.test(url) && Boolean(extractInstagramId(url));
}

export async function fetchInstagramMeta(url: string): Promise<InstagramMeta | null> {
  const shortcode = extractInstagramId(url);
  if (!shortcode) return null;

  try {
    const res = await fetch(`/api/instagram/info?url=${encodeURIComponent(url)}`);
    if (res.ok) {
      const data = await res.json();
      return {
        title: data.title || `Instagram Reel (${shortcode})`,
        author: data.author || 'Instagram Creator',
        thumbnail: data.thumbnail,
        videoUrl: data.videoUrl,
        shortcode,
      };
    }
  } catch (e) {
    console.warn('Instagram meta fetch warning:', e);
  }

  return {
    title: `Instagram Reel (${shortcode})`,
    author: 'Instagram',
    shortcode,
  };
}
