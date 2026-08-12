import { useStore } from '../../store/useStore';
import { SortableTrackItem } from './SortableTrackItem';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import styles from './PlaylistSidebar.module.css';

const DynamicVolumeIcon = ({ volume }: { volume: number }) => {
  if (volume === 0) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <line x1="23" y1="9" x2="17" y2="15"></line>
        <line x1="17" y1="9" x2="23" y2="15"></line>
      </svg>
    );
  } else if (volume <= 0.25) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 5 0 0 1 0 7.07"></path>
      </svg>
    );
  } else if (volume <= 0.75) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 10 10 0 0 1 0 14.14"></path>
      </svg>
    );
  } else {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 10 10 0 0 1 0 14.14"></path>
        <path d="M22 2a14.5 14.5 0 0 1 0 20"></path>
      </svg>
    );
  }
};

export function PlaylistSidebar() {
  const { phases, currentPhaseId, currentTrackId, removeTrack, reorderTracks, playTrack, setPhaseVolume, setPhaseMaxDuration } = useStore();

  const currentPhase = phases.find((p) => p.id === currentPhaseId);

  // Cobertura de audio: suma de fragmentos efectivos vs. límite máximo
  const tracksSum = currentPhase
    ? currentPhase.tracks.reduce((acc, t) => acc + (t.maxDuration != null ? t.maxDuration : (t.duration || 0)), 0)
    : 0;
  const maxSeconds = currentPhase?.maxDurationMinutes
    ? currentPhase.maxDurationMinutes * 60
    : null;
  const coveragePct = maxSeconds && maxSeconds > 0
    ? Math.min(100, Math.round((tracksSum / maxSeconds) * 100))
    : null;
  const uncoveredSeconds = maxSeconds ? Math.max(0, maxSeconds - tracksSum) : 0;

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (!over || !currentPhaseId || !currentPhase) return;

    if (active.id !== over.id) {
      const oldIndex = currentPhase.tracks.findIndex((t) => t.id === active.id);
      const newIndex = currentPhase.tracks.findIndex((t) => t.id === over.id);
      
      reorderTracks(currentPhaseId, oldIndex, newIndex);
    }
  };

  const handleRemoveTrack = (trackId: string) => {
    if (currentPhaseId) {
      removeTrack(currentPhaseId, trackId);
    }
  };

  const handlePlayTrack = (trackId: string) => {
    if (currentPhaseId) {
      playTrack(currentPhaseId, trackId);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (currentPhaseId) {
      setPhaseVolume(currentPhaseId, parseFloat(e.target.value));
    }
  };

  const handleMaxDurationChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (currentPhaseId) {
      const val = e.target.value ? parseInt(e.target.value, 10) : undefined;
      setPhaseMaxDuration(currentPhaseId, val && !isNaN(val) ? val : undefined);
    }
  };

  if (!currentPhase) {
    return (
      <div className={styles.sidebarContainer}>
        <div className={styles.header}>
          <h2>Playlist</h2>
          <p>Selecciona una fase</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.sidebarContainer}>
      <div className={styles.header}>
        <div className={styles.headerTop}>
          <h2>{currentPhase.displayName}</h2>
          <div className={styles.headerMeta}>
            <span className={styles.trackCount}>{currentPhase.tracks.length} pista(s)</span>
            {coveragePct !== null && (
              <span
                className={`${styles.coverageBadge} ${
                  coveragePct >= 100
                    ? styles.coverageFull
                    : coveragePct >= 70
                    ? styles.coverageWarn
                    : styles.coverageLow
                }`}
                title={
                  coveragePct >= 100
                    ? 'Playlist completa: cubre todo el tiempo máximo'
                    : `Faltan ${Math.floor(uncoveredSeconds / 60)}m ${uncoveredSeconds % 60}s sin pistas de audio`
                }
              >
                {coveragePct >= 100 ? (
                  <>✓ Cubierto</>
                ) : (
                  <>⚠ {coveragePct}%</>
                )}
              </span>
            )}
          </div>
        </div>
        
        <div className={styles.controlsGroup}>
          <div className={styles.controlRow}>
            <label htmlFor="limitInput">Límite (min):</label>
            <input 
              id="limitInput"
              type="number" 
              min="1"
              placeholder="0"
              value={currentPhase.maxDurationMinutes || ''} 
              onChange={handleMaxDurationChange}
              className={styles.limitInput}
              title="Límite máximo en minutos"
            />
          </div>
          
          <div className={styles.controlRow}>
            <label>Volumen:</label>
            <div className={styles.volumeWrapper}>
              <DynamicVolumeIcon volume={currentPhase.volume ?? 1.0} />
              <input 
                type="range" 
                min="0" 
                max="1" 
                step="0.01" 
                value={currentPhase.volume ?? 1.0} 
                onChange={handleVolumeChange} 
                className={styles.volumeSlider}
                title="Volumen de la fase"
              />
            </div>
          </div>
        </div>
      </div>

      <div className={styles.trackList}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={currentPhase.tracks.map((t) => t.id)}
            strategy={verticalListSortingStrategy}
          >
            {currentPhase.tracks.map((track) => (
              <SortableTrackItem
                key={track.id}
                track={track}
                isPlaying={track.id === currentTrackId}
                onRemove={() => handleRemoveTrack(track.id)}
                onPlay={() => handlePlayTrack(track.id)}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
    </div>
  );
}
