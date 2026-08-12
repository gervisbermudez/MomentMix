import { useEffect, useRef, useState } from 'react';
import { useStore } from '../../store/useStore';
import { AudioEngine } from '../../services/AudioEngine';
import { TrackTimelineBand } from './TrackTimelineBand';
import styles from './TrackList.module.css';

const EditIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
  </svg>
);

export const TrackList = () => {
  const phases = useStore(state => state.phases);
  const currentPhaseId = useStore(state => state.currentPhaseId);
  const currentTrackId = useStore(state => state.currentTrackId);
  const playbackStatus = useStore(state => state.playbackStatus);
  const pause = useStore(state => state.pause);
  const resume = useStore(state => state.resume);
  const addTracks = useStore(state => state.addTracks);

  const currentPhase = phases.find(p => p.id === currentPhaseId);
  const textRef = useRef<HTMLDivElement>(null);

  // Banda activa en modo edición (solo una a la vez — acordeón exclusivo)
  const [activeBandId, setActiveBandId] = useState<string | null>(null);
  // Ref del timer de auto-cierre por inactividad (10 s)
  const bandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const AUTO_CLOSE_MS = 10_000;

  const clearBandTimer = () => {
    if (bandTimerRef.current !== null) {
      clearTimeout(bandTimerRef.current);
      bandTimerRef.current = null;
    }
  };

  const startBandTimer = () => {
    clearBandTimer();
    bandTimerRef.current = setTimeout(() => {
      setActiveBandId(null);
    }, AUTO_CLOSE_MS);
  };

  /** Llama esto desde onChange de la banda para reiniciar el countdown */
  const resetBandTimer = () => startBandTimer();

  const toggleBand = (trackId: string) => {
    setActiveBandId(prev => {
      if (prev === trackId) {
        // Misma pista → cerrar
        clearBandTimer();
        return null;
      }
      // Otra pista o ninguna → abrir y arrancar timer
      startBandTimer();
      return trackId;
    });
  };

  // Limpiar timer al desmontar
  useEffect(() => () => clearBandTimer(), []);

  useEffect(() => {
    let animationFrameId: number;
    const engine = AudioEngine.getInstance();
    
    const updateProgress = () => {
      if (!currentPhase) return;
      
      const currentTime = engine.getCurrentTime();
      // Total = suma de fragmentos configurados (maxDuration si existe, si no toda la duración del track)
      let totalTime = 0;
      let remainingTime = 0;
      let foundCurrent = false;

      for (const track of currentPhase.tracks) {
        // Duración efectiva del fragmento de esta pista
        const effectiveDuration = track.maxDuration != null ? track.maxDuration : (track.duration || 0);
        totalTime += effectiveDuration;

        if (track.id === currentTrackId) {
          foundCurrent = true;
          const startSecond = (track.startMinute || 0) * 60;
          const trackElapsed = Math.min(Math.max(0, currentTime - startSecond), effectiveDuration);
          remainingTime += Math.max(0, effectiveDuration - trackElapsed);
        } else if (foundCurrent) {
          remainingTime += effectiveDuration;
        }
      }

      const elapsedTime = totalTime - remainingTime;

      if (currentPhase.maxDurationMinutes && currentPhase.maxDurationMinutes > 0) {
        const maxDurationSeconds = currentPhase.maxDurationMinutes * 60;
        if (elapsedTime >= maxDurationSeconds) {
          const state = useStore.getState();
          if (state.playbackStatus === 'PLAYING') {
            state.triggerStopFadeOut();
          }
        }
      }

      const formatTime = (seconds: number) => {
        if (isNaN(seconds) || seconds < 0) seconds = 0;
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
      };

      if (textRef.current) {
        let text = `Total: ${formatTime(totalTime)} | Restante: ${formatTime(remainingTime)}`;
        if (currentPhase.maxDurationMinutes) {
          text += ` / Máx: ${currentPhase.maxDurationMinutes}m`;
        }
        textRef.current.innerText = text;
      }

      animationFrameId = requestAnimationFrame(updateProgress);
    };
    
    updateProgress();
    return () => cancelAnimationFrame(animationFrameId);
  }, [currentPhase, currentTrackId]);

  const togglePlayPause = () => {
    if (playbackStatus === 'PLAYING') {
      pause();
    } else {
      resume();
    }
  };

  const handleAddTrack = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0 && currentPhaseId) {
      addTracks(currentPhaseId, Array.from(e.target.files));
      e.target.value = '';
    }
  };

  if (!currentPhase) {
    return (
      <div className={styles.container}>
        <div className={styles.empty}>Selecciona una fase en el timeline</div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <h2>{currentPhase.displayName}</h2>
        <div ref={textRef} className={styles.timeInfo}>Total: 00:00:00 | Restante: 00:00:00</div>
      </div>
      <div className={styles.list}>
        {currentPhase.tracks.map(track => {
          // Duración total del audio en segundos (límite máximo de la banda)
          const trackDurationSec = track.duration || 0;
          // Fragmento activo: por defecto toda la pista
          const fragmentStart = (track.startMinute || 0) * 60;
          const fragmentDuration = track.maxDuration != null
            ? track.maxDuration
            : trackDurationSec;

          const isBandOpen = activeBandId === track.id;

          return (
            <div
              key={track.id}
              className={`${styles.trackItem} ${track.id === currentTrackId ? styles.active : ''}`}
            >
              <div className={styles.trackHeader}>
                <div className={styles.trackTitleGroup}>
                  <span className={styles.trackTitle}>{track.title}</span>
                  {/* Badge de configuración custom de tiempo */}
                  {(fragmentStart > 0 || track.maxDuration != null) && (
                    <span className={styles.trimBadge} title="Este track tiene un fragmento de reproducción personalizado">
                      {fragmentStart > 0 && (
                        <span className={styles.trimChip}>
                          ⏵ {Math.floor(fragmentStart / 60)}:{String(Math.round(fragmentStart % 60)).padStart(2, '0')}
                        </span>
                      )}
                      {track.maxDuration != null && (
                        <span className={styles.trimChip}>
                          ⏱ {Math.round(track.maxDuration)}s
                        </span>
                      )}
                    </span>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span className={styles.statusIndicator}>{track.status}</span>

                  {/* Botón editar banda */}
                  <button
                    className={`${styles.trackControlBtn} ${isBandOpen ? styles.editBtnActive : ''}`}
                    onClick={() => toggleBand(track.id)}
                    title={isBandOpen ? 'Ocultar editor de fragmento' : 'Editar fragmento de reproducción'}
                    aria-pressed={isBandOpen}
                  >
                    <EditIcon />
                  </button>

                  {/* Botón play/pause */}
                  <button
                    className={styles.trackControlBtn}
                    onClick={() => {
                      if (track.id === currentTrackId) {
                        togglePlayPause();
                      } else {
                        useStore.getState().playTrack(currentPhase.id, track.id);
                      }
                    }}
                    title={track.id === currentTrackId && playbackStatus === 'PLAYING' ? 'Pausar' : 'Reproducir'}
                  >
                    {track.id === currentTrackId && playbackStatus === 'PLAYING' ? (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
                    ) : (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                    )}
                  </button>
                </div>
              </div>

              {/* Banda de fragmento: visible solo si isBandOpen */}
              {isBandOpen && trackDurationSec > 0 && (
                <div className={styles.bandWrapper}>
                  <TrackTimelineBand
                    startSecond={fragmentStart}
                    fragmentDuration={fragmentDuration}
                    trackDurationSeconds={trackDurationSec}
                    onChange={(startSec, durSec) => {
                      resetBandTimer(); // Reinicia el auto-cierre al interactuar
                      useStore.getState().setTrackConfig(currentPhase.id, track.id, {
                        startMinute: startSec / 60,
                        maxDuration: durSec,
                      });
                    }}
                  />
                  <div className={styles.bandHint}>
                    Fragmento: {Math.floor(fragmentStart / 60)}:{String(Math.round(fragmentStart % 60)).padStart(2, '0')} – {Math.floor((fragmentStart + fragmentDuration) / 60)}:{String(Math.round((fragmentStart + fragmentDuration) % 60)).padStart(2, '0')} &nbsp;·&nbsp; {Math.round(fragmentDuration)}s de {Math.round(trackDurationSec)}s
                  </div>
                </div>
              )}

              {isBandOpen && trackDurationSec === 0 && (
                <div className={styles.bandHint}>Duración no disponible aún (cargando audio…)</div>
              )}
            </div>
          );
        })}
        <div className={styles.addTrackContainer}>
          <input
            type="file"
            id={`add-track-${currentPhase.id}`}
            multiple
            accept="audio/*"
            className={styles.fileInput}
            onChange={handleAddTrack}
          />
          <label htmlFor={`add-track-${currentPhase.id}`} className={styles.addTrackBtn}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            Añadir Pista
          </label>
        </div>
      </div>
    </div>
  );
};
