import { useState, useEffect, useRef } from 'react';
import { useStore } from '../../store/useStore';
import { AudioEngine } from '../../services/AudioEngine';
import { useTimelineDrag } from '../../hooks/useTimelineDrag';
import styles from './Timeline.module.css';

import type { Phase } from '../../types';

export const Timeline = () => {
  const phases = useStore(state => state.phases);
  const currentPhaseId = useStore(state => state.currentPhaseId);
  const currentTrackId = useStore(state => state.currentTrackId);
  const playPhaseAtTime = useStore(state => state.playPhaseAtTime);
  const reorderPhases = useStore(state => state.reorderPhases);
  const removePhase = useStore(state => state.removePhase);
  const setPhaseMaxDuration = useStore(state => state.setPhaseMaxDuration);
  
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [resizingId, setResizingId] = useState<string | null>(null);
  const [resizingDuration, setResizingDuration] = useState<number | null>(null);

  const playheadRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  const getPhaseDuration = (phase: Phase) => {
    if (phase.maxDurationMinutes) return phase.maxDurationMinutes * 60;
    const trackSum = phase.tracks.reduce((acc, t) => acc + (t.maxDuration != null ? t.maxDuration : (t.duration || 0)), 0);
    return trackSum > 0 ? trackSum : 300; // 5 min fallback si está vacía
  };

  // Suma de duraciones efectivas de fragmento por pista (maxDuration ?? duration real)
  const getTracksCoverage = (phase: Phase) => {
    return phase.tracks.reduce((acc, t) => acc + (t.maxDuration != null ? t.maxDuration : (t.duration || 0)), 0);
  };
  
  const formatDuration = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    return `${m}m`;
  };

  const totalDuration = phases.reduce((acc, phase) => {
    const duration = phase.id === resizingId && resizingDuration !== null ? resizingDuration : getPhaseDuration(phase);
    return acc + duration;
  }, 0) || 1;

  // ─── Drag-to-Seek hook ──────────────────────────────────────────────────────
  const { isDraggingRef, isDragging, onPlayheadPointerDown, onTimelinePointerDown } = useTimelineDrag({
    trackRef,
    playheadRef,
    tooltipRef,
    totalDuration,
    phases,
    getPhaseDuration,
    onSeek: playPhaseAtTime,
  });

  const handleResizeStart = (e: React.MouseEvent, phase: Phase) => {
    e.stopPropagation();
    e.preventDefault();

    if (!trackRef.current) return;

    const trackWidth = trackRef.current.clientWidth;
    const initialTotalMins = totalDuration / 60;
    const pixelsPerMinute = trackWidth / initialTotalMins;

    const startX = e.clientX;
    const initialPhaseMins = getPhaseDuration(phase) / 60;

    setResizingId(phase.id);
    setResizingDuration(initialPhaseMins * 60);

    const onMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = moveEvent.clientX - startX;
      const deltaMins = deltaX / pixelsPerMinute;
      const newMins = Math.max(1, Math.round(initialPhaseMins + deltaMins));
      setResizingDuration(newMins * 60);
    };

    const onMouseUp = (upEvent: MouseEvent) => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      
      const deltaX = upEvent.clientX - startX;
      const deltaMins = deltaX / pixelsPerMinute;
      const newMins = Math.max(1, Math.round(initialPhaseMins + deltaMins));
      
      setPhaseMaxDuration(phase.id, newMins);
      setResizingId(null);
      setResizingDuration(null);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  const handleDeletePhase = (e: React.MouseEvent, phase: Phase) => {
    e.stopPropagation();
    removePhase(phase.id);
  };

  useEffect(() => {
    let animationFrameId: number;
    const engine = AudioEngine.getInstance();

    const updatePlayhead = () => {
      // ── Pausa el loop mientras el usuario arrastra ─────────────────────────
      if (isDraggingRef.current) {
        animationFrameId = requestAnimationFrame(updatePlayhead);
        return;
      }

      if (!currentPhaseId) return;

      const currentPhaseIndex = phases.findIndex(p => p.id === currentPhaseId);
      if (currentPhaseIndex === -1) return;

      let elapsedGlobal = 0;
      for (let i = 0; i < currentPhaseIndex; i++) {
        elapsedGlobal += getPhaseDuration(phases[i]);
      }

      const currentPhase = phases[currentPhaseIndex];
      let elapsedInPhase = 0;
      let foundCurrent = false;
      const engineTime = engine.getCurrentTime();

      for (const track of currentPhase.tracks) {
        const trackDuration = track.maxDuration != null ? track.maxDuration : (track.duration || 0);
        if (track.id === currentTrackId) {
          const startSecond = (track.startMinute || 0) * 60;
          const trackElapsed = Math.min(Math.max(0, engineTime - startSecond), trackDuration);
          elapsedInPhase += trackElapsed;
          foundCurrent = true;
          break;
        } else if (!foundCurrent) {
          elapsedInPhase += trackDuration;
        }
      }

      // Clamp to tracks coverage so the playhead never enters the uncovered (grey) zone
      const tracksCoverage = getTracksCoverage(currentPhase);
      elapsedGlobal += Math.min(elapsedInPhase, tracksCoverage);
      const percentage = (elapsedGlobal / totalDuration) * 100;

      if (playheadRef.current) {
        playheadRef.current.style.left = `${Math.min(100, Math.max(0, percentage))}%`;
      }

      animationFrameId = requestAnimationFrame(updatePlayhead);
    };

    if (currentPhaseId) {
      updatePlayhead();
    } else if (playheadRef.current) {
      playheadRef.current.style.left = '0%';
    }

    return () => cancelAnimationFrame(animationFrameId);
  }, [phases, currentPhaseId, currentTrackId, totalDuration, isDraggingRef]);

  // markers every hour (3600 seconds)
  const totalHours = Math.ceil((totalDuration / 60) / 60);
  const markers = Array.from({ length: totalHours + 1 }).map((_, i) => i * 3600);

  return (
    <div className={styles.container}>
      <div className={styles.headerRow}>
        <h2>Línea de Tiempo</h2>
        <span className={styles.headerHelp}>Arrastra la aguja o la línea para buscar (Scrubbing)</span>
      </div>

      {/* Regla temporal — interactiva para scrubbing */}
      <div 
        className={styles.ruler} 
        onPointerDown={onTimelinePointerDown}
        title="Arrastra para buscar tiempo (Scrubbing)"
      >
        {markers.map(time => (
          <div key={time} className={styles.marker} style={{ left: `${(time / totalDuration) * 100}%` }}>
            <span>{Math.floor(time / 3600)}h</span>
          </div>
        ))}
      </div>

      {/* Pista principal de bloques */}
      <div 
        className={styles.track} 
        ref={trackRef}
        onPointerDown={onTimelinePointerDown}
      >
        {/* Playhead — interactivo con drag */}
        <div
          ref={playheadRef}
          className={`${styles.playhead} ${isDragging ? styles.playheadDragging : ''}`}
          onPointerDown={onPlayheadPointerDown}
          title="Aguja de reproducción (Arrastra para buscar)"
        >
          {/* Tooltip de tiempo flotante — visible durante el drag */}
          <div ref={tooltipRef} className={styles.playheadTooltip} />
        </div>

        {phases.map((phase) => {
          const isActive = phase.id === currentPhaseId;
          const isDraggingPhase = phase.id === draggedId;
          const isResizing = phase.id === resizingId;
          
          const phaseDuration = isResizing && resizingDuration !== null ? resizingDuration : getPhaseDuration(phase);
          const widthPercent = (phaseDuration / totalDuration) * 100;
          
          let itemClass = styles.phaseBlock;
          if (isActive) itemClass += ` ${styles.active}`;
          if (isDraggingPhase) itemClass += ` ${styles.dragging}`;
          if (isResizing) itemClass += ` ${styles.resizing}`;

          return (
            <div 
              key={phase.id} 
              className={itemClass}
              style={{ width: `${widthPercent}%` }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedId && draggedId !== phase.id) {
                  reorderPhases(draggedId, phase.id);
                }
                setDraggedId(null);
              }}
            >
              {/* Grip para reordenar bloques */}
              <div 
                className={styles.reorderHandle}
                draggable
                onDragStart={(e) => {
                  e.stopPropagation();
                  setDraggedId(phase.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragEnd={() => setDraggedId(null)}
                onPointerDown={(e) => e.stopPropagation()}
                title="Arrastrar para reordenar bloque"
              >
                <svg width="10" height="10" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M4 4h2v2H4V4zm6 0h2v2h-2V4zM4 7h2v2H4V7zm6 0h2v2h-2V7zm-6 3h2v2H4v-2zm6 0h2v2h-2v-2z" />
                </svg>
              </div>

              {/* Botón para eliminar bloque entero del timeline */}
              <button
                type="button"
                className={styles.deletePhaseBtn}
                onClick={(e) => handleDeletePhase(e, phase)}
                onPointerDown={(e) => e.stopPropagation()}
                onMouseDown={(e) => e.stopPropagation()}
                title={`Eliminar bloque "${phase.displayName}"`}
              >
                <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              </button>

              <div className={styles.content}>
                <span className={styles.phaseName}>{phase.displayName}</span>
                <span className={styles.phaseDuration}>{formatDuration(phaseDuration)}</span>
              </div>

              {/* Zona sin cobertura de audio */}
              {(() => {
                const covered = getTracksCoverage(phase);
                const total = phaseDuration;
                if (covered < total && total > 0) {
                  const uncoveredPct = ((total - covered) / total) * 100;
                  return (
                    <div
                      className={styles.uncoveredZone}
                      style={{ width: `${uncoveredPct}%` }}
                      title={`${formatDuration(total - covered)} sin pistas de audio`}
                    />
                  );
                }
                return null;
              })()}

              {/* Handle para redimensionar duración máxima */}
              <div 
                className={styles.resizeHandle} 
                onMouseDown={(e) => handleResizeStart(e, phase)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                title="Arrastrar para ajustar duración"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
