import express from 'express';
import dotenv from 'dotenv';
import { Readable } from 'stream';
import { YoutubeTranscript } from 'youtube-transcript';

dotenv.config();

const app = express();

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  next();
});

app.use('/api/deepgram/transcribe', express.raw({ type: '*/*', limit: '100mb' }));
app.use(express.json({ limit: '10mb' }));

interface WordTimingData {
  word: string;
  punctuatedWord?: string;
  start: number;
  end: number;
  confidence?: number;
  speaker?: number;
}

interface DeepgramSegmentData {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
  cleanText: string;
  words: string[];
  wordTimings?: WordTimingData[];
  speaker?: number;
}

// Cut long sentence in half near the center, respecting natural clause punctuation, never leaving orphans
function splitSentenceInHalf(words: any[], maxWords = 10, maxDuration = 4.8): any[][] {
  if (!words || words.length === 0) return [];
  const duration = words[words.length - 1].end - words[0].start;
  if (words.length <= maxWords && duration <= maxDuration) {
    return [words];
  }

  // Cut roughly in half (between 35% and 65% of words)
  const mid = Math.floor(words.length / 2);
  const minSplit = Math.max(2, Math.floor(words.length * 0.35));
  const maxSplit = Math.min(words.length - 2, Math.ceil(words.length * 0.65));

  let bestSplit = mid;
  let bestScore = -Infinity;

  for (let k = minSplit; k <= maxSplit; k++) {
    const prevW = words[k - 1];
    const currW = words[k];
    const prevPunct = prevW.punctuated_word || prevW.word || '';
    const currWord = (currW.word || '').toLowerCase();
    const pause = Math.max(0, currW.start - prevW.end);

    let score = 0;
    // Comma, colon, semicolon, dash
    if (/[,;—:]$/.test(prevPunct)) score += 50;
    // Conjunctions at start of next half
    if (['and', 'but', 'because', 'so', 'that', 'which', 'when', 'if', 'or', 'while', 'though', 'even', 'to', 'then'].includes(currWord)) score += 30;
    // Natural speech pause
    if (pause > 0.15) score += Math.min(30, pause * 60);

    // Distance from exact center (penalty for lopsided split)
    const distFromCenter = Math.abs(k - mid);
    score -= distFromCenter * 5;

    if (score > bestScore) {
      bestScore = score;
      bestSplit = k;
    }
  }

  const left = words.slice(0, bestSplit);
  const right = words.slice(bestSplit);

  return [...splitSentenceInHalf(left, maxWords, maxDuration), ...splitSentenceInHalf(right, maxWords, maxDuration)];
}

// Convert Deepgram output into precision segments:
// 1. Group words by grammatical boundaries, speaker changes, and acoustic silence gaps.
// 2. Strict protection against merging across pauses > 0.45s or across different speakers.
// 3. Acoustic lead-in padding (0.08s) and lead-out padding (0.15s) so spoken words are never truncated.
function formatDeepgramToSegments(data: any): DeepgramSegmentData[] {
  const alt = data?.results?.channels?.[0]?.alternatives?.[0];
  let allWords: any[] = Array.isArray(alt?.words) ? alt.words : [];

  // Fallback: extract words from utterances if alt.words is empty
  if (allWords.length === 0 && Array.isArray(data?.results?.utterances)) {
    for (const u of data.results.utterances) {
      if (Array.isArray(u.words)) allWords.push(...u.words);
    }
  }

  if (allWords.length === 0) {
    const rawUtterances = data?.results?.utterances;
    if (Array.isArray(rawUtterances) && rawUtterances.length > 0) {
      return rawUtterances.map((u: any, idx: number) => {
        const text = (u.transcript || '').trim();
        const start = Math.max(0, Math.round(((u.start || 0) - 0.08) * 100) / 100);
        const end = Math.round((Math.max(u.end || 0, start + 0.6) + 0.15) * 100) / 100;
        return {
          id: `seg-${idx + 1}`,
          index: idx,
          startTime: start,
          endTime: end,
          text,
          cleanText: text.replace(/[^\w\s']/gi, '').toLowerCase(),
          words: text.split(/\s+/).filter(Boolean),
          speaker: u.speaker,
        };
      });
    }
    return [];
  }

  // Phase 1: Group words into natural sentence units (split on terminal punctuation, speaker changes, or silence > 0.7s)
  const rawSentences: any[][] = [];
  let currSent: any[] = [];

  for (let i = 0; i < allWords.length; i++) {
    const w = allWords[i];
    currSent.push(w);

    const pw = w.punctuated_word || w.word || '';
    const isTerminal = /[.?!]$/.test(pw);
    const nextW = allWords[i + 1];
    const pauseToNext = nextW ? Math.max(0, nextW.start - w.end) : 0;
    const speakerChanged = nextW && w.speaker !== undefined && nextW.speaker !== undefined && w.speaker !== nextW.speaker;

    if (isTerminal || pauseToNext >= 0.7 || (speakerChanged && pauseToNext >= 0.35)) {
      rawSentences.push(currSent);
      currSent = [];
    }
  }
  if (currSent.length > 0) {
    rawSentences.push(currSent);
  }

  // Phase 2: Merge short consecutive sentences ONLY if same speaker and negligible silence (< 0.45s)
  const mergedSentences: any[][] = [];
  let i = 0;
  while (i < rawSentences.length) {
    let s = rawSentences[i];
    while (i + 1 < rawSentences.length) {
      const next = rawSentences[i + 1];
      const pause = Math.max(0, next[0].start - s[s.length - 1].end);
      const sameSpeaker = s[0]?.speaker === undefined || next[0]?.speaker === undefined || s[0]?.speaker === next[0]?.speaker;
      const combinedLen = s.length + next.length;
      const combinedDuration = next[next.length - 1].end - s[0].start;

      // Only merge if pause is under 0.45s, same speaker, and stays concise (<= 9 words, <= 4.2s)
      if (sameSpeaker && pause < 0.45 && (s.length <= 3 || next.length <= 3) && combinedLen <= 9 && combinedDuration <= 4.2) {
        s = [...s, ...next];
        i++;
      } else {
        break;
      }
    }
    mergedSentences.push(s);
    i++;
  }

  // Phase 3: Split long sentences in half
  const finalCues: any[][] = [];
  for (const s of mergedSentences) {
    const splitCues = splitSentenceInHalf(s, 10, 4.8);
    finalCues.push(...splitCues);
  }

  // Phase 4: Anti-orphan safety net
  const cleanedCues: any[][] = [];
  for (let c = 0; c < finalCues.length; c++) {
    const cue = finalCues[c];
    if (cue.length <= 1 && cleanedCues.length > 0) {
      cleanedCues[cleanedCues.length - 1] = [...cleanedCues[cleanedCues.length - 1], ...cue];
    } else {
      cleanedCues.push(cue);
    }
  }

  // Phase 5: Map into DeepgramSegmentData with lead-in and lead-out acoustic padding
  return cleanedCues.map((cue, idx) => {
    const text = cue.map(w => w.punctuated_word || w.word).join(' ').trim();
    const rawStart = cue[0].start;
    const rawEnd = cue[cue.length - 1].end;

    const start = Math.max(0, Math.round((rawStart - 0.08) * 100) / 100);
    const end = Math.round(Math.max(rawEnd + 0.15, start + 0.5) * 100) / 100;

    return {
      id: `seg-${idx + 1}`,
      index: idx,
      startTime: start,
      endTime: end,
      text,
      cleanText: text.replace(/[^\w\s']/gi, '').toLowerCase(),
      words: text.split(/\s+/).filter(Boolean),
      wordTimings: cue.map((w: any) => ({
        word: (w.word || '').trim(),
        punctuatedWord: (w.punctuated_word || w.word || '').trim(),
        start: Math.round(w.start * 100) / 100,
        end: Math.round(w.end * 100) / 100,
        confidence: typeof w.confidence === 'number' ? Math.round(w.confidence * 100) / 100 : undefined,
        speaker: w.speaker,
      })),
      speaker: cue[0]?.speaker,
    };
  });
}

// Helper to extract 11-char YouTube ID from any input string
function parseYouTubeId(input: string): string | null {
  if (!input) return null;
  const cleaned = input.trim();
  const match = cleaned.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || cleaned.match(/[\w-]{11}/);
  return match ? (match[1] || match[0]) : null;
}

// OMDb Proxy Endpoint for Vercel Serverless (Secure Server-Side with process.env.OMDB_API_KEY)
app.all('/api/omdb', async (req, res) => {
  const apiKey = (process.env.OMDB_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!apiKey) {
    return res.status(500).json({
      Response: 'False',
      Error: 'OMDB_API_KEY is not configured on the server. Please set OMDB_API_KEY in environment variables.',
    });
  }

  try {
    const params = new URLSearchParams();
    const source = { ...req.query, ...req.body };
    for (const [k, v] of Object.entries(source)) {
      if (k.toLowerCase() !== 'apikey' && v !== undefined && v !== null && v !== '') {
        params.set(k, String(v));
      }
    }
    params.set('apikey', apiKey);

    const omdbRes = await fetch(`https://www.omdbapi.com/?${params.toString()}`, {
      headers: {
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });

    if (omdbRes.ok) {
      const data = await omdbRes.json();
      return res.json(data);
    } else {
      return res.status(omdbRes.status).json({
        Response: 'False',
        Error: `OMDb upstream error (${omdbRes.status})`,
      });
    }
  } catch (err: any) {
    console.warn('OMDb server proxy error:', err?.message);
    return res.status(500).json({
      Response: 'False',
      Error: 'Failed to communicate with OMDb API service.',
    });
  }
});

// 1. YouTube Audio Stream Endpoint for Vercel Serverless
app.all('/api/youtube/audio', async (req, res) => {
  const rawUrl = (req.body?.url || req.query?.url || '') as string;
  const rawId = (req.body?.videoId || req.body?.id || req.query?.id || req.query?.videoId || '') as string;
  const combined = `${rawUrl} ${rawId}`;

  const videoId = parseYouTubeId(combined);

  if (!videoId) {
    return res.status(400).json({ error: 'Неверный идентификатор или ссылка YouTube видео' });
  }

  const RAPID_KEY = (process.env.RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');

  if (RAPID_KEY) {
    try {
      let audioDownloadUrl: string | null = null;

      // Method 1: youtube-mp310 API with conservative retry for transient errors & cold conversion
      const targetUrl = `https://www.youtube.com/watch?v=${videoId}`;
      for (let metaAttempt = 1; metaAttempt <= 3; metaAttempt++) {
        const metaStart = Date.now();
        try {
          const rapidRes = await fetch(`https://youtube-mp310.p.rapidapi.com/download/mp3?url=${encodeURIComponent(targetUrl)}`, {
            headers: {
              'x-rapidapi-host': 'youtube-mp310.p.rapidapi.com',
              'x-rapidapi-key': RAPID_KEY,
            },
            signal: AbortSignal.timeout(20000),
          });

          if (rapidRes.ok) {
            const rapidData = (await rapidRes.json().catch(() => null)) as any;
            const extractedLink = rapidData?.downloadUrl || rapidData?.url || rapidData?.link || null;
            if (extractedLink && typeof extractedLink === 'string' && extractedLink.startsWith('http')) {
              audioDownloadUrl = extractedLink;
              break;
            } else {
              console.info(`[YouTube Audio] youtube-mp310 conversion in progress (attempt ${metaAttempt}/3)...`);
            }
          } else {
            const elapsed = Date.now() - metaStart;
            console.warn(`[YouTube Audio] Host: youtube-mp310, Status: ${rapidRes.status}, Attempt: ${metaAttempt}/3, Elapsed: ${elapsed}ms`);
            // Permanent errors (400, 401, 403, 404) -> do not retry
            if ([400, 401, 403, 404].includes(rapidRes.status)) {
              break;
            }
            if (rapidRes.status === 429) {
              const retryAfter = Number(rapidRes.headers.get('retry-after')) || 2;
              await new Promise(r => setTimeout(r, Math.min(Math.max(retryAfter, 1) * 1000, 5000)));
              continue;
            }
          }
        } catch (mp310Err: any) {
          console.warn(`[YouTube Audio] Host: youtube-mp310, Attempt: ${metaAttempt}/3, Error: ${mp310Err?.message}`);
        }
        if (!audioDownloadUrl && metaAttempt < 3) {
          const delay = metaAttempt * 1500;
          await new Promise(r => setTimeout(r, delay));
        }
      }

      // Method 2 (Fallback): Legacy youtube-mp36 (only if youtube-mp310 did not respond and host is subscribed)
      if (!audioDownloadUrl) {
        const RAPID_HOST = 'youtube-mp36.p.rapidapi.com';
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            const rapidRes = await fetch(`https://${RAPID_HOST}/dl?id=${videoId}`, {
              headers: {
                'accept': 'application/json',
                'x-rapidapi-key': RAPID_KEY,
                'x-rapidapi-host': RAPID_HOST,
                'x-rapidapi-ua': 'RapidAPI-Playground',
              },
              signal: AbortSignal.timeout(10000),
            });

            if (rapidRes.status === 401 || rapidRes.status === 403) {
              // Not subscribed or unauthorized -> stop immediately, do not loop
              break;
            }

            if (rapidRes.ok) {
              const rapidData = (await rapidRes.json().catch(() => null)) as any;
              if (rapidData && (rapidData.status === 'ok' || rapidData.link) && rapidData.link) {
                audioDownloadUrl = rapidData.link;
                break;
              }
            }
          } catch {}
          if (!audioDownloadUrl && attempt < 3) {
            await new Promise(r => setTimeout(r, 1200));
          }
        }
      }

      // Fetch and stream audio with automatic retry on cold conversion (502 / 504 / timeout)
      if (audioDownloadUrl) {
        for (let streamAttempt = 1; streamAttempt <= 3; streamAttempt++) {
          const streamStart = Date.now();
          try {
            const audioFetch = await fetch(audioDownloadUrl, {
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': '*/*',
              },
              signal: AbortSignal.timeout(35000),
            });

            if (audioFetch.ok && audioFetch.body) {
              res.setHeader('Content-Type', 'audio/mpeg');
              res.setHeader('Access-Control-Allow-Origin', '*');
              res.setHeader('Cache-Control', 'public, max-age=86400');
              return Readable.fromWeb(audioFetch.body as any).pipe(res);
            } else {
              const elapsed = Date.now() - streamStart;
              console.warn(`[Audio Stream] Provider returned ${audioFetch.status}, Attempt: ${streamAttempt}/3, Elapsed: ${elapsed}ms`);
              if (audioFetch.status === 404) break;
            }
          } catch (streamErr: any) {
            console.warn(`[Audio Stream] Attempt ${streamAttempt}/3 error: ${streamErr?.message}`);
          }

          if (streamAttempt < 3) {
            // Cold conversion is processing in background upstream; wait before retrying
            const delay = streamAttempt * 1500;
            await new Promise(r => setTimeout(r, delay));
          }
        }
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
            title: snippet.title || 'YouTube видео',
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
        title: data.title || 'YouTube видео',
        author: data.author_name || 'YouTube',
        thumbnail: data.thumbnail_url || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
      });
    }
  } catch {}

  return res.json({
    videoId,
    title: 'YouTube видео',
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

// Helper to request a fresh downloadUrl from RapidAPI without downloading the audio
async function fetchRapidApiDownloadUrl(videoId: string, rapidKey: string): Promise<string | null> {
  const targetUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // Method 1: Primary youtube-mp310 API
  for (let metaAttempt = 1; metaAttempt <= 3; metaAttempt++) {
    const metaStart = Date.now();
    try {
      console.info(`[RapidAPI] Request started for videoId: ${videoId} (attempt ${metaAttempt}/3)`);
      const rapidRes = await fetch(`https://youtube-mp310.p.rapidapi.com/download/mp3?url=${encodeURIComponent(targetUrl)}`, {
        headers: {
          'x-rapidapi-host': 'youtube-mp310.p.rapidapi.com',
          'x-rapidapi-key': rapidKey,
        },
        signal: AbortSignal.timeout(20000),
      });

      const elapsed = Date.now() - metaStart;
      if (rapidRes.ok) {
        const rapidData = (await rapidRes.json().catch(() => null)) as any;
        const extractedLink = rapidData?.downloadUrl || rapidData?.url || rapidData?.link || null;
        if (extractedLink && typeof extractedLink === 'string' && extractedLink.startsWith('http')) {
          console.info(`[RapidAPI] Returned downloadUrl for videoId: ${videoId} (duration: ${elapsed}ms)`);
          return extractedLink;
        } else {
          console.info(`[RapidAPI] youtube-mp310 conversion in progress (attempt ${metaAttempt}/3)...`);
        }
      } else {
        console.warn(`[RapidAPI] Host: youtube-mp310, Status: ${rapidRes.status}, Attempt: ${metaAttempt}/3, Elapsed: ${elapsed}ms`);
        if ([400, 401, 403, 404].includes(rapidRes.status)) {
          break;
        }
        if (rapidRes.status === 429) {
          const retryAfter = Number(rapidRes.headers.get('retry-after')) || 2;
          await new Promise(r => setTimeout(r, Math.min(Math.max(retryAfter, 1) * 1000, 5000)));
          continue;
        }
      }
    } catch (mp310Err: any) {
      console.warn(`[RapidAPI] youtube-mp310 attempt ${metaAttempt}/3 error:`, mp310Err?.message);
    }
    if (metaAttempt < 3) {
      await new Promise(r => setTimeout(r, metaAttempt * 1500));
    }
  }

  // Method 2 (Fallback): Legacy youtube-mp36
  const RAPID_HOST = 'youtube-mp36.p.rapidapi.com';
  for (let attempt = 0; attempt < 4; attempt++) {
    const metaStart = Date.now();
    try {
      console.info(`[RapidAPI] Fallback request started for videoId: ${videoId} via ${RAPID_HOST} (attempt ${attempt + 1}/4)`);
      const rapidRes = await fetch(`https://${RAPID_HOST}/dl?id=${videoId}`, {
        headers: {
          'accept': 'application/json',
          'x-rapidapi-key': rapidKey,
          'x-rapidapi-host': RAPID_HOST,
          'x-rapidapi-ua': 'RapidAPI-Playground',
        },
        signal: AbortSignal.timeout(10000),
      });

      const elapsed = Date.now() - metaStart;
      if (rapidRes.status === 401 || rapidRes.status === 403) {
        break;
      }

      if (rapidRes.ok) {
        const rapidData = (await rapidRes.json().catch(() => null)) as any;
        if (rapidData && (rapidData.status === 'ok' || rapidData.link) && rapidData.link) {
          console.info(`[RapidAPI] Fallback returned downloadUrl for videoId: ${videoId} (duration: ${elapsed}ms)`);
          return rapidData.link;
        }
      }
    } catch (e: any) {
      console.warn(`[RapidAPI] Fallback attempt ${attempt + 1} warning:`, e?.message);
    }
    if (attempt < 3) {
      await new Promise(r => setTimeout(r, 1200));
    }
  }

  return null;
}

// Helper to transcribe a remote URL directly with Deepgram without fetching or inspecting the URL on our server
async function transcribeRemoteUrlWithDeepgram(
  audioUrl: string,
  apiKey: string,
  videoId?: string
): Promise<{ ok: boolean; status: number; error: string | null; data: any }> {
  const deepgramUrl = 'https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true&paragraphs=true&utterances=true&diarize=true';
  const startTime = Date.now();
  console.info(`[Deepgram] URL transcription started${videoId ? ` for videoId: ${videoId}` : ''}`);

  try {
    const dgRes = await fetch(deepgramUrl, {
      method: 'POST',
      headers: {
        'Authorization': `Token ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: audioUrl }),
      signal: AbortSignal.timeout(90000),
    });

    const duration = Date.now() - startTime;
    if (!dgRes.ok) {
      const errText = await dgRes.text().catch(() => '');
      console.warn(`[Deepgram] Transcription failed${videoId ? ` for videoId: ${videoId}` : ''} (status: ${dgRes.status}, duration: ${duration}ms, error: ${errText.slice(0, 200)})`);
      return { ok: false, status: dgRes.status, error: errText, data: null };
    }

    const dgData = await dgRes.json();
    console.info(`[Deepgram] Transcription completed${videoId ? ` for videoId: ${videoId}` : ''} (duration: ${duration}ms, status: ${dgRes.status})`);
    return { ok: true, status: dgRes.status, error: null, data: dgData };
  } catch (err: any) {
    const duration = Date.now() - startTime;
    console.warn(`[Deepgram] Transcription network/timeout error${videoId ? ` for videoId: ${videoId}` : ''} (duration: ${duration}ms, error: ${err?.message})`);
    return { ok: false, status: 500, error: err?.message || 'Deepgram request failed', data: null };
  }
}

// 4. Deepgram AI Speech-to-Text Endpoint (Nova-3 model, ultra-fast transcription)
app.post('/api/deepgram/transcribe', async (req, res) => {
  const apiKey = (process.env.DEEPGRAM_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!apiKey) {
    return res.status(500).json({
      error: 'DEEPGRAM_API_KEY не настроен в переменных окружения на Vercel (Project Settings -> Environment Variables).'
    });
  }

  try {
    let audioBuffer: Buffer | null = null;
    let contentType = (req.headers['content-type'] as string) || 'audio/wav';
    let parsedBody: any = null;

    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > 0 && req.body.length < 5000 && req.body[0] === 0x7B /* '{' */) {
        try {
          parsedBody = JSON.parse(req.body.toString('utf-8'));
        } catch {}
      }
      if (!parsedBody && req.body.length > 500) {
        audioBuffer = req.body;
      }
    } else if (req.body && typeof req.body === 'object') {
      parsedBody = req.body;
    }

    const rawId = (req.query?.videoId || req.query?.id || parsedBody?.videoId || parsedBody?.id || '') as string;
    const rawUrl = (req.query?.url || parsedBody?.url || '') as string;

    const match = `${rawUrl} ${rawId}`.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || `${rawUrl} ${rawId}`.match(/[\w-]{11}/);
    const videoId = match ? (match[1] || match[0]) : null;

    // 1. YouTube Audio Pipeline: RapidAPI downloadUrl -> Deepgram direct remote URL transcription
    // Does NOT download MP3 to server, does NOT save to /tmp, does NOT stream through backend, does NOT run FFmpeg.
    if (videoId) {
      const RAPID_KEY = (process.env.RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');
      if (!RAPID_KEY) {
        return res.status(500).json({
          error: 'Переменная RAPIDAPI_KEY не найдена в окружении на Vercel (Project Settings -> Environment Variables).'
        });
      }

      // Step 1: Obtain temporary single-use downloadUrl from RapidAPI
      const downloadUrl = await fetchRapidApiDownloadUrl(videoId, RAPID_KEY);
      if (!downloadUrl) {
        return res.status(400).json({
          error: 'Не удалось извлечь ссылку на аудио из YouTube через RapidAPI. Проверьте доступность ролика.'
        });
      }

      // Step 2: Deepgram directly fetches the temporary downloadUrl (do NOT inspect or test before sending)
      let dgResult = await transcribeRemoteUrlWithDeepgram(downloadUrl, apiKey, videoId);

      // Step 3: If Deepgram failed due to temporary single-use URL expiration or fetch error, regenerate a fresh URL and retry once
      const isUrlIssue = !dgResult.ok && (
        (dgResult.status === 400 && /download|url|fetch|media|audio|unreachable|expired|invalid/i.test(dgResult.error || '')) ||
        [502, 504].includes(dgResult.status)
      );

      if (isUrlIssue) {
        console.info(`[Deepgram Retry] Temporary URL invalid or expired for videoId: ${videoId}. Generating fresh downloadUrl from RapidAPI...`);
        const freshDownloadUrl = await fetchRapidApiDownloadUrl(videoId, RAPID_KEY);
        if (freshDownloadUrl) {
          dgResult = await transcribeRemoteUrlWithDeepgram(freshDownloadUrl, apiKey, videoId);
        }
      }

      if (!dgResult.ok) {
        return res.status(dgResult.status || 500).json({
          error: `Deepgram API error: ${dgResult.error || 'Transcription failed'}`
        });
      }

      const segments = formatDeepgramToSegments(dgResult.data);
      return res.json({
        success: true,
        source: 'deepgram',
        model: 'nova-3',
        count: segments.length,
        segments,
      });
    }

    // 2. Direct audio URL via JSON payload (e.g. non-YouTube remote audio)
    if (parsedBody && parsedBody.audioUrl) {
      const dgResult = await transcribeRemoteUrlWithDeepgram(parsedBody.audioUrl, apiKey);
      if (!dgResult.ok) {
        return res.status(dgResult.status || 500).json({
          error: `Deepgram API error: ${dgResult.error || 'Transcription failed'}`
        });
      }

      const segments = formatDeepgramToSegments(dgResult.data);
      return res.json({
        success: true,
        source: 'deepgram',
        model: 'nova-3',
        count: segments.length,
        segments,
      });
    }

    // 3. Fallback: Direct binary audio buffer (for custom non-YouTube audio uploads)
    if (audioBuffer && audioBuffer.length > 500) {
      const deepgramUrl = 'https://api.deepgram.com/v1/listen?model=nova-3&smart_format=true&punctuate=true&paragraphs=true&utterances=true&diarize=true';
      const dgRes = await fetch(deepgramUrl, {
        method: 'POST',
        headers: {
          'Authorization': `Token ${apiKey}`,
          'Content-Type': contentType.startsWith('audio/') ? contentType : 'audio/wav',
        },
        body: new Uint8Array(audioBuffer),
        signal: AbortSignal.timeout(60000),
      });

      if (!dgRes.ok) {
        const errText = await dgRes.text().catch(() => '');
        return res.status(dgRes.status).json({ error: `Deepgram API error: ${errText}` });
      }

      const dgData = await dgRes.json();
      const segments = formatDeepgramToSegments(dgData);

      return res.json({
        success: true,
        source: 'deepgram',
        model: 'nova-3',
        count: segments.length,
        segments,
      });
    }

    return res.status(400).json({
      error: 'Не указана ссылка на YouTube видео или файл аудио для распознавания.'
    });
  } catch (err: any) {
    console.error('Deepgram transcription error:', err);
    return res.status(500).json({ error: err?.message || 'Ошибка распознавания Deepgram' });
  }
});

export default app;
