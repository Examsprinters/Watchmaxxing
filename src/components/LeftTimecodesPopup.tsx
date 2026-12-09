import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Clock, Trash2, X, Pin } from 'lucide-react';

export interface VideoChapterItem {
  id: string;
  seconds: number;
  timeLabel: string;
  title: string;
}

interface LeftTimecodesPopupProps {
  videoKey: string;
  currentTime: number;
  onSeekToTime: (seconds: number, title?: string) => void;
  fullscreenContainer?: HTMLElement | null;
  isFullscreen?: boolean;
}

const STORAGE_KEY = 'dictalearn_video_chapters_v1';

function formatSecondsToLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  }
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function parseTimestampToSeconds(ts: string): number | null {
  const parts = ts.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return null;
}

/**
 * Parses pasted lines (or inline multi-timestamp strings) into clickable chapter items.
 * Handles formats like:
 * - "0:00 Intro"
 * - "01:24 - Main topic"
 * - "[12:05] Summary"
 * - "1. 03:15 - 04:20 Dialogue"
 * - "Part 2 — 05:30"
 */
export function parseTimecodeLines(rawText: string): VideoChapterItem[] {
  if (!rawText || !rawText.trim()) return [];

  // Normalize line breaks; only split inline multiple timestamps if a single line contains 2+ non-range timestamps
  const rawLines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const lines: string[] = [];
  for (const rl of rawLines) {
    const nonRangeCleared = rl.replace(
      /(\d{1,2}:\d{2}(?::\d{2})?)\s*(?:[-–—~]+|to)\s*(\d{1,2}:\d{2}(?::\d{2})?)/gi,
      '$1'
    );
    const matches = nonRangeCleared.match(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g) || [];
    if (matches.length >= 2) {
      const split = rl.replace(
        /([A-Za-z\u0400-\u04FF0-9)\]"'])\s+(?=(?:\[|\()?\d{1,2}:\d{2}(?::\d{2})?(?:\]|\))?(?:\s|$))/g,
        '$1\n'
      );
      lines.push(...split.split('\n'));
    } else {
      lines.push(rl);
    }
  }

  const items: VideoChapterItem[] = [];
  const tsPattern = /(?:\[|\()?\b(\d{1,2}:\d{2}(?::\d{2})?)(?:\.\d+)?\b(?:\]|\))?/;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = line.match(tsPattern);
    if (!match || match.index === undefined) continue;

    const rawTs = match[1];
    const seconds = parseTimestampToSeconds(rawTs);
    if (seconds === null) continue;

    const beforeTs = line.slice(0, match.index).trim();
    let afterTs = line.slice(match.index + match[0].length).trim();

    // If it's a time range like "01:20 - 02:45 Title", strip the end timestamp of the range
    afterTs = afterTs.replace(/^(?:[-–—~]+|to)\s*(?:\[|\()?\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?(?:\]|\))?\s*/i, '');

    // Clean leading/trailing separators from beforeTs and afterTs
    const cleanedBefore = beforeTs
      .replace(/^(?:[-•*#]+|\d+[.)])\s*/, '')
      .replace(/[-–—:|•\s]+$/, '')
      .trim();

    const cleanedAfter = afterTs
      .replace(/^[-–—:|•.)\]\s]+/, '')
      .trim();

    const title = cleanedAfter || cleanedBefore || `Jump to ${formatSecondsToLabel(seconds)}`;

    items.push({
      id: `ch-${Date.now()}-${items.length}-${Math.random().toString(36).slice(2, 6)}`,
      seconds,
      timeLabel: formatSecondsToLabel(seconds),
      title,
    });
  }

  return items;
}

function loadSavedChapters(videoKey: string): VideoChapterItem[] {
  if (!videoKey || typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, VideoChapterItem[]>;
    return Array.isArray(map[videoKey]) ? map[videoKey] : [];
  } catch {
    return [];
  }
}

function saveChaptersForVideo(videoKey: string, items: VideoChapterItem[]) {
  if (!videoKey || typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const map: Record<string, VideoChapterItem[]> = raw ? JSON.parse(raw) : {};
    if (items.length === 0) {
      delete map[videoKey];
    } else {
      map[videoKey] = items;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

export const LeftTimecodesPopup: React.FC<LeftTimecodesPopupProps> = ({
  videoKey,
  currentTime,
  onSeekToTime,
  fullscreenContainer,
  isFullscreen = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [chapters, setChapters] = useState<VideoChapterItem[]>(() => loadSavedChapters(videoKey));
  const [draftText, setDraftText] = useState('');

  const panelRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Reload chapters whenever the video changes
  useEffect(() => {
    setChapters(loadSavedChapters(videoKey));
    setDraftText('');
  }, [videoKey]);

  const updateChapters = useCallback(
    (updater: (prev: VideoChapterItem[]) => VideoChapterItem[]) => {
      setChapters((prev) => {
        const next = updater(prev);
        saveChaptersForVideo(videoKey, next);
        return next;
      });
    },
    [videoKey]
  );

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const openPopup = useCallback(() => {
    clearCloseTimer();
    setIsOpen(true);
  }, [clearCloseTimer]);

  const scheduleClosePopup = useCallback(() => {
    if (isPinned) return;
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      if (textareaRef.current && document.activeElement === textareaRef.current) {
        textareaRef.current.blur();
      }
      setIsOpen(false);
    }, 260);
  }, [isPinned, clearCloseTimer]);

  // Open when mouse touches the left edge of the screen
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (e.clientX <= 16) {
        openPopup();
      }
    };
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      clearCloseTimer();
    };
  }, [openPopup, clearCloseTimer]);

  // Auto-focus the text box when opened empty so the user can Cmd+V immediately
  useEffect(() => {
    if (isOpen && chapters.length === 0) {
      const t = setTimeout(() => {
        const active = document.activeElement;
        const isTypingDictation =
          active &&
          (active.getAttribute('data-word-input') === 'true' || active.id === 'normal-dictation-input');
        if (!isTypingDictation) {
          textareaRef.current?.focus({ preventScroll: true });
        }
      }, 60);
      return () => clearTimeout(t);
    }
  }, [isOpen, chapters.length]);

  // Determine currently active chapter by currentTime
  const activeChapterId = useMemo(() => {
    if (chapters.length === 0) return null;
    let best: VideoChapterItem | null = null;
    for (const ch of chapters) {
      if (ch.seconds <= currentTime + 0.4) {
        if (!best || ch.seconds >= best.seconds) {
          best = ch;
        }
      }
    }
    return best ? best.id : null;
  }, [chapters, currentTime]);

  const handleCommitText = useCallback(
    (text: string): boolean => {
      const parsed = parseTimecodeLines(text);
      if (parsed.length === 0) return false;
      updateChapters((prev) => [...prev, ...parsed]);
      return true;
    },
    [updateChapters]
  );

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = e.clipboardData?.getData('text') || '';
    if (!pasted.trim()) return;
    const combined = draftText.trim() ? `${draftText}\n${pasted}` : pasted;
    if (handleCommitText(combined)) {
      e.preventDefault();
      setDraftText('');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      textareaRef.current?.blur();
      if (!isPinned) setIsOpen(false);
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (draftText.trim() && handleCommitText(draftText)) {
        e.preventDefault();
        setDraftText('');
      }
    }
  };

  const handleRemoveChapter = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    updateChapters((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearAll = (e: React.MouseEvent) => {
    e.stopPropagation();
    updateChapters(() => []);
    setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 30);
  };

  if (typeof document === 'undefined') return null;

  const portalTarget =
    isFullscreen && fullscreenContainer ? fullscreenContainer : document.body;

  const hasChapters = chapters.length > 0;

  return createPortal(
    <>
      {/* Left-edge invisible hover sensor + subtle pill handle */}
      <div
        onMouseEnter={openPopup}
        onClick={(e) => {
          e.stopPropagation();
          openPopup();
        }}
        className={`fixed left-0 top-0 bottom-0 w-4 z-[70] flex items-center transition-opacity duration-200 ${
          isOpen ? 'pointer-events-none opacity-0' : 'opacity-100 cursor-pointer'
        }`}
        title="Timecodes"
      >
        <div
          className={`w-1.5 rounded-r-full transition-all duration-200 ${
            hasChapters
              ? 'h-20 bg-sky-400/45 hover:bg-sky-400/80 hover:w-2 shadow-[0_0_12px_rgba(56,189,248,0.45)]'
              : 'h-14 bg-white/15 hover:bg-white/35 hover:w-2'
          }`}
        />
      </div>

      {/* Sliding Left Popup Window */}
      <div
        ref={panelRef}
        onMouseEnter={openPopup}
        onMouseLeave={scheduleClosePopup}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className={`fixed left-3 top-1/2 -translate-y-1/2 z-[75] w-72 sm:w-80 max-h-[80vh] flex flex-col rounded-2xl bg-zinc-950/88 backdrop-blur-2xl border border-white/15 shadow-[0_20px_60px_rgba(0,0,0,0.65)] text-white select-none transition-all duration-200 ease-out ${
          isOpen
            ? 'translate-x-0 opacity-100 pointer-events-auto'
            : '-translate-x-[calc(100%+20px)] opacity-0 pointer-events-none'
        }`}
      >
        {/* Compact Header */}
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span className="text-xs font-semibold tracking-tight text-white/90 truncate">
              Timecodes
            </span>
            {hasChapters && (
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-white/10 text-white/60">
                {chapters.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {hasChapters && (
              <button
                type="button"
                onClick={handleClearAll}
                className="p-1.5 rounded-lg text-white/45 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                title="Clear all timecodes"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsPinned((p) => !p)}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isPinned
                  ? 'text-sky-300 bg-sky-500/20'
                  : 'text-white/45 hover:text-white/85 hover:bg-white/10'
              }`}
              title={isPinned ? 'Unpin window' : 'Keep window open'}
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPinned(false);
                setIsOpen(false);
              }}
              className="p-1.5 rounded-lg text-white/45 hover:text-white/85 hover:bg-white/10 transition-colors cursor-pointer"
              title="Hide"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Clickable Timecode Buttons List */}
        {hasChapters && (
          <div className="flex-1 overflow-y-auto p-2 space-y-1 min-h-0">
            {chapters.map((ch) => {
              const isActive = ch.id === activeChapterId;
              return (
                <div
                  key={ch.id}
                  onClick={() => onSeekToTime(ch.seconds, ch.title)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSeekToTime(ch.seconds, ch.title);
                    }
                  }}
                  className={`group/item w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left transition-all cursor-pointer border ${
                    isActive
                      ? 'bg-sky-500/20 border-sky-400/40 text-white shadow-xs'
                      : 'bg-white/[0.04] hover:bg-white/[0.10] border-white/[0.06] hover:border-white/15 text-white/85'
                  }`}
                >
                  <span
                    className={`px-2 py-0.5 rounded-lg font-mono text-[11px] font-semibold shrink-0 transition-colors ${
                      isActive
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-black/45 text-sky-300 group-hover/item:bg-sky-500/25 group-hover/item:text-sky-200'
                    }`}
                  >
                    {ch.timeLabel}
                  </span>
                  <span className="flex-1 text-xs font-medium leading-snug line-clamp-2 break-words">
                    {ch.title}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleRemoveChapter(ch.id, e)}
                    className="opacity-0 group-hover/item:opacity-100 p-1 rounded-md text-white/35 hover:text-rose-300 hover:bg-rose-500/15 transition-all shrink-0 cursor-pointer"
                    title="Remove"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Paste / Input Box (full text box when empty, compact box at the bottom when buttons exist) */}
        <div className={hasChapters ? 'p-2 pt-1.5 border-t border-white/10 shrink-0' : 'p-2.5'}>
          <div className="relative">
            <textarea
              ref={textareaRef}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={handleKeyDown}
              rows={hasChapters ? 2 : 5}
              placeholder={
                hasChapters
                  ? 'Paste more timecodes here...'
                  : 'Paste timecodes & titles...\n0:00 Intro\n1:24 First topic\n3:50 Summary'
              }
              className="w-full rounded-xl bg-white/[0.06] hover:bg-white/[0.08] focus:bg-white/[0.10] border border-white/10 focus:border-sky-400/50 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none resize-none leading-relaxed font-sans transition-colors"
            />
            {draftText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (handleCommitText(draftText)) {
                    setDraftText('');
                  }
                }}
                className="absolute right-2 bottom-2 px-2 py-0.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 text-[10px] font-bold transition-colors cursor-pointer shadow-sm"
              >
                Add ↵
              </button>
            )}
          </div>
        </div>
      </div>
    </>,
    portalTarget
  );
};
