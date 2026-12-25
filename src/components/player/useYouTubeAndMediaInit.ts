import { useEffect } from 'react';
import Hls from 'hls.js';
import { DictationSegment } from '../../types/dictation';
import { loadYouTubeIFrameAPI } from '../../utils/youtubeService';
import { PlayerMode } from './playerTypes';

interface UseYouTubeAndMediaInitParams {
  isYouTube: boolean;
  ytVideoId: string | null;
  videoUrl: string;
  ytNativeControlsEnabled: boolean;
  ytNativeCaptionsEnabled: boolean;
  playerMode: PlayerMode;
  playbackSpeed: number;
  isMuted: boolean;
  volume: number;
  segments: DictationSegment[];
  activeSegmentIndex: number;
  subtitleOffset: number;
  autoPauseOnTabSwitch: boolean;
  isPlaying: boolean;
  ytContainerRef: React.RefObject<HTMLDivElement | null>;
  ytPlayerRef: React.MutableRefObject<any>;
  isYtReadyRef: React.MutableRefObject<boolean>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isInitialSeekDone: React.MutableRefObject<boolean>;
  isReplayingCueRef: React.MutableRefObject<boolean>;
  isSeekingToReplayStartRef: React.MutableRefObject<boolean>;
  setYtEmbedError: React.Dispatch<React.SetStateAction<string | null>>;
  setYtNativeCaptionsEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  setDuration: React.Dispatch<React.SetStateAction<number>>;
  setCurrentTime: React.Dispatch<React.SetStateAction<number>>;
  setIsPlaying: React.Dispatch<React.SetStateAction<boolean>>;
  setIsFullscreen: React.Dispatch<React.SetStateAction<boolean>>;
}

/**
 * Initializes YouTube IFrame Player / HLS native video element, speed sync, fullscreen, and tab autopause.
 */
export function useYouTubeAndMediaInit({
  isYouTube,
  ytVideoId,
  videoUrl,
  ytNativeControlsEnabled,
  ytNativeCaptionsEnabled,
  playerMode,
  playbackSpeed,
  isMuted,
  volume,
  segments,
  activeSegmentIndex,
  subtitleOffset,
  autoPauseOnTabSwitch,
  isPlaying,
  ytContainerRef,
  ytPlayerRef,
  isYtReadyRef,
  videoRef,
  isInitialSeekDone,
  isReplayingCueRef,
  isSeekingToReplayStartRef,
  setYtEmbedError,
  setYtNativeCaptionsEnabled,
  setDuration,
  setCurrentTime,
  setIsPlaying,
  setIsFullscreen,
}: UseYouTubeAndMediaInitParams) {
  useEffect(() => {
    if (!autoPauseOnTabSwitch) return;
    const handleVisibilityChange = () => {
      if (document.hidden && isPlaying) {
        if (isYouTube) ytPlayerRef.current?.pauseVideo();
        else videoRef.current?.pause();
        setIsPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [autoPauseOnTabSwitch, isPlaying, isYouTube, ytPlayerRef, videoRef, setIsPlaying]);

  useEffect(() => {
    if (!isYouTube || !ytVideoId) return;

    let isMounted = true;
    isYtReadyRef.current = false;
    setYtEmbedError(null);

    loadYouTubeIFrameAPI()
      .then((YT) => {
        if (!isMounted || !ytContainerRef.current) return;

        if (ytPlayerRef.current) {
          try {
            ytPlayerRef.current.destroy();
          } catch {}
          ytPlayerRef.current = null;
        }

        ytContainerRef.current.innerHTML = '';
        const mountNode = document.createElement('div');
        mountNode.className = 'w-full h-full';
        ytContainerRef.current.appendChild(mountNode);

        try {
          ytPlayerRef.current = new YT.Player(mountNode, {
            videoId: ytVideoId,
            host: 'https://www.youtube-nocookie.com',
            width: '100%',
            height: '100%',
            playerVars: {
              autoplay: 0,
              controls: ytNativeControlsEnabled ? 1 : 0,
              cc_load_policy: 0,
              cc_lang_pref: 'none',
              iv_load_policy: 3,
              disablekb: ytNativeControlsEnabled ? 0 : 1,
              modestbranding: 1,
              rel: 0,
              playsinline: 1,
              enablejsapi: 1,
              fs: 0,
            },
            events: {
              onReady: (event: any) => {
                if (!isMounted) return;
                isYtReadyRef.current = true;
                const d = event.target.getDuration?.();
                if (d && d > 0) setDuration(d);
                event.target.setPlaybackRate?.(playbackSpeed);
                if (isMuted) {
                  event.target.mute?.();
                } else {
                  event.target.unMute?.();
                  event.target.setVolume?.(Math.round(volume * 100));
                }

                try {
                  event.target.unloadModule?.('captions');
                  event.target.setOption?.('captions', 'track', {});
                  event.target.setOption?.('cc', 'track', {});
                } catch {}

                if (segments.length > 0 && !isInitialSeekDone.current) {
                  const targetSeg = segments[activeSegmentIndex] || segments[0];
                  const targetTime = Math.max(0, targetSeg.startTime + subtitleOffset);
                  if (targetTime > 0) {
                    event.target.seekTo?.(targetTime, true);
                    setCurrentTime(targetTime);
                    isInitialSeekDone.current = true;
                  }
                }
              },
              onStateChange: (event: any) => {
                if (!isMounted) return;
                if (event.data === 1) {
                  setIsPlaying(true);
                  const d = event.target.getDuration?.();
                  if (d && d > 0) setDuration(d);
                  if (playerMode === 'practice' || !ytNativeCaptionsEnabled) {
                    try {
                      event.target.unloadModule?.('captions');
                      event.target.setOption?.('captions', 'track', {});
                    } catch {}
                  }
                } else if (event.data === 2) {
                  if (isReplayingCueRef.current && isSeekingToReplayStartRef.current) {
                    event.target.playVideo?.();
                    setIsPlaying(true);
                  } else {
                    setIsPlaying(false);
                  }
                } else if (event.data === 0) {
                  setIsPlaying(false);
                }
              },
              onError: (event: any) => {
                console.warn('YouTube Player error code:', event.data);
                if (event.data === 101 || event.data === 150) {
                  setYtEmbedError('Владелец видео запретил встраивание на внешних сайтах.');
                }
              },
            },
          });
        } catch (err) {
          console.warn('Error creating YT.Player:', err);
        }
      })
      .catch((err) => {
        console.warn('Error loading YouTube API:', err);
      });

    return () => {
      isMounted = false;
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {}
        ytPlayerRef.current = null;
      }
    };
  }, [isYouTube, ytVideoId, ytNativeControlsEnabled]);

  useEffect(() => {
    if (isYouTube) return;
    const video = videoRef.current;
    if (!video || !videoUrl) return;

    let hls: Hls | null = null;
    isInitialSeekDone.current = false;

    let effectiveUrl = videoUrl;
    if (effectiveUrl.includes('.smil/') && (effectiveUrl.includes('_video.m3u8') || effectiveUrl.includes('.mp4_video.m3u8'))) {
      effectiveUrl = effectiveUrl.replace(/\.smil\/[^?]+/, '.smil/playlist.m3u8');
    }

    if (effectiveUrl.includes('.m3u8')) {
      if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true, lowLatencyMode: false });
        hls.loadSource(effectiveUrl);
        hls.attachMedia(video);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = effectiveUrl;
      }
    } else {
      video.src = effectiveUrl;
    }

    return () => {
      if (hls) hls.destroy();
    };
  }, [videoUrl, isYouTube, videoRef, isInitialSeekDone]);

  useEffect(() => {
    if (isYouTube) {
      if (ytPlayerRef.current && isYtReadyRef.current) {
        try {
          ytPlayerRef.current.setPlaybackRate?.(playbackSpeed);
        } catch {}
      }
    } else if (videoRef.current) {
      videoRef.current.playbackRate = playbackSpeed;
    }
  }, [playbackSpeed, isYouTube, ytPlayerRef, isYtReadyRef, videoRef]);

  useEffect(() => {
    const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, [setIsFullscreen]);
}
