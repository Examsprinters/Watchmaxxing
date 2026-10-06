import React, { useState } from 'react';
import { X, Upload, FileText, CheckCircle2, AlertCircle } from 'lucide-react';
import { Lesson } from '../types/dictation';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../utils/srtParser';

interface CustomVideoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLoadCustomLesson: (lesson: Lesson) => void;
}

const SAMPLE_SRT = `1
00:00:01,000 --> 00:00:04,500
Welcome to this listening comprehension dictation session.

2
00:00:05,200 --> 00:00:09,000
Listening closely helps you understand natural cadence and spoken reductions.

3
00:00:09,800 --> 00:00:14,200
Try to transcribe each phrase with accuracy and repeat when necessary.`;

export const CustomVideoModal: React.FC<CustomVideoModalProps> = ({
  isOpen,
  onClose,
  onLoadCustomLesson,
}) => {
  const [videoUrl, setVideoUrl] = useState<string>(
    'https://static-sg2.ororo.tv/uploads/video/file/87023/the.gentlemen.2024.s01e01.1080p.web.h264-nhtfs_EZTVx.to__1709811794.smil/playlist.m3u8?nimblesessionid=12862401&wmsAuthSign=aWQ9MjMwMjI3NisxMmM3OTJlNzcxMTc2M2I0NmQyOGUzZGNhMGMzZjhiOCt2aWRlbys4NzAyMyZzZXJ2ZXJfdGltZT05LzIzLzIwMjYgMzo1MDozNiBQTSZoYXNoX3ZhbHVlPXJPODdaeHJYNnl6Rk8rMFhjYi93UUE9PSZ2YWxpZG1pbnV0ZXM9MTkyMCZzdHJtX2xlbj05Nw%3D%3D'
  );
  const [localVideoFileName, setLocalVideoFileName] = useState<string | null>(null);
  const [title, setTitle] = useState<string>('The Gentlemen - S01E01');
  const [subtitleText, setSubtitleText] = useState<string>(SAMPLE_SRT);
  const [formatType, setFormatType] = useState<'srt' | 'vtt'>('srt');
  const [mergeShortSentences, setMergeShortSentences] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [subtitleFileName, setSubtitleFileName] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFiles = (files: FileList | File[]) => {
    Array.from(files).forEach((file) => {
      const name = file.name.toLowerCase();
      if (name.endsWith('.mp4') || name.endsWith('.webm') || name.endsWith('.mkv') || name.endsWith('.mov')) {
        const objectUrl = URL.createObjectURL(file);
        setVideoUrl(objectUrl);
        setLocalVideoFileName(file.name);
        setTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' '));
      } else if (name.endsWith('.srt') || name.endsWith('.vtt') || name.endsWith('.txt')) {
        setSubtitleFileName(file.name);
        const reader = new FileReader();
        reader.onload = (event) => {
          const content = event.target?.result as string;
          setSubtitleText(content);
          setFormatType(name.endsWith('.vtt') ? 'vtt' : 'srt');
        };
        reader.readAsText(file);
      }
    });
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  };

  const handleVideoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) handleFiles(e.target.files);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) handleFiles(e.target.files);
  };

  const handleParseAndLoad = () => {
    setErrorMsg(null);
    try {
      if (!videoUrl.trim()) {
        setErrorMsg('Please specify a video URL.');
        return;
      }
      if (!subtitleText.trim()) {
        setErrorMsg('Please paste or upload subtitle text in SRT or VTT format.');
        return;
      }

      const cues = formatType === 'vtt' ? parseVTT(subtitleText) : parseSRT(subtitleText);
      if (cues.length === 0) {
        setErrorMsg('No valid timestamped cues were found. Please check your SRT/VTT formatting.');
        return;
      }

      const segments = processCuesIntoDictationSegments(cues, { mergeShortSentences });
      if (segments.length === 0) {
        setErrorMsg('Could not produce dictation segments from the cues.');
        return;
      }

      const customLesson: Lesson = {
        id: `custom-${Date.now()}`,
        title: title.trim() || 'Custom Video Practice',
        speaker: 'Custom Speaker',
        difficulty: 'Intermediate',
        accent: 'Standard',
        category: 'Conversation',
        durationSeconds: Math.ceil(segments[segments.length - 1].endTime),
        videoUrl: videoUrl.trim(),
        description: 'User-imported video and synchronized subtitle cues.',
        segments,
      };

      onLoadCustomLesson(customLesson);
      onClose();
    } catch (err: any) {
      setErrorMsg(`Parsing error: ${err?.message || 'Check timestamp syntax'}`);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/60 backdrop-blur-xs">
      <div className="bg-white rounded-xl shadow-2xl border border-stone-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-stone-100 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-stone-900 font-serif">Import Video & Subtitles</h2>
            <p className="text-xs text-stone-500 mt-0.5">Bring any video (MP4/WebM) and timed SRT/VTT file</p>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-md transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-6 overflow-y-auto space-y-4">
          {/* Quick Dual Dropzone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`border-2 border-dashed rounded-xl p-5 text-center transition-all ${
              isDragging
                ? 'border-amber-500 bg-amber-50/80 scale-[1.01]'
                : 'border-stone-300 bg-stone-50/70 hover:bg-stone-50 hover:border-stone-400'
            }`}
          >
            <div className="w-10 h-10 mx-auto rounded-full bg-stone-200/80 text-stone-700 flex items-center justify-center mb-2">
              <Upload className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-stone-800">
              Drag & Drop your downloaded Video + Subtitles here
            </div>
            <p className="text-xs text-stone-500 mt-1 max-w-sm mx-auto">
              Drop both your downloaded episode (e.g. <span className="font-mono">.mp4</span>) and subtitle (<span className="font-mono">.srt</span> / <span className="font-mono">.vtt</span>) together
            </p>

            {(localVideoFileName || subtitleFileName) && (
              <div className="mt-3 pt-3 border-t border-stone-200 flex flex-wrap items-center justify-center gap-2 text-xs">
                {localVideoFileName && (
                  <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Video: {localVideoFileName}
                  </span>
                )}
                {subtitleFileName && (
                  <span className="px-2.5 py-1 bg-amber-100 text-amber-900 rounded font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-amber-700" />
                    Subtitles: {subtitleFileName}
                  </span>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-700 font-mono mb-1.5">
              Lesson Title
            </label>
            <input
              type="text"
              value={title ?? ''}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. TED Talk on Language Acquisition"
              className="w-full text-sm px-3 py-2 bg-stone-50 border border-stone-300 rounded-md focus:ring-1 focus:ring-stone-800 focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-stone-700 font-mono">
                Video Source (Direct URL or Local Video File)
              </label>

              <label className="cursor-pointer inline-flex items-center gap-1 text-xs text-stone-700 bg-stone-100 hover:bg-stone-200 px-2.5 py-1 rounded transition-colors font-medium border border-stone-200">
                <Upload className="w-3.5 h-3.5" />
                <span>Select Local Video (.mp4 / .webm)</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/ogg,video/quicktime"
                  onChange={handleVideoFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            {localVideoFileName ? (
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center justify-between font-mono">
                <span>Loaded file: {localVideoFileName}</span>
                <button
                  onClick={() => {
                    setLocalVideoFileName(null);
                    setVideoUrl('https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4');
                  }}
                  className="text-stone-500 hover:text-stone-900 underline font-sans text-xs"
                >
                  Reset URL
                </button>
              </div>
            ) : (
              <input
                type="url"
                value={videoUrl ?? ''}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://example.com/clip.mp4"
                className="w-full text-sm font-mono px-3 py-2 bg-stone-50 border border-stone-300 rounded-md focus:ring-1 focus:ring-stone-800 focus:outline-none"
              />
            )}
            <p className="text-xs text-stone-500 mt-1">
              Select a video file downloaded from Ororo or your computer, or paste a public MP4 link.
            </p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-stone-700 font-mono">
                Subtitles Track (SRT or WebVTT)
              </label>

              <div className="flex items-center gap-2">
                <label className="cursor-pointer inline-flex items-center gap-1 text-xs text-stone-700 bg-stone-100 hover:bg-stone-200 px-2 py-1 rounded transition-colors">
                  <Upload className="w-3 h-3" />
                  <span>Upload File</span>
                  <input
                    type="file"
                    accept=".srt,.vtt,.txt"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                <div className="flex bg-stone-100 rounded p-0.5 text-xs">
                  <button
                    onClick={() => setFormatType('srt')}
                    className={`px-2 py-0.5 rounded ${formatType === 'srt' ? 'bg-white shadow-xs font-semibold text-stone-900' : 'text-stone-500'}`}
                  >
                    SRT
                  </button>
                  <button
                    onClick={() => setFormatType('vtt')}
                    className={`px-2 py-0.5 rounded ${formatType === 'vtt' ? 'bg-white shadow-xs font-semibold text-stone-900' : 'text-stone-500'}`}
                  >
                    VTT
                  </button>
                </div>
              </div>
            </div>

            <textarea
              value={subtitleText ?? ''}
              onChange={(e) => setSubtitleText(e.target.value)}
              rows={8}
              placeholder={`1\n00:00:01,000 --> 00:00:04,500\nSubtitle text goes here...`}
              className="w-full font-mono text-xs p-3 bg-stone-50 border border-stone-300 rounded-md focus:ring-1 focus:ring-stone-800 focus:outline-none leading-relaxed"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="mergeCheck"
              checked={Boolean(mergeShortSentences)}
              onChange={(e) => setMergeShortSentences(e.target.checked)}
              className="rounded border-stone-300 text-stone-900 focus:ring-stone-800"
            />
            <label htmlFor="mergeCheck" className="text-xs text-stone-700 cursor-pointer">
              Intelligently merge multi-line phrase fragments into complete sentences
            </label>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-stone-50 border-t border-stone-100 flex items-center justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-stone-600 hover:text-stone-900 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleParseAndLoad}
            className="px-4 py-2 text-xs font-medium text-white bg-stone-900 hover:bg-stone-800 rounded-lg shadow-xs transition-colors"
          >
            Load Lesson & Start Practice
          </button>
        </div>
      </div>
    </div>
  );
};
