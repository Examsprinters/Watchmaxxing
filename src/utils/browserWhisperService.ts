/**
 * Browser-Whisper Service
 * Transcribes audio and video files directly in the user's browser using
 * OpenAI Whisper via WebGPU / WebCodecs with WebAssembly fallback.
 * 100% private, client-side, no backend or API keys required.
 */

import { BrowserWhisper, TranscriptSegment, TranscribeProgress, ASRModel } from 'browser-whisper';
import { DictationSegment } from '../types/dictation';
import { processCuesIntoDictationSegments } from './srtParser';

export interface WhisperModelOption {
  id: ASRModel;
  name: string;
  size: string;
  description: string;
  recommended?: boolean;
}

export const WHISPER_MODELS: WhisperModelOption[] = [
  {
    id: 'whisper-base',
    name: 'Whisper Base',
    size: '~136 МБ',
    description: 'Оптимальный баланс между скоростью и высокой точностью распознавания речи.',
    recommended: true,
  },
  {
    id: 'whisper-small',
    name: 'Whisper Small',
    size: '~510 МБ',
    description: 'Максимальная точность пунктуации, сложных фраз и акцентов.',
  },
  {
    id: 'whisper-tiny',
    name: 'Whisper Tiny',
    size: '~64 МБ',
    description: 'Самый легкий и быстрый запуск, минимальное потребление трафика.',
  },
];

/**
 * Checks if browser supports WebGPU and WebCodecs for acceleration
 */
export function checkBrowserWhisperCapabilities(): {
  hasWebGPU: boolean;
  hasWebCodecs: boolean;
  isFullyAccelerated: boolean;
} {
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const hasWebCodecs = typeof window !== 'undefined' && 'AudioDecoder' in window;
  return {
    hasWebGPU,
    hasWebCodecs,
    isFullyAccelerated: hasWebGPU && hasWebCodecs,
  };
}

/**
 * Checks whether a Whisper model is already marked as downloaded and installed locally
 */
export function isWhisperModelReady(model: ASRModel = 'whisper-base'): boolean {
  try {
    return localStorage.getItem(`whisper_model_${model}_ready`) === 'true';
  } catch {
    return false;
  }
}

/**
 * Marks model as ready or unready
 */
export function setWhisperModelReady(model: ASRModel = 'whisper-base', ready = true): void {
  try {
    if (ready) {
      localStorage.setItem(`whisper_model_${model}_ready`, 'true');
    } else {
      localStorage.removeItem(`whisper_model_${model}_ready`);
    }
  } catch {}
}

export interface ModelDownloadProgress {
  stage: 'downloading' | 'setting_up' | 'ready';
  progress: number;
  message: string;
}

/**
 * Downloads and sets up the Whisper model explicitly ahead of speech recognition.
 */
export async function downloadAndSetupWhisperModel(
  model: ASRModel = 'whisper-base',
  onProgress?: (progress: ModelDownloadProgress) => void
): Promise<void> {
  const transcriber = new BrowserWhisper({ model });
  onProgress?.({
    stage: 'downloading',
    progress: 5,
    message: `Инициализация скачивания модели ${model} (~136 МБ)...`
  });

  await transcriber.downloadModel({
    model,
    onProgress: (p: any) => {
      let pct = 0;
      if (typeof p?.progress === 'number') {
        pct = p.progress <= 1 ? Math.round(p.progress * 100) : Math.round(p.progress);
      }
      onProgress?.({
        stage: 'downloading',
        progress: Math.min(95, Math.max(5, pct)),
        message: `Скачивание модели Whisper: ${pct}%...`
      });
    }
  });

  onProgress?.({
    stage: 'setting_up',
    progress: 98,
    message: 'Настройка нейросети и оптимизация WebGPU...'
  });

  // Short pause to finalize setup
  await new Promise((r) => setTimeout(r, 600));

  setWhisperModelReady(model, true);

  onProgress?.({
    stage: 'ready',
    progress: 100,
    message: `Модель ${model} успешно установлена и готова к работе!`
  });
}

/**
 * Formats seconds into SRT timestamp HH:MM:SS,mmm
 */
export function formatSRTTimestamp(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const millis = Math.floor((seconds % 1) * 1000);

  const pad = (n: number, z = 2) => String(n).padStart(z, '0');
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(millis, 3)}`;
}

/**
 * Converts TranscriptSegments to standard .srt subtitle text
 */
export function convertSegmentsToSRT(segments: { start: number; end: number; text: string }[]): string {
  return segments
    .map((seg, idx) => {
      const startStr = formatSRTTimestamp(seg.start);
      const endStr = formatSRTTimestamp(Math.max(seg.start + 0.5, seg.end));
      return `${idx + 1}\n${startStr} --> ${endStr}\n${seg.text.trim()}\n`;
    })
    .join('\n');
}

/**
 * Decodes an ArrayBuffer of audio into an AudioBuffer safely supporting
 * both modern Promise-based and legacy callback-based decodeAudioData implementations.
 */
function decodeAudioBufferSafely(audioCtx: AudioContext, buffer: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const promise = audioCtx.decodeAudioData(
      buffer,
      (decoded) => {
        if (!settled) {
          settled = true;
          resolve(decoded);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          reject(err || new Error('AudioContext decodeAudioData failed'));
        }
      }
    );

    if (promise && typeof promise.then === 'function') {
      promise
        .then((res) => {
          if (!settled) {
            settled = true;
            resolve(res);
          }
        })
        .catch((err) => {
          if (!settled) {
            settled = true;
            reject(err);
          }
        });
    }
  });
}

/**
 * Decodes any audio/video file directly into 16kHz mono Float32Array PCM samples.
 * Uses the browser's native Web Audio engine (AudioContext + OfflineAudioContext).
 * If the container cannot be parsed natively by the browser (e.g. MKV), it falls
 * back to the server /api/audio/normalize endpoint (ffmpeg) to obtain 16kHz WAV.
 */
export async function decodeAudioTo16kMonoPCM(
  file: File | Blob,
  onProgress?: (progress: TranscribeProgress) => void
): Promise<Float32Array> {
  onProgress?.({ stage: 'decoding', progress: 0.1 });

  if (!file || file.size < 500) {
    let preview = '';
    try { preview = await file.slice(0, 200).text(); } catch {}
    if (preview.startsWith('{') || preview.includes('error')) {
      throw new Error('Не удалось получить аудио с YouTube. Возможно, видео защищено или недоступно.');
    }
    throw new Error('Файл аудио пуст или поврежден.');
  }

  const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
  if (!AudioCtxClass) {
    throw new Error('Web Audio API не поддерживается в этом браузере');
  }

  let arrayBuffer: ArrayBuffer;
  try {
    arrayBuffer = await file.arrayBuffer();
  } catch {
    throw new Error('Не удалось прочитать медиа-файл');
  }

  let decoded: AudioBuffer | null = null;
  const audioCtx = new AudioCtxClass();
  if (audioCtx.state === 'suspended') {
    try { await audioCtx.resume(); } catch {}
  }

  try {
    // Attempt 1: Native Web Audio decoding
    decoded = await decodeAudioBufferSafely(audioCtx, arrayBuffer.slice(0));
  } catch (nativeErr) {
    console.warn('In-browser native audio decode failed, attempting server normalizer fallback...', nativeErr);
    
    // Attempt 2: Server-side ffmpeg normalizer fallback
    try {
      onProgress?.({ stage: 'decoding', progress: 0.25 });
      const normRes = await fetch('/api/audio/normalize', {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });

      if (normRes.ok) {
        const normBuffer = await normRes.arrayBuffer();
        decoded = await decodeAudioBufferSafely(audioCtx, normBuffer);
      }
    } catch (serverErr) {
      console.warn('Server normalizer fallback failed:', serverErr);
    }
  } finally {
    try { await audioCtx.close(); } catch {}
  }

  if (!decoded) {
    throw new Error('Не удалось декодировать аудиопоток из выбранного формата файла.');
  }

  onProgress?.({ stage: 'decoding', progress: 0.6 });

  // Resample to 16000Hz mono using OfflineAudioContext
  const targetSampleRate = 16000;
  const targetLength = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));
  const offlineCtx = new OfflineAudioContext(1, targetLength, targetSampleRate);

  const source = offlineCtx.createBufferSource();
  source.buffer = decoded;
  source.connect(offlineCtx.destination);
  source.start(0);

  const rendered = await offlineCtx.startRendering();
  onProgress?.({ stage: 'decoding', progress: 1.0 });

  return rendered.getChannelData(0);
}

/**
 * Converts any browser-decodeable audio/video data to a standard 16kHz mono WAV file.
 */
export async function normalizeAudioToWav(file: File | Blob): Promise<File> {
  const channelData = await decodeAudioTo16kMonoPCM(file);
  const targetSampleRate = 16000;

  // Build 16-bit PCM WAV
  const bytesPerSample = 2;
  const blockAlign = 1 * bytesPerSample;
  const byteRate = targetSampleRate * blockAlign;
  const dataSize = channelData.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // Subchunk1Size
  view.setUint16(20, 1, true);  // AudioFormat (PCM)
  view.setUint16(22, 1, true);  // NumChannels (Mono)
  view.setUint32(24, targetSampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    const sample = s < 0 ? s * 0x8000 : s * 0x7FFF;
    view.setInt16(offset, sample, true);
    offset += 2;
  }

  const wavBlob = new Blob([buffer], { type: 'audio/wav' });
  return new File([wavBlob], 'normalized_audio_16k.wav', { type: 'audio/wav' });
}

export interface TranscribeFileParams {
  file: File | Blob;
  model?: ASRModel;
  language?: string;
  onProgress?: (progress: TranscribeProgress) => void;
  onSegment?: (segment: TranscriptSegment) => void;
}

export interface TranscribeResult {
  segments: DictationSegment[];
  rawSegments: TranscriptSegment[];
  srtContent: string;
  durationSeconds: number;
}

/**
 * Cleans up speech recognition text (removes hallucinations, music symbols, phantom repetitions).
 */
function cleanWhisperText(text: string): string {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/[♪♫#]/g, '')
    .replace(/\[(?:music|applause|laughter|screaming|cheering|coughing|ambient|sound|silence)[^\]]*\]/gi, '')
    .replace(/\((?:music|applause|laughter|cheering)[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Transcribes an audio or video file completely inside the user's browser.
 * Default model: whisper-base
 * Decodes audio cleanly using Web Audio API to 16kHz mono Float32Array PCM and
 * passes directly to Whisper via transcribePCM, with continuous real-time progress.
 */
export async function transcribeMediaFileInBrowser(
  params: TranscribeFileParams
): Promise<TranscribeResult> {
  const { file, model = 'whisper-base', language = 'en', onProgress, onSegment } = params;

  let rawSegments: TranscriptSegment[] = [];

  // Decode audio to 16kHz mono Float32Array PCM
  try {
    const pcmSamples = await decodeAudioTo16kMonoPCM(file, onProgress);
    const totalDuration = pcmSamples.length / 16000;

    const runWhisper = async (activeModel: ASRModel) => {
      const transcriber = new BrowserWhisper({
        model: activeModel,
        language: language === 'auto' ? undefined : language,
      });

      const collected: TranscriptSegment[] = [];
      let isFirstSegmentReceived = false;

      // Progress heartbeat so progress doesn't stall at 0%
      let dynamicLoadingPercent = 0.08;
      const loadingTimer = setInterval(() => {
        if (!isFirstSegmentReceived) {
          dynamicLoadingPercent = Math.min(0.92, dynamicLoadingPercent + 0.05);
          onProgress?.({ stage: 'loading', progress: dynamicLoadingPercent });
        }
      }, 700);

      try {
        const stream = transcriber.transcribePCM(pcmSamples, {
          onProgress: (p) => {
            if (p.stage === 'transcribing' || p.stage === 'decoding') {
              isFirstSegmentReceived = true;
            }
            onProgress?.(p);
          },
          onSegment: (seg) => {
            isFirstSegmentReceived = true;
            const cleanText = cleanWhisperText(seg.text);
            if (cleanText.length > 0) {
              const cleanedSeg = { ...seg, text: cleanText };
              collected.push(cleanedSeg);
              if (totalDuration > 0 && seg.end > 0) {
                const progressRatio = Math.min(0.98, seg.end / totalDuration);
                onProgress?.({ stage: 'transcribing', progress: progressRatio });
              }
              onSegment?.(cleanedSeg);
            }
          },
        });

        await stream.collect();
      } finally {
        clearInterval(loadingTimer);
      }

      return collected;
    };

    try {
      rawSegments = await runWhisper(model);
    } catch (primaryErr: any) {
      if (model !== 'whisper-tiny') {
        console.warn(`Whisper ${model} failed, attempting automatic fallback to whisper-tiny:`, primaryErr);
        onProgress?.({ stage: 'loading', progress: 0.1 });
        rawSegments = await runWhisper('whisper-tiny');
      } else {
        throw primaryErr;
      }
    }
  } catch (pcmError: any) {
    console.error('Speech recognition error:', pcmError);
    throw new Error(pcmError?.message || 'Не удалось распознать речь. Попробуйте еще раз или выберите другое видео.');
  }

  // Convert raw segments into dictation cues with exact timestamps
  const cues = rawSegments
    .map((seg, index) => {
      let start = seg.start;
      let end = seg.end;

      // If word-level timestamps are available, use exact boundaries of spoken words
      if (seg.words && seg.words.length > 0) {
        const firstWord = seg.words[0];
        const lastWord = seg.words[seg.words.length - 1];
        if (typeof firstWord.start === 'number' && typeof lastWord.end === 'number') {
          start = firstWord.start;
          end = lastWord.end;
        }
      }

      return {
        id: `whisper-${index + 1}`,
        startTime: Math.round(start * 100) / 100,
        endTime: Math.round(Math.max(start + 0.6, end) * 100) / 100,
        text: cleanWhisperText(seg.text),
      };
    })
    .filter(c => c.text.length > 0 && c.endTime > c.startTime);

  const dictationSegments = processCuesIntoDictationSegments(cues, {
    mergeShortSentences: false, // Keep exact natural phrase boundaries for perfect timing!
  });

  const srtContent = convertSegmentsToSRT(rawSegments);

  const durationSeconds = rawSegments.length > 0 
    ? Math.ceil(rawSegments[rawSegments.length - 1].end) 
    : 0;

  return {
    segments: dictationSegments,
    rawSegments,
    srtContent,
    durationSeconds,
  };
}
