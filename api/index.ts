import express from 'express';
import dotenv from 'dotenv';
import { Readable } from 'stream';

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

function parseSrtToCleanSegments(rawSrt: string) {
  const blocks = rawSrt.trim().replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n\n+/);
  const rawFragments: Array<{ start: number; end: number; text: string }> = [];

  const timeRegex = /(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})\s*-->\s*(?:(\d+):)?(\d{2}):(\d{2})[.,](\d{3})/;

  function toSec(h?: string, m?: string, s?: string, ms?: string) {
    return (parseInt(h || '0', 10) * 3600) + (parseInt(m || '0', 10) * 60) + parseInt(s || '0', 10) + (parseInt(ms || '0', 10) / 1000);
  }

  for (const block of blocks) {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length < 2) continue;

    let timeLineIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (timeRegex.test(lines[i])) {
        timeLineIdx = i;
        break;
      }
    }
    if (timeLineIdx === -1) continue;

    const match = lines[timeLineIdx].match(timeRegex);
    if (!match) continue;

    const start = toSec(match[1], match[2], match[3], match[4]);
    const end = toSec(match[5], match[6], match[7], match[8]);
    const textLines = lines.slice(timeLineIdx + 1);

    const rawText = textLines.join(' ');
    const cleaned = rawText
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#x27;/g, "'")
      .replace(/&apos;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\([^)]*\)/g, '')
      .replace(/\{[^}]*\}/g, '')
      .replace(/[♪♫#*\\]/g, '')
      .replace(/^[\s\-–—>»]+/, '')
      .replace(/[\[\](){}]/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleaned.length > 0 && end > start) {
      rawFragments.push({ start, end, text: cleaned });
    }
  }

  if (rawFragments.length === 0) return [];

  const sentenceSegments: Array<{
    id: string;
    index: number;
    start: number;
    end: number;
    startTime: number;
    endTime: number;
    text: string;
    cleanText: string;
    words: string[];
  }> = [];

  let currentStart = rawFragments[0].start;
  let currentEnd = rawFragments[0].end;
  let accumulatedText = rawFragments[0].text;

  for (let i = 1; i < rawFragments.length; i++) {
    const nextFrag = rawFragments[i];
    const prevText = accumulatedText.trim();
    const isTerminal = /[.!?]$/.test(prevText);
    const timeGap = nextFrag.start - currentEnd;

    // Check duplicate or prefix
    if (nextFrag.text.toLowerCase() === prevText.toLowerCase()) {
      currentEnd = Math.max(currentEnd, nextFrag.end);
      continue;
    }
    if (nextFrag.text.startsWith(prevText)) {
      accumulatedText = nextFrag.text;
      currentEnd = Math.max(currentEnd, nextFrag.end);
      continue;
    }

    // Merge fragments into full complete spoken sentences unless previous ended with terminal punctuation or pause > 1.2s
    const shouldMerge = !isTerminal && timeGap <= 1.2;

    if (shouldMerge) {
      currentEnd = Math.max(currentEnd, nextFrag.end);
      accumulatedText += ' ' + nextFrag.text;
    } else {
      const clean = accumulatedText.trim();
      if (clean.length > 0) {
        sentenceSegments.push({
          id: `seg-${sentenceSegments.length + 1}`,
          index: sentenceSegments.length,
          start: Math.round(currentStart * 100) / 100,
          end: Math.round(currentEnd * 100) / 100,
          startTime: Math.round(currentStart * 100) / 100,
          endTime: Math.round(currentEnd * 100) / 100,
          text: clean,
          cleanText: clean.replace(/[^\w\s']/gi, '').toLowerCase(),
          words: clean.split(/\s+/).filter(Boolean),
        });
      }
      currentStart = nextFrag.start;
      currentEnd = nextFrag.end;
      accumulatedText = nextFrag.text;
    }
  }

  if (accumulatedText.trim().length > 0) {
    const clean = accumulatedText.trim();
    sentenceSegments.push({
      id: `seg-${sentenceSegments.length + 1}`,
      index: sentenceSegments.length,
      start: Math.round(currentStart * 100) / 100,
      end: Math.round(currentEnd * 100) / 100,
      startTime: Math.round(currentStart * 100) / 100,
      endTime: Math.round(currentEnd * 100) / 100,
      text: clean,
      cleanText: clean.replace(/[^\w\s']/gi, '').toLowerCase(),
      words: clean.split(/\s+/).filter(Boolean),
    });
  }

  return sentenceSegments;
}

// Helper to fetch existing YouTube captions via RapidAPI (nikzeferis)
async function fetchRapidCaptions(vId: string, rapidKey: string): Promise<any[] | null> {
  if (!rapidKey) return null;
  try {
    const CAPTIONS_HOST = 'youtube-captions-transcript-subtitles-video-combiner.p.rapidapi.com';
    let res = await fetch(`https://${CAPTIONS_HOST}/download-srt/${vId}?lang=en`, {
      headers: {
        'x-rapidapi-key': rapidKey,
        'x-rapidapi-host': CAPTIONS_HOST,
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!res.ok) {
      res = await fetch(`https://${CAPTIONS_HOST}/download-srt/${vId}`, {
        headers: {
          'x-rapidapi-key': rapidKey,
          'x-rapidapi-host': CAPTIONS_HOST,
        },
        signal: AbortSignal.timeout(6000),
      });
    }

    if (res.ok) {
      const srtText = await res.text();
      if (srtText && srtText.includes('-->')) {
        const segments = parseSrtToCleanSegments(srtText);
        if (segments.length > 0) {
          return segments;
        }
      }
    }
  } catch (e: any) {
    console.warn('[RapidAPI Captions] Warning:', e?.message);
  }
  return null;
}

// Helper to fetch audio buffer via RapidAPI (youtube-mp36 rock-solid fast direct MP3)
async function fetchRapidAudioBuffer(vId: string, rapidKey: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!rapidKey) return null;

  try {
    const RAPID_HOST = 'youtube-mp36.p.rapidapi.com';
    for (let attempt = 1; attempt <= 5; attempt++) {
      const rapidRes = await fetch(`https://${RAPID_HOST}/dl?id=${vId}`, {
        headers: {
          'accept': 'application/json',
          'x-rapidapi-key': rapidKey,
          'x-rapidapi-host': RAPID_HOST,
          'x-rapidapi-ua': 'RapidAPI-Playground',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (rapidRes.status === 401 || rapidRes.status === 403) {
        console.warn(`[RapidAPI youtube-mp36] Not subscribed or forbidden (${rapidRes.status}).`);
        break;
      }

      if (rapidRes.ok) {
        const rapidData = (await rapidRes.json().catch(() => null)) as any;
        if (rapidData && (rapidData.status === 'ok' || rapidData.link) && rapidData.link) {
          const audioFetch = await fetch(rapidData.link, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': '*/*',
            },
            signal: AbortSignal.timeout(45000),
          });
          if (audioFetch.ok) {
            const buf = Buffer.from(await audioFetch.arrayBuffer());
            if (buf.length > 1000) {
              return { buffer: buf, mimeType: 'audio/mpeg' };
            }
          }
        } else if (rapidData?.status === 'processing' || rapidData?.msg === 'in process') {
          console.info(`[RapidAPI youtube-mp36] Video ${vId} is processing upstream (attempt ${attempt}/5)...`);
        }
      }
      if (attempt < 5) {
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  } catch (mp36Err: any) {
    console.warn('[RapidAPI youtube-mp36] Warning:', mp36Err?.message);
  }

  return null;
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

  const RAPID_KEY = (process.env.RAPIDAPI_KEY || process.env.VITE_RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');

  if (RAPID_KEY) {
    try {
      const rapidResult = await fetchRapidAudioBuffer(videoId, RAPID_KEY);
      if (rapidResult && rapidResult.buffer.length > 1000) {
        res.setHeader('Content-Type', rapidResult.mimeType);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(rapidResult.buffer);
      }
    } catch (rapidErr: any) {
      console.warn('Vercel RapidAPI audio error:', rapidErr?.message);
    }
  }

  return res.status(400).json({
    error: 'Не удалось извлечь аудио через RapidAPI (youtube-mp36). Проверьте ключ RAPIDAPI_KEY или доступность ролика.'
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

  // RapidAPI YouTube Captions & Subtitles (nikzeferis)
  const RAPID_KEY = (process.env.RAPIDAPI_KEY || process.env.VITE_RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (RAPID_KEY) {
    try {
      const rapidCaptions = await fetchRapidCaptions(videoId, RAPID_KEY);
      if (rapidCaptions && rapidCaptions.length > 0) {
        return res.json({
          success: true,
          videoId,
          source: 'rapidapi-captions',
          count: rapidCaptions.length,
          segments: rapidCaptions,
        });
      }
    } catch (err: any) {
      console.warn('RapidAPI Captions fetch error:', err?.message);
    }
  }

  return res.status(404).json({
    success: false,
    error: 'Субтитры для этого YouTube видео не найдены. Будет выполнено аудио-распознавание через mp36 + Deepgram.',
  });
});

// 4. Deepgram AI Speech-to-Text Endpoint (Nova-3 model, ultra-fast transcription)
app.post('/api/deepgram/transcribe', async (req, res) => {
  const apiKey = (process.env.DEEPGRAM_API_KEY || process.env.VITE_DEEPGRAM_API_KEY || '').trim().replace(/^["']|["']$/g, '');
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

    // Direct audio URL via JSON payload
    let targetAudioUrl = parsedBody?.audioUrl || null;

    const forceDeepgram = Boolean(req.query?.forceDeepgram || parsedBody?.forceDeepgram);

    // 1. If videoId is present, check RapidAPI subtitles unless forceDeepgram is set
    if (!audioBuffer && !targetAudioUrl && videoId) {
      const RAPID_KEY = (process.env.RAPIDAPI_KEY || process.env.VITE_RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');
      if (RAPID_KEY) {
        if (!forceDeepgram) {
          // Step 1: Check existing YouTube captions (nikzeferis)
          try {
            const rapidCaptions = await fetchRapidCaptions(videoId, RAPID_KEY);
            if (rapidCaptions && rapidCaptions.length > 0) {
              return res.json({
                success: true,
                source: 'rapidapi-captions',
                count: rapidCaptions.length,
                segments: rapidCaptions,
              });
            }
          } catch (captionsErr: any) {
            console.warn('[Deepgram Transcribe] RapidAPI Captions check error:', captionsErr?.message);
          }
        }

        // Step 2: Download MP3 audio via youtube-mp36 for Deepgram AI transcription
        try {
          const rapidResult = await fetchRapidAudioBuffer(videoId, RAPID_KEY);
          if (rapidResult && rapidResult.buffer.length > 1000) {
            audioBuffer = rapidResult.buffer;
            contentType = rapidResult.mimeType;
          }
        } catch (err: any) {
          console.warn('[Deepgram Transcribe] RapidAPI audio error:', err?.message);
        }
      }
    }

    // 2. Download audio from direct targetAudioUrl if provided
    if (targetAudioUrl && !audioBuffer) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        const t0 = Date.now();
        try {
          const audioFetch = await fetch(targetAudioUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': '*/*',
            },
            signal: AbortSignal.timeout(35000),
          });
          if (audioFetch.ok) {
            audioBuffer = Buffer.from(await audioFetch.arrayBuffer());
            contentType = 'audio/mpeg';
            break;
          } else {
            const elapsed = Date.now() - t0;
            console.warn(`[Deepgram Audio Fetch] Target audio returned ${audioFetch.status}, Attempt: ${attempt}/3, Elapsed: ${elapsed}ms`);
            if (audioFetch.status === 404) break;
          }
        } catch (dlErr: any) {
          console.warn(`[Deepgram Audio Fetch] Attempt ${attempt}/3 error: ${dlErr?.message}`);
        }
        if (!audioBuffer && attempt < 3) {
          await new Promise(r => setTimeout(r, attempt * 1500));
        }
      }
    }

    if (!audioBuffer || audioBuffer.length < 500) {
      const activeRapidKey = (process.env.RAPIDAPI_KEY || '').trim();
      if (!activeRapidKey) {
        return res.status(500).json({
          error: 'Переменная RAPIDAPI_KEY не найдена в окружении Production на Vercel. Зайдите в Vercel ➜ Settings ➜ Environment Variables, проверьте, что отмечена галочка Production, и сделайте Redeploy проекта.'
        });
      }
      return res.status(400).json({ error: 'Не удалось извлечь аудиодорожку из видео. Проверьте правильность RAPIDAPI_KEY на Vercel или доступность ролика.' });
    }

    // Call Deepgram Nova-3 API with binary audio buffer (utterances + paragraphs + word timings)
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
      const errText = await dgRes.text();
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
  } catch (err: any) {
    console.error('Deepgram transcription error:', err);
    return res.status(500).json({ error: err?.message || 'Ошибка распознавания Deepgram' });
  }
});

export default app;
