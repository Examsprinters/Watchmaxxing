/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { CURATED_LESSONS, SERIES_COLLECTION } from './data/lessons';
import { 
  Lesson, 
  DictationSettings, 
  SegmentEvaluation, 
  Series,
  DictationSegment,
  SubtitleCue
} from './types/dictation';
import { OroroNavbar } from './components/OroroNavbar';
import { ShowsCatalog } from './components/ShowsCatalog';
import { LiquidGlassShowView } from './components/LiquidGlassShowView';
import { Header } from './components/Header';
import { VideoPlayer } from './components/VideoPlayer';
import { CustomVideoModal } from './components/CustomVideoModal';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SummaryModal } from './components/SummaryModal';
import { AddSeriesModal } from './components/AddSeriesModal';
import { AddEpisodeModal } from './components/AddEpisodeModal';
import { EditEpisodeModal } from './components/EditEpisodeModal';
import { ConfirmDeleteModal } from './components/ConfirmDeleteModal';
import { AddVideoChoiceModal } from './components/AddVideoChoiceModal';
import { AddYouTubeModal } from './components/AddYouTubeModal';
import { SetupEpisodeMediaModal } from './components/SetupEpisodeMediaModal';
import { WhisperTranscribeModal } from './components/WhisperTranscribeModal';
import { 
  UploadCloud,
  Play,
  Check
} from 'lucide-react';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from './utils/srtParser';

const DEFAULT_SETTINGS: DictationSettings = {
  playbackSpeed: 1.0,
  difficultyMode: 'easy',
  autoReplayOnWrong: false,
  replayAfterCorrect: true,
  skipCompletedOnRewind: true,
  strictPunctuation: false,
  strictCapitalization: false,
  autoAdvanceOnSuccess: true,
  playbackLoopCount: 1,
};

// Helper to sanitize YouTube titles from fallback placeholders
function cleanYouTubeTitle(rawTitle: string, videoId?: string): string {
  if (!rawTitle) {
    return videoId === 'SAkAf-Xloho' ? 'Modern Family | The Best Advice from Phil Dunphy' : 'YouTube видео';
  }
  if (videoId === 'SAkAf-Xloho' || rawTitle.includes('SAkAf-Xloho')) {
    return 'Modern Family | The Best Advice from Phil Dunphy';
  }
  const cleaned = rawTitle
    .replace(/^[oO]?uTube [Vv]ideo \([a-zA-Z0-9_-]+\)$/i, '')
    .replace(/^YouTube [Vv]ideo \([a-zA-Z0-9_-]+\)$/i, '')
    .trim();
  return cleaned || 'YouTube видео';
}

export default function App() {
  // Navigation tabs: 'shows' (Ororo catalog view) | 'movies' | 'player' (VideoPlayer dictation)
  const [activeTab, setActiveTab] = useState<'shows' | 'movies' | 'player'>('shows');
  
  // Custom series collection stored in localStorage + curated + overrides
  const [seriesList, setSeriesList] = useState<Series[]>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_custom_series_v1');
      const custom = saved ? (JSON.parse(saved) as Series[]) : [];
      const deletedIds = JSON.parse(localStorage.getItem('dictalearn_deleted_series') || '[]');
      const epOverrides = JSON.parse(localStorage.getItem('dictalearn_episode_overrides') || '{}');
      const seriesOverrides = JSON.parse(localStorage.getItem('dictalearn_series_overrides') || '{}');
      const addedEpisodes = JSON.parse(localStorage.getItem('dictalearn_added_episodes') || '{}');

      const merged = [...SERIES_COLLECTION, ...custom]
        .filter(s => !deletedIds.includes(s.id))
        .map(s => {
        const sOver = seriesOverrides[s.id];
        const extraEpisodes: Lesson[] = (!s.id.startsWith('series-custom-') && addedEpisodes[s.id]) ? addedEpisodes[s.id] : [];
        const allEpisodes = [...s.episodes, ...extraEpisodes];

        const rawSeriesTitle = sOver?.title || s.title;
        const firstYtId = allEpisodes.find(e => e.youtubeId)?.youtubeId;
        const cleanTitle = cleanYouTubeTitle(rawSeriesTitle, firstYtId);

        const isYt = s.id.startsWith('series-yt-') || 
                     s.posterBadge?.toLowerCase().includes('youtube') || 
                     s.country === 'YouTube' ||
                     allEpisodes.some(e => e.isYouTube || !!e.youtubeId);

        return {
          ...s,
          title: cleanTitle,
          posterUrl: sOver?.posterUrl || s.posterUrl,
          year: sOver?.year !== undefined ? sOver.year : s.year,
          rating: isYt || sOver?.rating === 'YT' || s.rating === 'YT' ? '—' : (sOver?.rating || s.rating),
          genres: isYt ? [] : (sOver?.genres || s.genres || []).filter((g: string) => g.toLowerCase() !== 'youtube video'),
          level: isYt ? '' : (s.level === 'Любой' ? '' : s.level),
          description: isYt ? '' : (sOver?.description || s.description),
          creator: isYt ? 'YouTube' : (sOver?.creator || s.creator),
          country: isYt ? 'YouTube' : (sOver?.country || s.country),
          originalTitle: isYt ? 'youtube video' : (sOver?.originalTitle || s.originalTitle),
          posterBadge: isYt ? 'youtube video' : s.posterBadge,
          totalEpisodes: allEpisodes.length,
          episodes: allEpisodes.map(ep => {
            const epOver = epOverrides[ep.id];
            const rawEpTitle = epOver?.title || ep.title;
            return {
              ...ep,
              videoUrl: epOver?.videoUrl || ep.videoUrl,
              title: cleanYouTubeTitle(rawEpTitle, ep.youtubeId),
              thumbnailUrl: epOver?.thumbnailUrl || ep.thumbnailUrl,
            };
          })
        };
      });

      return merged;
    } catch {}
    return SERIES_COLLECTION;
  });

  // Selected series for show detail view (null = main catalog page)
  const [selectedSeries, setSelectedSeries] = useState<Series | null>(null);

  // Active playing lesson
  const [currentLesson, setCurrentLesson] = useState<Lesson | null>(null);
  const [activeSegmentIndex, setActiveSegmentIndex] = useState<number>(0);
  const [evaluations, setEvaluations] = useState<Record<string, SegmentEvaluation>>({});
  
  // Persistent user lessons progress: completedCount, totalCount, lastSegmentIndex
  const [userLessonsProgress, setUserLessonsProgress] = useState<Record<string, { completedCount: number; totalCount: number; lastSegmentIndex?: number }>>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_progress_v2');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('dictalearn_progress_v2', JSON.stringify(userLessonsProgress));
    } catch (e) {
      // ignore
    }
  }, [userLessonsProgress]);

  const [settings, setSettings] = useState<DictationSettings>(() => {
    try {
      const saved = localStorage.getItem('dictalearn_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        // If speed in localStorage was 0.75 from previous legacy default, reset to 1.0 (original)
        const speed = (parsed.playbackSpeed === 0.75 && !parsed.isExplicitSpeedSelected) 
          ? 1.0 
          : (typeof parsed.playbackSpeed === 'number' && parsed.playbackSpeed > 0 ? parsed.playbackSpeed : 1.0);
        return {
          ...DEFAULT_SETTINGS,
          ...parsed,
          playbackSpeed: speed,
        };
      }
    } catch {}
    return DEFAULT_SETTINGS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('dictalearn_settings', JSON.stringify(settings));
    } catch {}
  }, [settings]);
  
  // Replay stats counter for active segment
  const [replaysUsed, setReplaysUsed] = useState<number>(0);

  // Modals
  const [isAddVideoChoiceOpen, setIsAddVideoChoiceOpen] = useState<boolean>(false);
  const [isAddYouTubeOpen, setIsAddYouTubeOpen] = useState<boolean>(false);
  const [isWhisperModalOpen, setIsWhisperModalOpen] = useState<boolean>(false);
  const [whisperTargetFile, setWhisperTargetFile] = useState<File | null>(null);
  const [currentLocalVideoFile, setCurrentLocalVideoFile] = useState<File | null>(null);
  const [isAddSeriesOpen, setIsAddSeriesOpen] = useState<boolean>(false);
  const [addEpisodeData, setAddEpisodeData] = useState<{ series: Series; targetSeason?: number } | null>(null);
  const [editingEpisodeState, setEditingEpisodeState] = useState<{ episode: Lesson; series: Series } | null>(null);
  const [episodeToSetup, setEpisodeToSetup] = useState<{ episode: Lesson; series: Series | null } | null>(null);
  const [isCustomModalOpen, setIsCustomModalOpen] = useState<boolean>(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [isSummaryOpen, setIsSummaryOpen] = useState<boolean>(false);
  const [isWindowDragging, setIsWindowDragging] = useState<boolean>(false);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Auto-dismiss toast notification
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 3500);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Edit and save existing episode (e.g. video URL or title)
  const handleSaveEpisode = (updatedEpisode: Lesson) => {
    setSeriesList(prev => {
      const next = prev.map(s => {
        if (s.id === updatedEpisode.seriesId || s.episodes.some(e => e.id === updatedEpisode.id)) {
          return {
            ...s,
            episodes: s.episodes.map(e => e.id === updatedEpisode.id ? updatedEpisode : e)
          };
        }
        return s;
      });

      try {
        const customOnly = next.filter(s => s.id.startsWith('series-custom-'));
        localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));

        const epOverrides = JSON.parse(localStorage.getItem('dictalearn_episode_overrides') || '{}');
        epOverrides[updatedEpisode.id] = { 
          videoUrl: updatedEpisode.videoUrl, 
          title: updatedEpisode.title,
          seasonNumber: updatedEpisode.seasonNumber,
          episodeNumber: updatedEpisode.episodeNumber
        };
        localStorage.setItem('dictalearn_episode_overrides', JSON.stringify(epOverrides));
      } catch {}

      return next;
    });

    if (currentLesson && currentLesson.id === updatedEpisode.id) {
      setCurrentLesson(updatedEpisode);
    }

    if (selectedSeries && selectedSeries.episodes.some(e => e.id === updatedEpisode.id)) {
      setSelectedSeries(prev => prev ? {
        ...prev,
        episodes: prev.episodes.map(e => e.id === updatedEpisode.id ? updatedEpisode : e)
      } : null);
    }
  };

  // Edit and save existing series (title, poster, and metadata)
  const handleSaveSeries = (updatedSeries: Series) => {
    setSeriesList(prev => {
      const next = prev.map(s => s.id === updatedSeries.id ? updatedSeries : s);
      try {
        const customOnly = next.filter(s => s.id.startsWith('series-custom-'));
        localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));

        const seriesOverrides = JSON.parse(localStorage.getItem('dictalearn_series_overrides') || '{}');
        seriesOverrides[updatedSeries.id] = { 
          title: updatedSeries.title, 
          originalTitle: updatedSeries.originalTitle,
          posterUrl: updatedSeries.posterUrl,
          year: updatedSeries.year,
          rating: updatedSeries.rating,
          genres: updatedSeries.genres,
          description: updatedSeries.description,
          creator: updatedSeries.creator,
          country: updatedSeries.country,
        };
        localStorage.setItem('dictalearn_series_overrides', JSON.stringify(seriesOverrides));
      } catch {}
      return next;
    });
    setSelectedSeries(updatedSeries);

    // If current playing lesson belongs to this series, update seriesTitle & thumbnailUrl
    setCurrentLesson(prev => {
      if (!prev) return null;
      if (prev.seriesId === updatedSeries.id) {
        return {
          ...prev,
          seriesTitle: updatedSeries.title,
          thumbnailUrl: updatedSeries.posterUrl || prev.thumbnailUrl,
        };
      }
      return prev;
    });
  };

  // Add custom series to library
  const handleAddSeries = (newSeries: Series) => {
    setSeriesList(prev => {
      const updated = [...prev, newSeries];
      const customOnly = updated.filter(s => s.id.startsWith('series-custom-'));
      try {
        localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));
      } catch {}
      return updated;
    });

    // Auto-select this series
    setSelectedSeries(newSeries);
    if (newSeries.episodes.length > 0) {
      handleSelectLesson(newSeries.episodes[0]);
    }
  };

  // Add new episode to an existing series
  const handleAddEpisodeToSeries = (seriesId: string, newEpisode: Lesson) => {
    setSeriesList(prev => {
      const updated = prev.map(s => {
        if (s.id === seriesId) {
          const newEpisodes = [...s.episodes, newEpisode];
          const allSeasons = Array.from(new Set(newEpisodes.map(e => e.seasonNumber || 1)));
          const totalSeasons = Math.max(s.totalSeasons || 1, ...allSeasons);
          const badge = totalSeasons > 1
            ? `${totalSeasons} ${totalSeasons < 5 ? 'сезона' : 'сезонов'} · ${newEpisodes.length} ${newEpisodes.length === 1 ? 'серия' : newEpisodes.length < 5 ? 'серии' : 'серий'}`
            : `Сезон 1 · ${newEpisodes.length} ${newEpisodes.length === 1 ? 'серия' : newEpisodes.length < 5 ? 'серии' : 'серий'}`;

          return {
            ...s,
            totalEpisodes: newEpisodes.length,
            totalSeasons,
            posterBadge: badge,
            episodes: newEpisodes,
          };
        }
        return s;
      });

      try {
        const customOnly = updated.filter(s => s.id.startsWith('series-custom-'));
        localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));

        // Also save in episode_additions for default curated series if applicable
        const additions = JSON.parse(localStorage.getItem('dictalearn_added_episodes') || '{}');
        if (!additions[seriesId]) {
          additions[seriesId] = [];
        }
        additions[seriesId].push(newEpisode);
        localStorage.setItem('dictalearn_added_episodes', JSON.stringify(additions));
      } catch {}

      return updated;
    });

    setSelectedSeries(prev => {
      if (prev && prev.id === seriesId) {
        const newEpisodes = [...prev.episodes, newEpisode];
        const allSeasons = Array.from(new Set(newEpisodes.map(e => e.seasonNumber || 1)));
        const totalSeasons = Math.max(prev.totalSeasons || 1, ...allSeasons);
        const badge = totalSeasons > 1
          ? `${totalSeasons} ${totalSeasons < 5 ? 'сезона' : 'сезонов'} · ${newEpisodes.length} ${newEpisodes.length === 1 ? 'серия' : newEpisodes.length < 5 ? 'серии' : 'серий'}`
          : `Сезон 1 · ${newEpisodes.length} ${newEpisodes.length === 1 ? 'серия' : newEpisodes.length < 5 ? 'серии' : 'серий'}`;

        return {
          ...prev,
          totalEpisodes: newEpisodes.length,
          totalSeasons,
          posterBadge: badge,
          episodes: newEpisodes,
        };
      }
      return prev;
    });

    // Automatically navigate to the newly added episode
    handleSelectLesson(newEpisode);
  };

  // Delete series state and handlers
  const [seriesToDelete, setSeriesToDelete] = useState<Series | null>(null);

  const handleDeleteSeries = (series: Series) => {
    setSeriesToDelete(series);
  };

  const handleConfirmDeleteSeries = () => {
    if (!seriesToDelete) return;
    const seriesId = seriesToDelete.id;

    setSeriesList(prev => {
      const next = prev.filter(s => s.id !== seriesId);
      try {
        const saved = localStorage.getItem('dictalearn_custom_series_v1');
        if (saved) {
          const custom = (JSON.parse(saved) as Series[]).filter(s => s.id !== seriesId);
          localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(custom));
        }
        const deleted = JSON.parse(localStorage.getItem('dictalearn_deleted_series') || '[]');
        if (!deleted.includes(seriesId)) {
          deleted.push(seriesId);
          localStorage.setItem('dictalearn_deleted_series', JSON.stringify(deleted));
        }
      } catch {}
      return next;
    });

    if (selectedSeries?.id === seriesId) {
      setSelectedSeries(null);
    }

    setSeriesToDelete(null);
  };

  const handleResetDefaultSeries = () => {
    try {
      localStorage.removeItem('dictalearn_deleted_series');
      localStorage.removeItem('dictalearn_series_overrides');
      localStorage.removeItem('dictalearn_episode_overrides');
    } catch {}
    setSeriesList(SERIES_COLLECTION);
    setSelectedSeries(SERIES_COLLECTION[0] || null);
  };

  // Open local video files (+ optional subtitle files or predefined Whisper segments) from PC directly
  const handleOpenLocalVideoFiles = useCallback(async (
    videoFile: File, 
    subtitleFile?: File, 
    ruSubtitleFile?: File,
    predefinedSegments?: DictationSegment[]
  ) => {
    let segments: DictationSegment[] = predefinedSegments || [];
    let russianSegments: DictationSegment[] = [];

    if (segments.length === 0 && subtitleFile) {
      try {
        const text = await subtitleFile.text();
        const cues = (subtitleFile.name.toLowerCase().endsWith('.vtt')) ? parseVTT(text) : parseSRT(text);
        segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: true });
      } catch (err) {
        console.warn('Could not parse subtitles:', err);
      }
    }

    if (ruSubtitleFile) {
      try {
        const textRu = await ruSubtitleFile.text();
        const cuesRu = (ruSubtitleFile.name.toLowerCase().endsWith('.vtt')) ? parseVTT(textRu) : parseSRT(textRu);
        russianSegments = processCuesIntoDictationSegments(cuesRu, { mergeShortSentences: true });
      } catch (err) {
        console.warn('Could not parse RU subtitles:', err);
      }
    }

    const videoUrl = URL.createObjectURL(videoFile);
    setCurrentLocalVideoFile(videoFile);
    const title = videoFile.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');

    const newLesson: Lesson = {
      id: `local-${Date.now()}`,
      title: title || 'Локальное видео',
      speaker: 'Original Audio',
      difficulty: 'Intermediate',
      accent: 'Natural',
      category: 'Conversation',
      durationSeconds: segments.length > 0 ? Math.ceil(segments[segments.length - 1].endTime) : 3600,
      videoUrl,
      description: 'Видеофайл с компьютера',
      segments,
      russianSegments: russianSegments.length > 0 ? russianSegments : undefined,
    };

    const seriesId = `series-local-${Date.now()}`;
    newLesson.seriesId = seriesId;
    newLesson.seriesTitle = title;

    const newSeries: Series = {
      id: seriesId,
      title,
      originalTitle: title,
      creator: 'С компьютера',
      description: 'Локальное видео',
      posterBadge: 'Видео',
      posterUrl: 'https://images.unsplash.com/photo-1489599849997-4773b3e6c0c2?w=800&auto=format&fit=crop&q=80',
      category: 'Видео с компьютера',
      genres: ['Видео'],
      year: new Date().getFullYear(),
      rating: '—',
      country: 'Local',
      status: 'Видео',
      accent: 'American',
      level: 'B1-B2',
      totalEpisodes: 1,
      totalSeasons: 1,
      likes: 0,
      dislikes: 0,
      isAvailable: true,
      episodes: [newLesson],
      mediaType: 'movie',
    };

    setSeriesList(prev => {
      const updated = [newSeries, ...prev.filter(s => s.id !== newSeries.id)];
      try {
        const customOnly = updated.filter(s => s.id.startsWith('series-'));
        localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));
      } catch {}
      return updated;
    });

    setSelectedSeries(newSeries);
    handleSelectLesson(newLesson);
  }, []);

  // Apply results from in-browser Whisper speech-to-text
  const handleApplyWhisperResult = useCallback((segments: DictationSegment[], srtContent: string) => {
    if (whisperTargetFile) {
      handleOpenLocalVideoFiles(whisperTargetFile, undefined, undefined, segments);
      setToastMessage(`Распознано ${segments.length} фраз через Whisper! Тренировка готова.`);
    } else if (currentLesson) {
      setCurrentLesson(prev => prev ? {
        ...prev,
        segments,
        durationSeconds: segments.length > 0 ? Math.ceil(segments[segments.length - 1].endTime) : prev.durationSeconds,
      } : null);
      setActiveSegmentIndex(0);
      setEvaluations({});
      setToastMessage(`Субтитры Whisper (${segments.length} фраз) применены к уроку!`);
    }
  }, [whisperTargetFile, handleOpenLocalVideoFiles, currentLesson]);

  // Open YouTube or Instagram video (+ optional subtitle files or predefined segments)
  const handleOpenYouTubeVideo = useCallback(async (params: {
    url: string;
    title: string;
    videoId: string;
    thumbnail: string;
    segments?: any[];
    subtitleFile?: File;
    ruSubtitleFile?: File;
    addToCollection?: boolean;
    isInstagram?: boolean;
  }) => {
    let segments: DictationSegment[] = [];
    let russianSegments: DictationSegment[] = [];

    const isInstagram = Boolean(params.isInstagram || params.url.includes('instagram') || params.url.includes('/api/instagram/stream'));

    if (params.segments && Array.isArray(params.segments) && params.segments.length > 0) {
      const cues: SubtitleCue[] = params.segments.map((s, idx) => {
        const startTime = typeof s.startTime === 'number' ? s.startTime : (typeof s.start === 'number' ? s.start : 0);
        const endTime = typeof s.endTime === 'number' ? s.endTime : (typeof s.end === 'number' ? s.end : startTime + 2);
        return {
          id: s.id || `cue-${idx + 1}`,
          startTime,
          endTime,
          text: s.text || '',
        };
      });
      segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: true });
    }

    if (params.subtitleFile) {
      try {
        const text = await params.subtitleFile.text();
        const isVtt = params.subtitleFile.name.toLowerCase().endsWith('.vtt');
        const cues = isVtt ? parseVTT(text) : parseSRT(text);
        segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: true });
      } catch (err) {
        console.warn('Could not parse subtitles:', err);
      }
    }

    if (params.ruSubtitleFile) {
      try {
        const textRu = await params.ruSubtitleFile.text();
        const isVtt = params.ruSubtitleFile.name.toLowerCase().endsWith('.vtt');
        const cuesRu = isVtt ? parseVTT(textRu) : parseSRT(textRu);
        russianSegments = processCuesIntoDictationSegments(cuesRu);
      } catch (err) {
        console.warn('Could not parse RU subtitles:', err);
      }
    }

    // Check if series with this YouTube / Instagram video already exists
    const existingSeries = seriesList.find(s => 
      s.episodes.some(e => e.youtubeId === params.videoId || (e as any).instagramId === params.videoId || (e.videoUrl && e.videoUrl.includes(params.videoId)))
    );

    if (existingSeries) {
      const existingLesson = existingSeries.episodes.find(e => 
        e.youtubeId === params.videoId || (e as any).instagramId === params.videoId || (e.videoUrl && e.videoUrl.includes(params.videoId))
      );
      if (existingLesson) {
        // Update segments if newly recognized
        if (segments.length > 0) {
          existingLesson.segments = segments;
          handleSaveEpisode(existingLesson);
        }
        handleSelectLesson(existingLesson);
        return;
      }
    }

    const seriesId = isInstagram ? `series-ig-${Date.now()}` : `series-yt-${Date.now()}`;
    const lessonId = isInstagram ? `lesson-ig-${Date.now()}` : `lesson-yt-${Date.now()}`;

    const cleanTitle = isInstagram 
      ? (params.title || `Instagram Reel (${params.videoId})`)
      : cleanYouTubeTitle(params.title, params.videoId);

    const newLesson: Lesson = {
      id: lessonId,
      title: cleanTitle,
      speaker: isInstagram ? 'Instagram' : 'YouTube',
      difficulty: 'Intermediate',
      accent: 'International',
      category: 'Conversation',
      durationSeconds: segments.length > 0 ? Math.ceil(segments[segments.length - 1].endTime) : 0,
      videoUrl: isInstagram ? `/api/instagram/stream?id=${params.videoId}` : params.url,
      thumbnailUrl: params.thumbnail,
      description: cleanTitle,
      segments,
      russianSegments: russianSegments.length > 0 ? russianSegments : undefined,
      isYouTube: !isInstagram,
      isLocalVideo: isInstagram,
      youtubeId: isInstagram ? undefined : params.videoId,
      seriesId,
      seriesTitle: cleanTitle,
      seasonNumber: 1,
      episodeNumber: 1,
    };

    if (params.addToCollection !== false) {
      const newSeries: Series = {
        id: seriesId,
        title: cleanTitle,
        originalTitle: isInstagram ? 'Instagram Reel' : 'youtube video',
        creator: isInstagram ? 'Instagram' : 'YouTube',
        description: '',
        posterBadge: isInstagram ? 'Instagram Reel' : 'youtube video',
        posterUrl: params.thumbnail || 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?w=800&auto=format&fit=crop&q=80',
        category: isInstagram ? 'Instagram' : 'youtube video',
        genres: [],
        year: new Date().getFullYear(),
        rating: '—',
        country: isInstagram ? 'Instagram' : 'YouTube',
        status: isInstagram ? 'Instagram Reel' : 'youtube video',
        accent: 'International',
        level: '',
        totalEpisodes: 1,
        totalSeasons: 1,
        likes: 0,
        dislikes: 0,
        isAvailable: true,
        episodes: [newLesson],
        mediaType: 'movie',
      };

      setSeriesList(prev => {
        const updated = [newSeries, ...prev.filter(s => s.id !== newSeries.id)];
        try {
          const customOnly = updated.filter(s => s.id.startsWith('series-'));
          localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));
        } catch {}
        return updated;
      });

      setSelectedSeries(newSeries);
    }

    // Launch player directly
    setCurrentLesson(newLesson);
    setActiveSegmentIndex(0);
    setEvaluations({});
    setReplaysUsed(0);
    setActiveTab('player');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Handle files dropped anywhere on screen
  const handleGlobalFiles = useCallback((files: FileList | File[]) => {
    let videoFile: File | null = null;
    let subFile: File | null = null;
    let ruSubFile: File | null = null;

    Array.from(files).forEach((f) => {
      const name = f.name.toLowerCase();
      if (name.endsWith('.mp4') || name.endsWith('.webm') || name.endsWith('.mkv') || name.endsWith('.mov') || name.endsWith('.avi')) {
        videoFile = f;
      } else if (name.includes('ru') || name.includes('rus') || name.includes('russian')) {
        ruSubFile = f;
      } else if (name.endsWith('.srt') || name.endsWith('.vtt') || name.endsWith('.txt')) {
        subFile = f;
      }
    });

    if (videoFile) {
      handleOpenLocalVideoFiles(videoFile, subFile || undefined, ruSubFile || undefined);
    } else if (subFile) {
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target?.result as string;
        const cues = (subFile!.name.toLowerCase().endsWith('.vtt')) ? parseVTT(text) : parseSRT(text);
        const segments = processCuesIntoDictationSegments(cues, { mergeShortSentences: true });

        if (segments.length > 0) {
          if (currentLesson) {
            const updated: Lesson = {
              ...currentLesson,
              segments,
              durationSeconds: Math.ceil(segments[segments.length - 1].endTime),
            };
            handleSaveEpisode(updated);
          } else {
            const title = subFile!.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');
            const newLesson: Lesson = {
              id: `dropped-${Date.now()}`,
              title: title || 'Imported Subtitles',
              speaker: 'Spoken Audio',
              difficulty: 'Intermediate',
              accent: 'Natural',
              category: 'Conversation',
              durationSeconds: Math.ceil(segments[segments.length - 1].endTime),
              videoUrl: '',
              description: 'Loaded directly from your subtitle file.',
              segments,
            };
            handleSelectLesson(newLesson);
          }
        }
      };
      reader.readAsText(subFile);
    }
  }, [currentLesson, handleOpenLocalVideoFiles]);

  // Update segments on the fly
  const handleUpdateSegments = useCallback((newSegments: DictationSegment[]) => {
    if (!currentLesson) return;
    const updated: Lesson = {
      ...currentLesson,
      segments: newSegments,
      durationSeconds: newSegments.length > 0 ? Math.ceil(newSegments[newSegments.length - 1].endTime) : currentLesson.durationSeconds
    };
    setCurrentLesson(updated);
    handleSaveEpisode(updated);
  }, [currentLesson]);

  // Update Russian segments on the fly
  const handleUpdateRussianSegments = useCallback((newRuSegments: DictationSegment[]) => {
    if (!currentLesson) return;
    const updated: Lesson = {
      ...currentLesson,
      russianSegments: newRuSegments
    };
    setCurrentLesson(updated);
    handleSaveEpisode(updated);
  }, [currentLesson]);

  // Change video url / file on the fly
  const handleChangeVideoUrl = useCallback((newUrl: string, title?: string) => {
    if (!currentLesson) return;
    const updated: Lesson = {
      ...currentLesson,
      videoUrl: newUrl,
      title: title || currentLesson.title
    };
    setCurrentLesson(updated);
    handleSaveEpisode(updated);
  }, [currentLesson]);

  // Handle adding series directly from the top search dropdown
  const handleAddSeriesFromSearch = (newSeries: Series) => {
    setSeriesList(prev => {
      const existing = prev.find(s => 
        s.id === newSeries.id || 
        (newSeries.imdbId && s.imdbId === newSeries.imdbId) ||
        s.title.toLowerCase().trim() === newSeries.title.toLowerCase().trim()
      );
      if (existing) {
        setToastMessage(`Карточка «${existing.title}» уже есть в коллекции!`);
        return prev;
      }
      const updated = [newSeries, ...prev];
      try {
        const customOnly = updated.filter(s => s.id.startsWith('series-custom-'));
        localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));
      } catch {}
      return updated;
    });
  };

  // Reset or restore segment state when lesson changes and open player
  const handleSelectLesson = (lesson: Lesson) => {
    // Only prompt user for media if episode does not have a video URL at all
    if (!lesson.videoUrl) {
      const parentSeries = seriesList.find(s => s.id === lesson.seriesId || s.episodes.some(e => e.id === lesson.id)) || selectedSeries;
      setEpisodeToSetup({
        episode: lesson,
        series: parentSeries || null,
      });
      return;
    }

    setCurrentLesson(lesson);
    const existingProg = userLessonsProgress[lesson.id];
    const resumeIndex = existingProg?.lastSegmentIndex || 0;
    setActiveSegmentIndex(resumeIndex < lesson.segments.length ? resumeIndex : 0);
    setEvaluations({});
    setReplaysUsed(0);
    setActiveTab('player');
    window.scrollTo({ top: 0, behavior: 'smooth' });

    // Mark as started if not completed
    setUserLessonsProgress(prev => {
      const cur = prev[lesson.id];
      if (!cur) {
        return {
          ...prev,
          [lesson.id]: {
            completedCount: 0,
            totalCount: lesson.segments.length,
            lastSegmentIndex: 0,
          },
        };
      }
      return prev;
    });
  };

  // Save configured video and subtitles for an episode and launch player
  const handleSaveEpisodeMediaAndPlay = (updatedEpisode: Lesson) => {
    setSeriesList(prev => {
      const updated = prev.map(s => {
        if (s.id === updatedEpisode.seriesId || s.episodes.some(e => e.id === updatedEpisode.id)) {
          return {
            ...s,
            episodes: s.episodes.map(ep => ep.id === updatedEpisode.id ? updatedEpisode : ep),
          };
        }
        return s;
      });
      try {
        const customOnly = updated.filter(s => s.id.startsWith('series-custom-'));
        localStorage.setItem('dictalearn_custom_series_v1', JSON.stringify(customOnly));
        const epOverrides = JSON.parse(localStorage.getItem('dictalearn_episode_overrides') || '{}');
        epOverrides[updatedEpisode.id] = {
          videoUrl: updatedEpisode.videoUrl,
          title: updatedEpisode.title,
          thumbnailUrl: updatedEpisode.thumbnailUrl,
        };
        localStorage.setItem('dictalearn_episode_overrides', JSON.stringify(epOverrides));
      } catch {}
      return updated;
    });

    if (selectedSeries) {
      setSelectedSeries(prev => prev ? ({
        ...prev,
        episodes: prev.episodes.map(ep => ep.id === updatedEpisode.id ? updatedEpisode : ep),
      }) : null);
    }

    setEpisodeToSetup(null);
    setToastMessage(`Серия «${updatedEpisode.title}» настроена!`);

    // Start playing immediately
    setCurrentLesson(updatedEpisode);
    setActiveSegmentIndex(0);
    setEvaluations({});
    setReplaysUsed(0);
    setActiveTab('player');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Save evaluation for a segment
  const handleSaveEvaluation = (evalResult: SegmentEvaluation) => {
    if (!currentLesson) return;
    const updated = { ...evaluations, [evalResult.segmentId]: evalResult };
    setEvaluations(updated);

    // Update lesson progress map
    const completedCount = Object.values(updated).filter(e => e.isFullyCorrect).length;
    setUserLessonsProgress(prev => ({
      ...prev,
      [currentLesson.id]: {
        completedCount: Math.max(prev[currentLesson.id]?.completedCount || 0, completedCount),
        totalCount: currentLesson.segments.length,
        lastSegmentIndex: activeSegmentIndex,
      },
    }));

    // If all segments completed and passed, open summary
    if (completedCount === currentLesson.segments.length) {
      setTimeout(() => {
        setIsSummaryOpen(true);
      }, 700);
    }
  };

  // Navigations
  const handleNextSegment = useCallback(() => {
    if (!currentLesson) return;
    if (activeSegmentIndex < currentLesson.segments.length - 1) {
      const nextIdx = activeSegmentIndex + 1;
      setActiveSegmentIndex(nextIdx);
      setReplaysUsed(0);
      setUserLessonsProgress(prev => ({
        ...prev,
        [currentLesson.id]: {
          completedCount: prev[currentLesson.id]?.completedCount || 0,
          totalCount: currentLesson.segments.length,
          lastSegmentIndex: nextIdx,
        },
      }));
    } else {
      setIsSummaryOpen(true);
    }
  }, [activeSegmentIndex, currentLesson]);

  const handlePrevSegment = useCallback(() => {
    if (activeSegmentIndex > 0) {
      setActiveSegmentIndex(prev => prev - 1);
      setReplaysUsed(0);
    }
  }, [activeSegmentIndex]);

  // Window drag & drop listeners
  useEffect(() => {
    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault();
      setIsWindowDragging(true);
    };
    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const handleDragLeave = (e: DragEvent) => {
      if (!e.relatedTarget) {
        setIsWindowDragging(false);
      }
    };
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      setIsWindowDragging(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        handleGlobalFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [handleGlobalFiles]);

  // Overall session metrics
  const completedSegmentsCount = useMemo(() => {
    return Object.values(evaluations).filter(e => e.isFullyCorrect).length;
  }, [evaluations]);

  const averageAccuracy = useMemo(() => {
    const evals = Object.values(evaluations);
    if (evals.length === 0) return 0;
    const totalScore = evals.reduce((acc, curr) => acc + curr.accuracyScore, 0);
    return Math.round(totalScore / evals.length);
  }, [evaluations]);

  // Restart practice for current lesson
  const handleRestartLesson = () => {
    setActiveSegmentIndex(0);
    setEvaluations({});
    setReplaysUsed(0);
  };

  // Series-aware lesson navigation
  const currentSeriesEpisodes = useMemo(() => {
    if (!currentLesson) return [];
    if (currentLesson.seriesId) {
      const parent = seriesList.find(s => s.id === currentLesson.seriesId);
      if (parent && parent.episodes.length > 0) {
        return parent.episodes;
      }
      return CURATED_LESSONS.filter(l => l.seriesId === currentLesson.seriesId);
    }
    return [currentLesson];
  }, [currentLesson, seriesList]);

  const currentEpisodeIdx = useMemo(() => {
    if (!currentLesson) return -1;
    return currentSeriesEpisodes.findIndex(l => l.id === currentLesson.id);
  }, [currentSeriesEpisodes, currentLesson]);

  const hasNextEpisode = currentEpisodeIdx >= 0 && currentEpisodeIdx < currentSeriesEpisodes.length - 1;
  const hasPrevEpisode = currentEpisodeIdx > 0;

  const handleNextEpisode = () => {
    if (hasNextEpisode) {
      handleSelectLesson(currentSeriesEpisodes[currentEpisodeIdx + 1]);
    }
  };

  const handlePrevEpisode = () => {
    if (hasPrevEpisode) {
      handleSelectLesson(currentSeriesEpisodes[currentEpisodeIdx - 1]);
    }
  };

  // Switch to next lesson (used by summary modal)
  const handleNextLesson = () => {
    if (hasNextEpisode) {
      handleNextEpisode();
    } else if (currentLesson) {
      handleRestartLesson();
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f7fb] text-slate-800 flex flex-col font-sans selection:bg-blue-500/20 selection:text-blue-900 relative">
      {/* Background Texture Layer: Soft airy light ambient clouds */}
      <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden">
        <div className="absolute top-[-5%] right-[10%] w-[750px] h-[500px] bg-gradient-to-br from-blue-100/60 via-sky-50/40 to-transparent blur-[120px] rounded-full" />
        <div className="absolute top-[35%] left-[-5%] w-[650px] h-[650px] bg-gradient-to-tr from-indigo-100/50 via-blue-50/40 to-transparent blur-[140px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-5%] w-[650px] h-[550px] bg-gradient-to-tl from-sky-100/50 via-slate-100/60 to-transparent blur-[130px] rounded-full" />
      </div>

      {/* Full screen drag-and-drop indicator */}
      {isWindowDragging && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex flex-col items-center justify-center p-6 text-white pointer-events-none animate-in fade-in duration-150">
          <div className="w-20 h-20 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center mb-4 border-2 border-amber-400/50 animate-bounce">
            <UploadCloud className="w-10 h-10" />
          </div>
          <h2 className="text-2xl font-bold font-serif">Перетащите видео и субтитры сюда</h2>
          <p className="text-sm text-stone-300 mt-2">
            Отпустите файл для мгновенной загрузки серии и субтитров!
          </p>
        </div>
      )}

      {/* Primary Ororo-style Navbar with ReelDB / TVMaze Search Dropdown */}
      <OroroNavbar
        onGoToHome={() => {
          setSelectedSeries(null);
          setActiveTab('shows');
        }}
        existingSeriesList={seriesList}
        onAddSeries={handleAddSeriesFromSearch}
        onSelectSeries={(series) => {
          setSelectedSeries(series);
          setActiveTab('shows');
        }}
        onOpenAddVideoModal={() => setIsAddYouTubeOpen(true)}
      />

      {/* MAIN VIEW SWITCHER */}
      {activeTab === 'shows' && (
        selectedSeries ? (
          <LiquidGlassShowView
            series={selectedSeries}
            onBackToCatalog={() => setSelectedSeries(null)}
            onSelectEpisode={handleSelectLesson}
            onEditEpisode={(ep) => setEditingEpisodeState({ episode: ep, series: selectedSeries })}
            onDeleteSeries={handleDeleteSeries}
            activeLessonId={currentLesson?.id}
            userProgress={userLessonsProgress}
          />
        ) : (
          <ShowsCatalog
            seriesList={seriesList}
            onSelectSeries={(series) => setSelectedSeries(series)}
            onSelectLesson={handleSelectLesson}
            onDeleteSeries={handleDeleteSeries}
            onResetDefaultSeries={seriesList.length < SERIES_COLLECTION.length ? handleResetDefaultSeries : undefined}
            onOpenAddVideoModal={() => setIsAddYouTubeOpen(true)}
            activeLessonId={currentLesson?.id}
            userProgress={userLessonsProgress}
            onOpenLocalVideoFiles={handleOpenLocalVideoFiles}
          />
        )
      )}

      {activeTab === 'player' && currentLesson && (
        <div className="flex-1 flex flex-col bg-[#0c0d12] min-h-[calc(100vh-4.5rem)]">
          {/* Main Dictation Workspace: Pure Cinema Theater */}
          <main className="flex-1 max-w-6xl w-full mx-auto px-2 sm:px-6 py-4 sm:py-6 flex flex-col items-center justify-center">
            <div className="w-full">
              <VideoPlayer
                videoUrl={currentLesson.videoUrl}
                segments={currentLesson.segments}
                russianSegments={currentLesson.russianSegments}
                activeSegmentIndex={activeSegmentIndex}
                onSelectSegment={(index) => {
                  setActiveSegmentIndex(index);
                  setReplaysUsed(0);
                }}
                evaluations={evaluations}
                onSaveEvaluation={handleSaveEvaluation}
                onAdvanceNextSegment={handleNextSegment}
                playbackSpeed={settings.playbackSpeed}
                onChangeSpeed={(speed) => setSettings(prev => ({ ...prev, playbackSpeed: speed, isExplicitSpeedSelected: true }))}
                settings={settings}
                onUpdateDifficulty={(mode) => setSettings(prev => ({ ...prev, difficultyMode: mode }))}
                onUpdateSettings={(newSettings) => setSettings(newSettings)}
                onClose={() => setActiveTab('shows')}
                episodeTitle={currentLesson.title}
                onNextEpisode={hasNextEpisode ? handleNextEpisode : undefined}
                onPrevEpisode={hasPrevEpisode ? handlePrevEpisode : undefined}
                onUpdateSegments={handleUpdateSegments}
                onUpdateRussianSegments={handleUpdateRussianSegments}
                onChangeVideoUrl={handleChangeVideoUrl}
                localVideoFile={currentLocalVideoFile}
              />
            </div>
          </main>
        </div>
      )}

      <CustomVideoModal
        isOpen={isCustomModalOpen}
        onClose={() => setIsCustomModalOpen(false)}
        onLoadCustomLesson={handleSelectLesson}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={setSettings}
      />

      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {isSummaryOpen && currentLesson && (
        <SummaryModal
          isOpen={isSummaryOpen}
          onClose={() => setIsSummaryOpen(false)}
          lesson={currentLesson}
          evaluations={evaluations}
          onRestartLesson={handleRestartLesson}
          onNextLesson={handleNextLesson}
          onPlayFullContinuous={() => {
            setIsSummaryOpen(false);
            handleRestartLesson();
          }}
        />
      )}

      <AddVideoChoiceModal
        isOpen={isAddVideoChoiceOpen}
        onClose={() => setIsAddVideoChoiceOpen(false)}
        onSelectAddSeries={() => {
          setIsAddSeriesOpen(true);
        }}
        onSelectAddYouTube={() => {
          setIsAddYouTubeOpen(true);
        }}
        onOpenLocalVideoFiles={handleOpenLocalVideoFiles}
        onOpenWhisperTranscribe={() => {
          setWhisperTargetFile(null);
          setIsWhisperModalOpen(true);
        }}
      />

      <WhisperTranscribeModal
        isOpen={isWhisperModalOpen}
        onClose={() => setIsWhisperModalOpen(false)}
        initialFile={whisperTargetFile}
        onApplySegments={handleApplyWhisperResult}
      />

      <AddYouTubeModal
        isOpen={isAddYouTubeOpen}
        onClose={() => setIsAddYouTubeOpen(false)}
        onOpenYouTube={handleOpenYouTubeVideo}
        existingSeriesList={seriesList}
        onSelectExistingLesson={handleSelectLesson}
      />

      <AddSeriesModal
        isOpen={isAddSeriesOpen}
        onClose={() => setIsAddSeriesOpen(false)}
        onBack={() => {
          setIsAddSeriesOpen(false);
          setIsAddVideoChoiceOpen(true);
        }}
        onAddSeries={handleAddSeries}
      />

      <AddEpisodeModal
        isOpen={Boolean(addEpisodeData)}
        onClose={() => setAddEpisodeData(null)}
        series={addEpisodeData?.series || null}
        targetSeason={addEpisodeData?.targetSeason}
        onAddEpisode={handleAddEpisodeToSeries}
      />

      {editingEpisodeState?.episode && (
        <EditEpisodeModal
          isOpen={true}
          onClose={() => setEditingEpisodeState(null)}
          episode={editingEpisodeState.episode}
          series={editingEpisodeState.series}
          onSaveEpisode={handleSaveEpisode}
          onSaveSeries={handleSaveSeries}
          onDeleteSeries={handleDeleteSeries}
        />
      )}

      <ConfirmDeleteModal
        isOpen={Boolean(seriesToDelete)}
        series={seriesToDelete}
        onClose={() => setSeriesToDelete(null)}
        onConfirm={handleConfirmDeleteSeries}
      />

      <SetupEpisodeMediaModal
        isOpen={Boolean(episodeToSetup)}
        onClose={() => setEpisodeToSetup(null)}
        episode={episodeToSetup?.episode || null}
        series={episodeToSetup?.series || null}
        onSaveAndPlay={handleSaveEpisodeMediaAndPlay}
      />

      {/* Frictionless Apple Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-full bg-slate-900/90 backdrop-blur-xl border border-white/10 text-white font-medium text-xs shadow-2xl flex items-center gap-2 animate-in slide-in-from-bottom-5 fade-in duration-200">
          <Check className="w-3.5 h-3.5 stroke-[2.5] text-emerald-400" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}
