import { useStore } from '../../store/useStore';
import { ProgressBar } from '../ui/ProgressBar';
import styles from './PlayerControls.module.css';

const PlayIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="5 3 19 12 5 21 5 3"></polygon>
  </svg>
);

const PauseIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="4" width="4" height="16"></rect>
    <rect x="14" y="4" width="4" height="16"></rect>
  </svg>
);

const NextIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="5 4 15 12 5 20 5 4"></polygon>
    <line x1="19" y1="5" x2="19" y2="19"></line>
  </svg>
);

const VolumeIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
    <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
  </svg>
);

const CrossfadeIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M16 3h5v5"></path>
    <path d="M4 20L21 3"></path>
    <path d="M21 16v5h-5"></path>
    <path d="M15 15l6 6"></path>
    <path d="M4 4l5 5"></path>
  </svg>
);

const FadeOutIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
    <line x1="18" y1="8" x2="18" y2="16"></line>
    <polyline points="15 13 18 16 21 13"></polyline>
  </svg>
);

const PrevIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <polygon points="19 20 9 12 19 4 19 20"></polygon>
    <line x1="5" y1="19" x2="5" y2="5"></line>
  </svg>
);

const StopIcon = () => (
  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="6" y="6" width="12" height="12"></rect>
  </svg>
);

export const PlayerControls = () => {
  const playbackStatus = useStore(state => state.playbackStatus);
  const volume = useStore(state => state.volume);
  const pause = useStore(state => state.pause);
  const resume = useStore(state => state.resume);
  const playNextTrack = useStore(state => state.playNextTrack);
  const playPreviousTrack = useStore(state => state.playPreviousTrack);
  const stopPlayback = useStore(state => state.stopPlayback);
  const triggerFadeOut = useStore(state => state.triggerFadeOut);
  const setVolume = useStore(state => state.setVolume);
  const crossfadeDuration = useStore(state => state.crossfadeDuration);
  const setCrossfadeDuration = useStore(state => state.setCrossfadeDuration);

  return (
    <div className={styles.container}>
      <div className={styles.playbackControls}>
        <button className={styles.btnSecondary} onClick={playPreviousTrack} aria-label="Previous track" title="Previous">
          <PrevIcon />
        </button>
        {playbackStatus === 'PLAYING' ? (
          <button className={styles.btnPrimary} onClick={pause} aria-label="Pause" title="Pause">
            <PauseIcon />
          </button>
        ) : (
          <button className={styles.btnPrimary} onClick={resume} aria-label="Play" title="Play">
            <PlayIcon />
          </button>
        )}
        <button className={styles.btnSecondary} onClick={stopPlayback} aria-label="Stop playback" title="Stop">
          <StopIcon />
        </button>
        <button className={styles.btnSecondary} onClick={playNextTrack} aria-label="Next track" title="Next">
          <NextIcon />
        </button>
      </div>
      
      <div className={styles.progressContainer}>
        <ProgressBar />
      </div>

      <div className={styles.actions}>
        <div className={styles.volumeControl}>
          <div className={styles.labelGroup}>
            <VolumeIcon />
            <span className={styles.volumeLabel}>Vol: {Math.round(volume * 100)}%</span>
          </div>
          <input 
            type="range" 
            min="0" 
            max="1" 
            step="0.01" 
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            className={styles.volumeSlider}
          />
        </div>
        <div className={styles.volumeControl}>
          <div className={styles.labelGroup}>
            <CrossfadeIcon />
            <span className={styles.volumeLabel}>Fade: {crossfadeDuration}s</span>
          </div>
          <input 
            type="range" 
            min="1" 
            max="10" 
            step="1" 
            value={crossfadeDuration}
            onChange={(e) => setCrossfadeDuration(parseInt(e.target.value))}
            className={styles.volumeSlider}
          />
        </div>
        <button className={styles.btnDanger} onClick={() => triggerFadeOut(3)}>
          <FadeOutIcon /> Fade Out
        </button>
      </div>
    </div>
  );
};
