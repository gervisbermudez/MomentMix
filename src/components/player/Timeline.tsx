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
  const setPhaseMaxDuration = useStore(state => state.setPhaseMaxDuration);
  
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [resizingId, setResizingId] = useState<string | null>(null);
  const [resizingDuration, setResizingDuration] = useState<number | null>(null);

  const playheadRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);

  const getPhaseDuration = (phase: Phase) => {
    if (phase.maxDurationMinutes) return phase.maxDurationMinutes * 60;
    const trackSum = phase.tracks.reduce((acc, t) => acc + (t.duration || 0), 0);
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
  const { isDraggingRef, isDragging, onPlayheadPointerDown } = useTimelineDrag({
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

  const handlePhaseClick = (e: React.MouseEvent<HTMLDivElement>, phase: Phase) => {
    if (draggedId || resizingId) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const percentage = clickX / rect.width;
    
    const phaseDurationSeconds = getPhaseDuration(phase);
    const timeInPhaseSeconds = percentage * phaseDurationSeconds;

    playPhaseAtTime(phase.id, timeInPhaseSeconds);
  };

  useEffect(() => {
    let animationFrameId: number;
    const engine = AudioEngine.getInstance();

    const updatePlayhead = () => {
      // ── Pausa el loop mientras el usuario arrastra ─────────────────────────
      // No sobreescribir la posición que el drag está controlando.
      // El loop sigue vivo (sigue llamando rAF) para retomar instantáneamente al soltar.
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
          elapsedInPhase += Math.min(engineTime, trackDuration);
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
  }, [phases, currentPhaseId, currentTrackId, totalDuration]);

  // markers every hour (3600 seconds)
  const totalHours = Math.ceil((totalDuration / 60) / 60);
  const markers = Array.from({ length: totalHours + 1 }).map((_, i) => i * 3600);

  return (
    <div className={styles.container}>
      <h2>Línea de Tiempo</h2>
      <div className={styles.ruler}>
        {markers.map(time => (
          <div key={time} className={styles.marker} style={{ left: `${(time / totalDuration) * 100}%` }}>
            <span>{Math.floor(time / 3600)}h</span>
          </div>
        ))}
      </div>
      <div className={styles.track} ref={trackRef}>
        {/* Playhead — ahora interactivo con drag */}
        <div
          ref={playheadRef}
          className={`${styles.playhead} ${isDragging ? styles.playheadDragging : ''}`}
          onPointerDown={onPlayheadPointerDown}
        >
          {/* Tooltip de tiempo flotante — visible sólo durante el drag */}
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
              draggable
              onDragStart={(e) => {
                setDraggedId(phase.id);
                e.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => setDraggedId(null)}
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
              onClick={(e) => handlePhaseClick(e, phase)}
            >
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
              <div 
                className={styles.resizeHandle} 
                onMouseDown={(e) => handleResizeStart(e, phase)}
                onClick={(e) => e.stopPropagation()}
              />
            </div>
          )
        })}
      </div>
    </div>
  );
};
