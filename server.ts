import express from 'express';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { spawn } from 'child_process';
import { Readable } from 'stream';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { YoutubeTranscript } from 'youtube-transcript';

dotenv.config();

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

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use('/api/deepgram/transcribe', express.raw({ type: '*/*', limit: '100mb' }));
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/audio/normalize', express.raw({ type: '*/*', limit: '150mb' }));

  // Audio normalizer endpoint (converts any input media file/container to 16kHz mono WAV via ffmpeg)
  app.post('/api/audio/normalize', async (req, res) => {
    try {
      const buffer = req.body;
      if (!buffer || !(buffer instanceof Buffer) || buffer.length === 0) {
        return res.status(400).json({ error: 'No audio/video payload provided' });
      }

      res.setHeader('Content-Type', 'audio/wav');
      const ffmpeg = spawn('ffmpeg', [
        '-i', 'pipe:0',
        '-vn',
        '-ac', '1',
        '-ar', '16000',
        '-f', 'wav',
        'pipe:1'
      ]);

      ffmpeg.stdout.pipe(res);
      ffmpeg.stdin.end(buffer);

      ffmpeg.on('error', (err) => {
        console.error('ffmpeg normalize spawn error:', err);
        if (!res.headersSent) {
          res.status(500).json({ error: 'ffmpeg error' });
        }
      });
    } catch (e: any) {
      console.error('Audio normalize error:', e);
      if (!res.headersSent) {
        res.status(500).json({ error: e?.message || 'Normalize failed' });
      }
    }
  });

  // OMDb Proxy Endpoint (Secure Server-Side with process.env.OMDB_API_KEY)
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

  // 1. Unified Audio Stream Endpoint (serves clean 16kHz WAV format for YouTube)
  app.all('/api/youtube/audio', async (req, res) => {
    const rawUrl = (req.body?.url || req.query?.url || '') as string;
    const rawId = (req.body?.videoId || req.body?.id || req.query?.id || req.query?.videoId || '') as string;

    const match = rawUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || rawId.match(/^[\w-]{11}$/);
    const videoId = match ? (match[1] || match[0]) : null;

    if (!videoId) {
      return res.status(400).json({ error: 'Неверный идентификатор или ссылка YouTube видео' });
    }

    const cacheDir = path.join(os.tmpdir(), 'yt_audio_cache');
    if (!fs.existsSync(cacheDir)) {
      fs.mkdirSync(cacheDir, { recursive: true });
    }
    const wavPath = path.join(cacheDir, `${videoId}.wav`);
    const mp3Path = path.join(cacheDir, `${videoId}.mp3`);

    // Return cached WAV or MP3 if exists (avoids extra RapidAPI calls)
    if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000) {
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.sendFile(wavPath);
    }
    if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 1000) {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.sendFile(mp3Path);
    }

    const url = `https://www.youtube.com/watch?v=${videoId}`;

    // Pipeline 1: RapidAPI YouTube MP3 (Primary: youtube-mp310 at 4x lower cost; Fallback: youtube-mp36)
    // Protected by Monthly Quota Safety Guard to prevent any overage charges
    const RAPID_KEY = process.env.RAPIDAPI_KEY;
    const RAPIDAPI_MONTHLY_LIMIT = 290000; // Target plan: 300,000 req/mo. Safety cutoff at 290,000.
    const quotaFile = path.join(os.tmpdir(), 'rapidapi_quota.json');

    const canUseRapidApi = (): boolean => {
      try {
        const currentMonth = new Date().toISOString().slice(0, 7);
        if (fs.existsSync(quotaFile)) {
          const quotaData = JSON.parse(fs.readFileSync(quotaFile, 'utf-8'));
          if (quotaData.month === currentMonth && quotaData.count >= RAPIDAPI_MONTHLY_LIMIT) {
            console.warn(`[RapidAPI Quota Guard] Monthly limit reached (${quotaData.count}/${RAPIDAPI_MONTHLY_LIMIT}). Skipping to prevent overage.`);
            return false;
          }
        }
      } catch {}
      return true;
    };

    const recordRapidApiCall = (): void => {
      try {
        const currentMonth = new Date().toISOString().slice(0, 7);
        let count = 0;
        if (fs.existsSync(quotaFile)) {
          const quotaData = JSON.parse(fs.readFileSync(quotaFile, 'utf-8'));
          if (quotaData.month === currentMonth) {
            count = Number(quotaData.count) || 0;
          }
        }
        count++;
        fs.writeFileSync(quotaFile, JSON.stringify({ month: currentMonth, count, lastUpdated: new Date().toISOString() }), 'utf-8');
      } catch {}
    };

    if (RAPID_KEY && canUseRapidApi()) {
      try {
        let audioDownloadUrl: string | null = null;

        // Method 1: New high-speed youtube-mp310 API with conservative retry for transient errors & cold conversion
        for (let metaAttempt = 1; metaAttempt <= 3; metaAttempt++) {
          const metaStart = Date.now();
          try {
            recordRapidApiCall();
            const rapidRes = await fetch(`https://youtube-mp310.p.rapidapi.com/download/mp3?url=${encodeURIComponent(url)}`, {
              headers: {
                'x-rapidapi-host': 'youtube-mp310.p.rapidapi.com',
                'x-rapidapi-key': RAPID_KEY,
              },
              signal: AbortSignal.timeout(20000), // generous 20s timeout for remote cold conversion
            });

            if (rapidRes.ok) {
              const rapidData = (await rapidRes.json().catch(() => null)) as any;
              const extractedLink = rapidData?.downloadUrl || rapidData?.url || rapidData?.link || null;
              if (extractedLink && typeof extractedLink === 'string' && extractedLink.startsWith('http')) {
                audioDownloadUrl = extractedLink;
                break;
              } else {
                // Provider returned 200 but is still processing in background
                console.info(`[Server YouTube Audio] youtube-mp310 conversion in progress (attempt ${metaAttempt}/3)...`);
              }
            } else {
              const elapsed = Date.now() - metaStart;
              console.warn(`[Server YouTube Audio] Host: youtube-mp310, Status: ${rapidRes.status}, Attempt: ${metaAttempt}/3, Elapsed: ${elapsed}ms`);
              // Permanent errors (invalid video, unauthenticated, forbidden, not found) -> do not retry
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
            console.warn(`[Server YouTube Audio] youtube-mp310 attempt ${metaAttempt}/3 error:`, mp310Err?.message);
          }
          if (!audioDownloadUrl && metaAttempt < 3) {
            const delay = metaAttempt * 1500;
            await new Promise(r => setTimeout(r, delay));
          }
        }

        // Method 2 (Fallback): Legacy youtube-mp36 (only if youtube-mp310 failed and key is subscribed)
        if (!audioDownloadUrl && canUseRapidApi()) {
          const RAPID_HOST = 'youtube-mp36.p.rapidapi.com';
          for (let attempt = 0; attempt < 4; attempt++) {
            try {
              recordRapidApiCall();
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
            } catch (e: any) {
              console.warn(`RapidAPI attempt ${attempt + 1} warning:`, e?.message);
            }
            if (!audioDownloadUrl && attempt < 3) {
              await new Promise(r => setTimeout(r, 1200));
            }
          }
        }

        // Stream directly to client with zero-buffer latency + parallel disk cache (with retry on cold conversion)
        if (audioDownloadUrl) {
          for (let streamAttempt = 1; streamAttempt <= 3; streamAttempt++) {
            const streamStart = Date.now();
            try {
              const audioFetch = await fetch(audioDownloadUrl, {
                headers: {
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                  'Accept': '*/*',
                },
                signal: AbortSignal.timeout(45000),
              });

              if (audioFetch.ok && audioFetch.body) {
                res.setHeader('Content-Type', 'audio/mpeg');
                res.setHeader('Access-Control-Allow-Origin', '*');
                res.setHeader('Cache-Control', 'public, max-age=86400');

                const nodeStream = Readable.fromWeb(audioFetch.body as any);
                const tempMp3Path = path.join(cacheDir, `${videoId}.tmp.mp3`);
                const fileStream = fs.createWriteStream(tempMp3Path);

                nodeStream.pipe(res);
                nodeStream.pipe(fileStream);

                fileStream.on('finish', () => {
                  try {
                    if (fs.existsSync(tempMp3Path) && fs.statSync(tempMp3Path).size > 1000) {
                      fs.renameSync(tempMp3Path, mp3Path);
                    }
                  } catch {}
                });

                fileStream.on('error', (e) => {
                  console.warn('Cache write stream warning:', e?.message);
                });

                return;
              } else {
                const elapsed = Date.now() - streamStart;
                console.warn(`[Server Audio Stream] Provider status ${audioFetch.status}, Attempt: ${streamAttempt}/3, Elapsed: ${elapsed}ms`);
                if (audioFetch.status === 404) break;
              }
            } catch (audioFetchErr: any) {
              console.warn(`[Server Audio Stream] Attempt ${streamAttempt}/3 error:`, audioFetchErr?.message);
            }

            if (streamAttempt < 3) {
              const delay = streamAttempt * 1500;
              await new Promise(r => setTimeout(r, delay));
            }
          }
        }
      } catch (rapidErr: any) {
        console.warn('RapidAPI audio pipeline warning:', rapidErr?.message);
      }
    }

    // Pipeline 2: Cobalt public API fallback
    try {
      const cobaltInstances = [
        'https://cobalt-api.kwi.li',
        'https://api.cobalt.tools',
        'https://co.wuk.sh',
      ];

      for (const instance of cobaltInstances) {
        try {
          const cobRes = await fetch(`${instance}/`, {
            method: 'POST',
            headers: {
              'Accept': 'application/json',
              'Content-Type': 'application/json',
            },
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
                await new Promise<void>((resolve, reject) => {
                  const ffmpeg = spawn('ffmpeg', [
                    '-y',
                    '-i', 'pipe:0',
                    '-vn',
                    '-ac', '1',
                    '-ar', '16000',
                    '-f', 'wav',
                    wavPath,
                  ]);
                  ffmpeg.stdin.end(mp3Buffer);
                  ffmpeg.on('close', (code) => {
                    if (code === 0 && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000) {
                      resolve();
                    } else {
                      reject(new Error(`ffmpeg exit code ${code}`));
                    }
                  });
                  ffmpeg.on('error', reject);
                });

                if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000) {
                  res.setHeader('Content-Type', 'audio/wav');
                  return res.sendFile(wavPath);
                }
              }
            }
          }
        } catch {}
      }
    } catch (cobErr: any) {
      console.warn('Cobalt API pipeline warning:', cobErr?.message);
    }

    // Pipeline 2: yt-dlp local fallback
    try {
      const runDownload = (extraArgs: string[] = []) => {
        return new Promise<void>((resolve, reject) => {
          const args = [
            '--no-warnings',
            '--no-playlist',
            ...extraArgs,
            '-x',
            '--audio-format', 'wav',
            '--postprocessor-args', 'ffmpeg:-ac 1 -ar 16000',
            '--max-filesize', '50M',
            '-o', path.join(cacheDir, `${videoId}.%(ext)s`),
            url
          ];

          const ytdlp = spawn('yt-dlp', args);

          ytdlp.on('close', (code) => {
            if (code === 0 && fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000) {
              resolve();
            } else {
              reject(new Error(`yt-dlp exited with code ${code}`));
            }
          });

          ytdlp.on('error', reject);
        });
      };

      try {
        await runDownload();
      } catch {
        await runDownload(['--extractor-args', 'youtube:player_client=android,mweb,web']);
      }

      if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000) {
        res.setHeader('Content-Type', 'audio/wav');
        return res.sendFile(wavPath);
      } else {
        throw new Error('Файл аудио не был сформирован');
      }
    } catch (err: any) {
      console.warn('YouTube audio download status:', err?.message || 'Download unavailable');
      if (!res.headersSent) {
        res.status(400).json({ 
          error: 'Не удалось извлечь аудиодорожку с YouTube для этого видео. Попробуйте другое видео или вставьте .srt файл.' 
        });
      }
    }
  });

  // 1.5. YouTube Video Metadata Endpoint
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
          const data = await apiRes.json() as any;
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
      } catch (err: any) {
        console.warn('Backend YouTube Data API v3 error:', err?.message);
      }
    }

    // Fallback: Official YouTube oEmbed
    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
      const oembedRes = await fetch(oembedUrl);
      if (oembedRes.ok) {
        const data = await oembedRes.json() as any;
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

  // 2. YouTube Official Subtitles / Timed Transcript Endpoint
  function parseSrtToCleanSegments(rawSrt: string) {
    const blocks = rawSrt.trim().replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n\n+/);
    const segments: Array<{ id: string; start: number; end: number; text: string }> = [];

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

      if (cleaned.length > 0 && end > start) {
        const prev = segments[segments.length - 1];
        if (prev && prev.text.toLowerCase() === cleaned.toLowerCase()) {
          prev.end = Math.max(prev.end, end);
        } else if (prev && cleaned.startsWith(prev.text)) {
          prev.text = cleaned;
          prev.end = Math.max(prev.end, end);
        } else {
          segments.push({
            id: `seg-${segments.length + 1}`,
            start: Math.round(start * 100) / 100,
            end: Math.round(end * 100) / 100,
            text: cleaned
          });
        }
      }
    }

    return segments;
  }

  app.all(['/api/youtube/transcribe', '/api/youtube/transcript'], async (req, res) => {
    const rawUrl = (req.body?.url || req.query?.url || '') as string;
    const rawId = (req.body?.videoId || req.query?.id || req.query?.videoId || '') as string;

    const match = rawUrl.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || rawId.match(/^[\w-]{11}$/);
    const videoId = match ? (match[1] || match[0]) : null;

    if (!videoId) {
      return res.status(400).json({ error: 'Неверная ссылка на YouTube видео' });
    }

    // Method 1: Direct YoutubeTranscript fetcher with multiple language fallbacks
    try {
      let items = await YoutubeTranscript.fetchTranscript(videoId).catch(() => null);
      if (!items || items.length === 0) {
        items = await YoutubeTranscript.fetchTranscript(videoId, { lang: 'en' }).catch(() => null);
      }
      if (!items || items.length === 0) {
        items = await YoutubeTranscript.fetchTranscript(videoId, { lang: 'ru' }).catch(() => null);
      }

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
              end: Math.max(end, start + 0.8),
              text: cleaned
            });
          }
        }

        if (segments.length > 0) {
          return res.json({
            success: true,
            videoId,
            source: 'youtube-transcript',
            count: segments.length,
            segments
          });
        }
      }
    } catch (ytErr) {
      // Fall through to Method 2
    }

    // Method 2: yt-dlp subtitles extractor
    const tempFileBase = path.join(os.tmpdir(), `yt_subs_${videoId}_${Date.now()}`);
    const targetUrl = `https://www.youtube.com/watch?v=${videoId}`;

    try {
      await new Promise<void>((resolve) => {
        const subProcess = spawn('yt-dlp', [
          '--no-warnings',
          '--no-playlist',
          '--skip-download',
          '--write-subs',
          '--write-auto-subs',
          '--sub-lang', 'en,en-US,en-orig,ru',
          '--convert-subs', 'srt',
          '-o', tempFileBase,
          targetUrl
        ]);
        subProcess.on('close', () => resolve());
        subProcess.on('error', () => resolve());
      });

      const files = fs.readdirSync(os.tmpdir()).filter(f => f.startsWith(path.basename(tempFileBase)));
      
      // Prioritize manual English captions over auto-generated
      files.sort((a, b) => {
        if (a.includes('.en.srt') && !a.includes('-orig')) return -1;
        if (b.includes('.en.srt') && !b.includes('-orig')) return 1;
        return 0;
      });

      let segments: Array<{ id: string; start: number; end: number; text: string }> = [];
      let srtContent = '';

      for (const f of files) {
        const fullPath = path.join(os.tmpdir(), f);
        try {
          const content = fs.readFileSync(fullPath, 'utf-8');
          fs.unlinkSync(fullPath);
          if (!srtContent && content.trim().length > 0) {
            srtContent = content;
            segments = parseSrtToCleanSegments(content);
            if (segments.length > 0) break;
          }
        } catch {}
      }

      if (segments.length > 0) {
        return res.json({
          success: true,
          videoId,
          source: 'yt-dlp',
          count: segments.length,
          segments
        });
      }

      return res.status(404).json({
        success: false,
        error: 'У этого YouTube видео не найдены субтитры/таймкоды для тренировки.'
      });
    } catch (err: any) {
      console.warn('YouTube transcript extraction warning:', err?.message);
      return res.status(500).json({
        success: false,
        error: 'Не удалось получить таймкод-субтитры с YouTube для этого видео.'
      });
    }
  });

// Helper function to extract audio buffer for Deepgram transcription (Parallel Race Strategy)
async function getYouTubeAudioBuffer(videoId: string): Promise<{ buffer: Buffer; contentType: string } | null> {
  const RAPID_KEY = (process.env.RAPIDAPI_KEY || '').trim().replace(/^["']|["']$/g, '');
  const targetUrl = `https://www.youtube.com/watch?v=${videoId}`;

  // 1. High-speed Direct Stream Extraction (Cobalt, Piped, Invidious in parallel)
  const fetchFromDirectStreams = async (): Promise<{ buffer: Buffer; contentType: string } | null> => {
    const tasks = [
      // Task A: Cobalt API
      async () => {
        const cobaltHosts = ['https://cobalt-api.kwi.li', 'https://api.cobalt.tools', 'https://co.wuk.sh'];
        for (const host of cobaltHosts) {
          try {
            const cob = await fetch(`${host}/`, {
              method: 'POST',
              headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
              body: JSON.stringify({ url: targetUrl, downloadMode: 'audio', audioFormat: 'mp3' }),
              signal: AbortSignal.timeout(5000),
            });
            if (cob.ok) {
              const data = (await cob.json().catch(() => null)) as any;
              const link = data?.url || data?.link;
              if (link) {
                const stream = await fetch(link, { signal: AbortSignal.timeout(12000) });
                if (stream.ok) {
                  const buf = await stream.arrayBuffer();
                  if (buf.byteLength > 1000) return { buffer: Buffer.from(buf), contentType: 'audio/mpeg' };
                }
              }
            }
          } catch {}
        }
        return null;
      },
      // Task B: Piped API
      async () => {
        const pipedHosts = ['https://pipedapi.kavin.rocks', 'https://api.piped.privacydev.net', 'https://pipedapi.colossal.ro'];
        for (const host of pipedHosts) {
          try {
            const res = await fetch(`${host}/streams/${videoId}`, { signal: AbortSignal.timeout(4000) });
            if (res.ok) {
              const data = (await res.json().catch(() => null)) as any;
              const audioStream = data?.audioStreams?.[0];
              if (audioStream?.url) {
                const stream = await fetch(audioStream.url, {
                  headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
                  signal: AbortSignal.timeout(10000),
                });
                if (stream.ok) {
                  const buf = await stream.arrayBuffer();
                  if (buf.byteLength > 1000) return { buffer: Buffer.from(buf), contentType: audioStream.mimeType || 'audio/webm' };
                }
              }
            }
          } catch {}
        }
        return null;
      },
      // Task C: Invidious API
      async () => {
        const invHosts = ['https://inv.tux.pizza', 'https://invidious.nerdvpn.de', 'https://invidious.drgdm.in'];
        for (const host of invHosts) {
          try {
            const res = await fetch(`${host}/api/v1/videos/${videoId}`, { signal: AbortSignal.timeout(4000) });
            if (res.ok) {
              const data = (await res.json().catch(() => null)) as any;
              const fmt = data?.adaptiveFormats?.find((f: any) => f.type && f.type.includes('audio/'));
              if (fmt?.url) {
                const stream = await fetch(fmt.url, {
                  headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
                  signal: AbortSignal.timeout(10000),
                });
                if (stream.ok) {
                  const buf = await stream.arrayBuffer();
                  if (buf.byteLength > 1000) return { buffer: Buffer.from(buf), contentType: fmt.type || 'audio/webm' };
                }
              }
            }
          } catch {}
        }
        return null;
      },
    ];

    const results = await Promise.allSettled(tasks.map(fn => fn()));
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value) return r.value;
    }
    return null;
  };

  // 2. RapidAPI Strategy (Primary youtube-mp310 with fallbacks to youtube-mp36, youtube-mp3-downloader2, etc.)
  const fetchFromRapidApi = async (): Promise<{ buffer: Buffer; contentType: string } | null> => {
    if (!RAPID_KEY) return null;
    try {
      let downloadLink: string | null = null;

      // Primary: youtube-mp310
      for (let pollAttempt = 1; pollAttempt <= 8; pollAttempt++) {
        const rapidRes = await fetch(`https://youtube-mp310.p.rapidapi.com/download/mp3?url=${encodeURIComponent(targetUrl)}`, {
          headers: {
            'x-rapidapi-host': 'youtube-mp310.p.rapidapi.com',
            'x-rapidapi-key': RAPID_KEY,
            'Accept': 'application/json',
          },
          signal: AbortSignal.timeout(12000),
        }).catch(() => null);

        if (rapidRes?.status === 401 || rapidRes?.status === 403) break;

        if (rapidRes?.ok) {
          const data = (await rapidRes.json().catch(() => null)) as any;
          const extracted = data?.downloadUrl || data?.url || data?.link;
          if (extracted && typeof extracted === 'string' && extracted.startsWith('http')) {
            downloadLink = extracted;
            break;
          }
        }

        if (pollAttempt < 8) await new Promise(r => setTimeout(r, 1200));
      }

      // Fallbacks if youtube-mp310 did not return a link
      if (!downloadLink) {
        const fallbackEndpoints = [
          {
            host: 'youtube-mp36.p.rapidapi.com',
            url: `https://youtube-mp36.p.rapidapi.com/dl?id=${videoId}`,
            extract: (d: any) => d?.link,
          },
          {
            host: 'youtube-mp3-downloader2.p.rapidapi.com',
            url: `https://youtube-mp3-downloader2.p.rapidapi.com/ytmp3?url=${encodeURIComponent(targetUrl)}`,
            extract: (d: any) => d?.link || d?.url || d?.downloadUrl,
          },
          {
            host: 'youtube-downloader26.p.rapidapi.com',
            url: `https://youtube-downloader26.p.rapidapi.com/youtube?id=${videoId}`,
            extract: (d: any) => d?.link || d?.download_url || d?.url,
          },
          {
            host: 'youtube-mp3-download-v2.p.rapidapi.com',
            url: `https://youtube-mp3-download-v2.p.rapidapi.com/dl?id=${videoId}`,
            extract: (d: any) => d?.link || d?.url,
          },
        ];

        for (const ep of fallbackEndpoints) {
          try {
            const res = await fetch(ep.url, {
              headers: { 'x-rapidapi-host': ep.host, 'x-rapidapi-key': RAPID_KEY, 'Accept': 'application/json' },
              signal: AbortSignal.timeout(10000),
            }).catch(() => null);

            if (res?.ok) {
              const data = (await res.json().catch(() => null)) as any;
              const link = ep.extract(data);
              if (link && typeof link === 'string' && link.startsWith('http')) {
                downloadLink = link;
                break;
              }
            }
          } catch {}
        }
      }

      if (downloadLink) {
        const streamRes = await fetch(downloadLink, {
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          signal: AbortSignal.timeout(30000),
        });
        if (streamRes.ok) {
          const arrayBuf = await streamRes.arrayBuffer();
          if (arrayBuf.byteLength > 1000) {
            return { buffer: Buffer.from(arrayBuf), contentType: 'audio/mpeg' };
          }
        }
      }
    } catch {}
    return null;
  };

  // Execute Direct Streams and RapidAPI in parallel race
  const [directRes, rapidRes] = await Promise.allSettled([
    fetchFromDirectStreams(),
    fetchFromRapidApi(),
  ]);

  if (directRes.status === 'fulfilled' && directRes.value) return directRes.value;
  if (rapidRes.status === 'fulfilled' && rapidRes.value) return rapidRes.value;

  return null;
}

  // 4. Deepgram AI Speech-to-Text Endpoint (Nova-3 model, ultra-fast transcription for YouTube)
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
        const str = req.body.toString('utf-8').trim();
        if (str.startsWith('{') && str.endsWith('}')) {
          try {
            parsedBody = JSON.parse(str);
          } catch {}
        }
        if (!parsedBody && req.body.length > 2000) {
          audioBuffer = req.body;
        }
      } else if (typeof req.body === 'string') {
        const str = req.body.trim();
        if (str.startsWith('{') && str.endsWith('}')) {
          try {
            parsedBody = JSON.parse(str);
          } catch {}
        }
      } else if (req.body && typeof req.body === 'object') {
        parsedBody = req.body;
      }

      const rawId = (req.query?.videoId || req.query?.id || parsedBody?.videoId || parsedBody?.id || '') as string;
      const rawUrl = (req.query?.url || parsedBody?.url || '') as string;

      const match = `${rawUrl} ${rawId}`.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/|live\/))([\w-]{11})/) || `${rawUrl} ${rawId}`.match(/[\w-]{11}/);
      const videoId = match ? (match[1] || match[0]) : null;

      if (!audioBuffer && videoId) {
        const cacheDir = path.join(os.tmpdir(), 'yt_audio_cache');
        const wavPath = path.join(cacheDir, `${videoId}.wav`);
        const mp3Path = path.join(cacheDir, `${videoId}.mp3`);
        if (fs.existsSync(wavPath) && fs.statSync(wavPath).size > 1000) {
          audioBuffer = fs.readFileSync(wavPath);
          contentType = 'audio/wav';
        } else if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 1000) {
          audioBuffer = fs.readFileSync(mp3Path);
          contentType = 'audio/mpeg';
        } else {
          const extracted = await getYouTubeAudioBuffer(videoId);
          if (extracted) {
            audioBuffer = extracted.buffer;
            contentType = extracted.contentType;
            try {
              fs.writeFileSync(mp3Path, audioBuffer);
            } catch {}
          }
        }
      }

      if (!audioBuffer || audioBuffer.length < 500) {
        const activeRapidKey = (process.env.RAPIDAPI_KEY || '').trim();
        if (!activeRapidKey) {
          return res.status(500).json({
            error: 'Переменная RAPIDAPI_KEY не найдена на Vercel (Project Settings -> Environment Variables). Добавьте переменную RAPIDAPI_KEY и сделайте Redeploy.'
          });
        }
        return res.status(400).json({ error: 'Не удалось извлечь аудиодорожку из видео. Проверьте правильность RAPIDAPI_KEY на Vercel или доступность ролика.' });
      }

      // Call Deepgram Nova-3 API directly with binary audio buffer (Uint8Array)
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

  // Attach Vite middleware in development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
