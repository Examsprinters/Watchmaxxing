import express from 'express';
import { YoutubeTranscript } from 'youtube-transcript';

const app = express();
app.use(express.json());

// Helper to extract 11-char YouTube ID from any input string
function parseYouTubeId(input: string): string | null {
  if (!input) return null;
  const cleaned = input.trim();
  const match = cleaned.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || cleaned.match(/[\w-]{11}/);
  return match ? (match[1] || match[0]) : null;
}

// 1. YouTube Audio Stream Endpoint for Vercel Serverless
app.all('/api/youtube/audio', async (req, res) => {
  const rawUrl = (req.body?.url || req.query?.url || '') as string;
  const rawId = (req.body?.videoId || req.body?.id || req.query?.id || req.query?.videoId || '') as string;
  const combined = `${rawUrl} ${rawId}`;

  const videoId = parseYouTubeId(combined);

  if (!videoId) {
    return res.status(400).json({ error: 'Неверный идентификатор или ссылка YouTube видео' });
  }

  const RAPID_KEY = process.env.RAPIDAPI_KEY;
  if (RAPID_KEY) {
    try {
      const RAPID_HOST = 'youtube-mp36.p.rapidapi.com';
      let audioDownloadUrl: string | null = null;

      // Poll RapidAPI up to 20 attempts (~10 seconds)
      for (let attempt = 0; attempt < 20; attempt++) {
        try {
          const rapidRes = await fetch(`https://${RAPID_HOST}/dl?id=${videoId}`, {
            headers: {
              'accept': 'application/json',
              'x-rapidapi-key': RAPID_KEY,
              'x-rapidapi-host': RAPID_HOST,
              'x-rapidapi-ua': 'RapidAPI-Playground',
            },
            signal: AbortSignal.timeout(5000),
          });

          if (rapidRes.ok) {
            const rapidData = (await rapidRes.json()) as any;
            if (rapidData && (rapidData.status === 'ok' || rapidData.link) && rapidData.link) {
              audioDownloadUrl = rapidData.link;
              break;
            }
          }
        } catch {}
        await new Promise(r => setTimeout(r, 500));
      }

      if (audioDownloadUrl) {
        try {
          const audioFetch = await fetch(audioDownloadUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
            signal: AbortSignal.timeout(8000),
          });
          if (audioFetch.ok) {
            const mp3Buffer = Buffer.from(await audioFetch.arrayBuffer());
            if (mp3Buffer.length > 1000) {
              res.setHeader('Content-Type', 'audio/mpeg');
              return res.send(mp3Buffer);
            }
          }
        } catch {}

        // Fallback: Redirect browser directly to audio download link
        return res.redirect(302, audioDownloadUrl);
      }
    } catch (rapidErr: any) {
      console.warn('Vercel RapidAPI audio error:', rapidErr?.message);
    }
  }

  // Fallback 1: Piped API audio extraction (Direct YouTube CDN audio streams)
  try {
    const pipedInstances = [
      'https://pipedapi.kavin.rocks',
      'https://api.piped.privacydev.net',
      'https://pipedapi.colossal.ro',
      'https://pipedapi.adminforge.de',
    ];

    for (const instance of pipedInstances) {
      try {
        const pipedRes = await fetch(`${instance}/streams/${videoId}`, { signal: AbortSignal.timeout(5000) });
        if (pipedRes.ok) {
          const pipedData = (await pipedRes.json()) as any;
          if (pipedData && Array.isArray(pipedData.audioStreams) && pipedData.audioStreams.length > 0) {
            const audioStream = pipedData.audioStreams[0];
            if (audioStream?.url) {
              try {
                const audioFetch = await fetch(audioStream.url, { signal: AbortSignal.timeout(8000) });
                if (audioFetch.ok) {
                  const audioBuffer = Buffer.from(await audioFetch.arrayBuffer());
                  if (audioBuffer.length > 1000) {
                    res.setHeader('Content-Type', audioStream.mimeType || 'audio/webm');
                    return res.send(audioBuffer);
                  }
                }
              } catch {}
              return res.redirect(302, audioStream.url);
            }
          }
        }
      } catch {}
    }
  } catch (pipedErr: any) {
    console.warn('Piped API audio pipeline warning:', pipedErr?.message);
  }

  // Fallback 2: Invidious API adaptive audio streams
  try {
    const invidiousInstances = [
      'https://inv.tux.pizza',
      'https://invidious.nerdvpn.de',
      'https://invidious.drgdm.in',
    ];

    for (const inv of invidiousInstances) {
      try {
        const invRes = await fetch(`${inv}/api/v1/videos/${videoId}`, { signal: AbortSignal.timeout(5000) });
        if (invRes.ok) {
          const invData = (await invRes.json()) as any;
          if (invData && Array.isArray(invData.adaptiveFormats)) {
            const audioFormat = invData.adaptiveFormats.find((f: any) => f.type && f.type.includes('audio/'));
            if (audioFormat?.url) {
              return res.redirect(302, audioFormat.url);
            }
          }
        }
      } catch {}
    }
  } catch {}

  // Fallback 2: Cobalt API
  try {
    const cobaltInstances = ['https://cobalt-api.kwi.li', 'https://api.cobalt.tools', 'https://co.wuk.sh'];
    for (const instance of cobaltInstances) {
      try {
        const cobRes = await fetch(`${instance}/`, {
          method: 'POST',
          headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: `https://www.youtube.com/watch?v=${videoId}`,
            downloadMode: 'audio',
            audioFormat: 'mp3',
          }),
          signal: AbortSignal.timeout(6000),
        });

        if (cobRes.ok) {
          const cobData = (await cobRes.json()) as any;
          const link = cobData.url || cobData.link;
          if (link) {
            const audioFetch = await fetch(link);
            if (audioFetch.ok) {
              const mp3Buffer = Buffer.from(await audioFetch.arrayBuffer());
              res.setHeader('Content-Type', 'audio/mpeg');
              return res.send(mp3Buffer);
            }
          }
        }
      } catch {}
    }
  } catch {}

  return res.status(400).json({
    error: 'Не удалось извлечь аудио через API. Проверьте переменную RAPIDAPI_KEY на Vercel или добавьте субтитры.'
  });
});

// 2. YouTube Metadata Endpoint
app.all('/api/youtube/meta', async (req, res) => {
  const rawUrl = (req.body?.url || req.query?.url || '') as string;
  const rawId = (req.body?.videoId || req.body?.id || req.query?.id || req.query?.videoId || '') as string;

  const match = rawUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || rawId.match(/^[\w-]{11}$/);
  const videoId = match ? (match[1] || match[0]) : null;

  if (!videoId) {
    return res.status(400).json({ error: 'Неверный идентификатор видео' });
  }

  const apiKey = process.env.YOUTUBE_API_KEY || process.env.VITE_YOUTUBE_API_KEY;
  if (apiKey) {
    try {
      const apiRes = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}&key=${apiKey}`);
      if (apiRes.ok) {
        const data = (await apiRes.json()) as any;
        if (data.items && data.items.length > 0) {
          const snippet = data.items[0].snippet;
          return res.json({
            videoId,
            title: snippet.title || `YouTube Video (${videoId})`,
            author: snippet.channelTitle || 'YouTube',
            thumbnail: snippet.thumbnails?.maxres?.url || snippet.thumbnails?.high?.url || snippet.thumbnails?.medium?.url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
          });
        }
      }
    } catch {}
  }

  // Fallback: oEmbed
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
    const oembedRes = await fetch(oembedUrl);
    if (oembedRes.ok) {
      const data = (await oembedRes.json()) as any;
      return res.json({
        videoId,
        title: data.title || `YouTube Video (${videoId})`,
        author: data.author_name || 'YouTube',
        thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      });
    }
  } catch {}

  return res.json({
    videoId,
    title: `YouTube Video (${videoId})`,
    author: 'YouTube',
    thumbnail: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
  });
});

// 3. YouTube Subtitles Endpoint
app.all(['/api/youtube/transcribe', '/api/youtube/transcript'], async (req, res) => {
  const rawUrl = (req.body?.url || req.query?.url || '') as string;
  const rawId = (req.body?.videoId || req.query?.id || req.query?.videoId || '') as string;

  const match = rawUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || rawId.match(/^[\w-]{11}$/);
  const videoId = match ? (match[1] || match[0]) : null;

  if (!videoId) {
    return res.status(400).json({ error: 'Неверная ссылка на YouTube видео' });
  }

  try {
    const items = await YoutubeTranscript.fetchTranscript(videoId);
    if (Array.isArray(items) && items.length > 0) {
      const segments: Array<{ id: string; start: number; end: number; text: string }> = [];

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const rawText = item.text || '';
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

        if (!cleaned) continue;

        const isMs = item.offset > 500 || item.duration > 100;
        const rawStart = isMs ? item.offset / 1000 : item.offset;
        const rawDur = isMs ? item.duration / 1000 : item.duration;

        const start = Math.round(rawStart * 100) / 100;
        const end = Math.round((rawStart + Math.max(0.6, rawDur)) * 100) / 100;

        segments.push({
          id: `seg-${segments.length + 1}`,
          start,
          end: Math.max(end, start + 0.8),
          text: cleaned,
        });
      }

      if (segments.length > 0) {
        return res.json({
          success: true,
          videoId,
          source: 'youtube-transcript',
          count: segments.length,
          segments,
        });
      }
    }
  } catch {}

  // Fallback: Piped API Subtitles (.vtt parser)
  try {
    const pipedInstances = [
      'https://pipedapi.kavin.rocks',
      'https://api.piped.privacydev.net',
      'https://pipedapi.colossal.ro',
      'https://pipedapi.adminforge.de',
    ];

    for (const instance of pipedInstances) {
      try {
        const pipedRes = await fetch(`${instance}/streams/${videoId}`, { signal: AbortSignal.timeout(5000) });
        if (pipedRes.ok) {
          const pipedData = (await pipedRes.json()) as any;
          if (pipedData && Array.isArray(pipedData.subtitles) && pipedData.subtitles.length > 0) {
            const subTrack = pipedData.subtitles.find((s: any) => s.code === 'en' || s.code?.includes('en')) || pipedData.subtitles[0];
            if (subTrack?.url) {
              const vttRes = await fetch(subTrack.url, { signal: AbortSignal.timeout(5000) });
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
                  return res.json({
                    success: true,
                    videoId,
                    source: 'piped-subtitles',
                    count: segments.length,
                    segments,
                  });
                }
              }
            }
          }
        }
      } catch {}
    }
  } catch {}

  return res.status(404).json({
    success: false,
    error: 'У этого YouTube видео не найдены субтитры.',
  });
});

export default app;
