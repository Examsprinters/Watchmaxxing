import { useCallback } from 'react';
import { DictationSegment } from '../../types/dictation';
import { parseSRT, parseVTT, processCuesIntoDictationSegments } from '../../utils/srtParser';

interface UseMediaFileDropParams {
  onUpdateSegments?: (newSegments: DictationSegment[]) => void;
  onUpdateRussianSegments?: (newRuSegments: DictationSegment[]) => void;
  onChangeVideoUrl?: (newUrl: string, title?: string) => void;
  selectedSubtracksRef: React.MutableRefObject<{ en: boolean; ru: boolean }>;
  setShowEnSubtitles: React.Dispatch<React.SetStateAction<boolean>>;
  setShowRuSubtitles: React.Dispatch<React.SetStateAction<boolean>>;
  setLocalRussianSegments: React.Dispatch<React.SetStateAction<DictationSegment[]>>;
  showFeedback: (msg: string, durationMs?: number) => void;
}

/**
 * Handles subtitle (.srt/.vtt) and local video file uploads as well as drag-and-drop onto the player.
 */
export function useMediaFileDrop({
  onUpdateSegments,
  onUpdateRussianSegments,
  onChangeVideoUrl,
  selectedSubtracksRef,
  setShowEnSubtitles,
  setShowRuSubtitles,
  setLocalRussianSegments,
  showFeedback,
}: UseMediaFileDropParams) {
  const handleUploadEnglishSubtitles = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        if (!content) return;
        try {
          const isVtt = file.name.toLowerCase().endsWith('.vtt');
          const parsed = isVtt ? parseVTT(content) : parseSRT(content);
          const processed = processCuesIntoDictationSegments(parsed);

          if (processed.length === 0) {
            showFeedback('Файл не содержит фраз субтитров', 2500);
          } else {
            onUpdateSegments?.(processed);
            setShowEnSubtitles(true);
            selectedSubtracksRef.current.en = true;
            showFeedback(`Английские субтитры добавлены (${processed.length} фраз)`, 2500);
          }
        } catch {
          showFeedback('Ошибка чтения файла субтитров', 2500);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [onUpdateSegments, selectedSubtracksRef, setShowEnSubtitles, showFeedback]
  );

  const handleUploadVideoFile = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const url = URL.createObjectURL(file);
      const title = file.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');
      onChangeVideoUrl?.(url, title);
      showFeedback(`Загружено видео: ${title}`, 2500);
      e.target.value = '';
    },
    [onChangeVideoUrl, showFeedback]
  );

  const handleUploadRussianSubtitles = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        if (!content) return;
        try {
          const isVtt = file.name.toLowerCase().endsWith('.vtt');
          const parsed = isVtt ? parseVTT(content) : parseSRT(content);
          const processed = processCuesIntoDictationSegments(parsed);

          if (processed.length === 0) {
            showFeedback('Файл не содержит фраз субтитров', 2500);
          } else {
            setLocalRussianSegments(processed);
            onUpdateRussianSegments?.(processed);
            setShowRuSubtitles(true);
            selectedSubtracksRef.current.ru = true;
            showFeedback(`Русские субтитры добавлены (${processed.length} фраз)`, 2500);
          }
        } catch {
          showFeedback('Ошибка чтения файла субтитров', 2500);
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [onUpdateRussianSegments, selectedSubtracksRef, setLocalRussianSegments, setShowRuSubtitles, showFeedback]
  );

  const handleDropFilesOnPlayer = useCallback(
    (files: FileList | File[]) => {
      const fileList = Array.from(files);
      let subFile: File | null = null;
      let ruSubFile: File | null = null;
      let videoFile: File | null = null;

      fileList.forEach((file) => {
        const name = file.name.toLowerCase();
        if (name.endsWith('.mp4') || name.endsWith('.mkv') || name.endsWith('.webm') || name.endsWith('.mov') || name.endsWith('.avi')) {
          videoFile = file;
        } else if (name.endsWith('.srt') || name.endsWith('.vtt') || name.endsWith('.txt')) {
          if (name.includes('ru') || name.includes('rus') || name.includes('russian')) {
            ruSubFile = file;
          } else {
            subFile = file;
          }
        }
      });

      const currentVideo = videoFile as File | null;
      if (currentVideo && onChangeVideoUrl) {
        const url = URL.createObjectURL(currentVideo);
        const title = currentVideo.name.replace(/\.[^/.]+$/, '').replace(/[._-]/g, ' ');
        onChangeVideoUrl(url, title);
        showFeedback(`Загружено видео: ${title}`, 3000);
      }

      const currentSub = subFile as File | null;
      if (currentSub) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const content = e.target?.result as string;
          if (!content) return;
          try {
            const isVtt = currentSub.name.toLowerCase().endsWith('.vtt');
            const parsed = isVtt ? parseVTT(content) : parseSRT(content);
            const processed = processCuesIntoDictationSegments(parsed);
            if (processed.length > 0) {
              onUpdateSegments?.(processed);
              setShowEnSubtitles(true);
              selectedSubtracksRef.current.en = true;
              showFeedback(`Субтитры успешно загружены (${processed.length} фраз)`, 3000);
            } else {
              showFeedback('Файл не содержит распознанных субтитров', 3000);
            }
          } catch {
            showFeedback('Ошибка парсинга субтитров', 3000);
          }
        };
        reader.readAsText(currentSub);
      }

      const currentRuSub = ruSubFile as File | null;
      if (currentRuSub) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const content = e.target?.result as string;
          if (!content) return;
          try {
            const isVtt = currentRuSub.name.toLowerCase().endsWith('.vtt');
            const parsed = isVtt ? parseVTT(content) : parseSRT(content);
            const processed = processCuesIntoDictationSegments(parsed);
            if (processed.length > 0) {
              setLocalRussianSegments(processed);
              onUpdateRussianSegments?.(processed);
              setShowRuSubtitles(true);
              selectedSubtracksRef.current.ru = true;
              showFeedback(`Русские субтитры загружены (${processed.length} фраз)`, 3000);
            }
          } catch {}
        };
        reader.readAsText(currentRuSub);
      }
    },
    [onChangeVideoUrl, onUpdateSegments, onUpdateRussianSegments, selectedSubtracksRef, setShowEnSubtitles, setShowRuSubtitles, setLocalRussianSegments, showFeedback]
  );

  return {
    handleUploadEnglishSubtitles,
    handleUploadVideoFile,
    handleUploadRussianSubtitles,
    handleDropFilesOnPlayer,
  };
}
