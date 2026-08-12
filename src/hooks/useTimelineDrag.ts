import { useRef, useState, useCallback } from 'react';
import type { Phase } from '../types';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SeekTarget {
  phaseId: string;
  phaseName: string;
  timeInPhaseSeconds: number;
}

interface UseTimelineDragOptions {
  trackRef: React.RefObject<HTMLDivElement | null>;
  playheadRef: React.RefObject<HTMLDivElement | null>;
  tooltipRef: React.RefObject<HTMLDivElement | null>;
  totalDuration: number;
  phases: Phase[];
  getPhaseDuration: (phase: Phase) => number;
  onSeek: (phaseId: string, timeInPhaseSeconds: number) => void;
}

interface UseTimelineDragReturn {
  /** Exponer al rAF loop para que pause la escritura en el DOM */
  isDraggingRef: React.RefObject<boolean>;
  /** Estado LOCAL (2 renders por drag) — sólo para clases CSS del cursor */
  isDragging: boolean;
  /** Handler a colocar en onPointerDown del playhead o del contenedor de la línea de tiempo */
  onPlayheadPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onTimelinePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

/** Formatea segundos → "HH:MM:SS" o "MM:SS" */
function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/**
 * Dado un porcentaje (0–1) del timeline total, calcula a qué fase
 * y a qué segundo dentro de esa fase corresponde.
 */
function resolveSeekTarget(
  pct: number,
  phases: Phase[],
  getPhaseDuration: (p: Phase) => number,
  totalDuration: number,
): SeekTarget | null {
  if (phases.length === 0) return null;

  const absoluteSeconds = pct * totalDuration;
  let accumulated = 0;

  for (const phase of phases) {
    const d = getPhaseDuration(phase);
    if (accumulated + d >= absoluteSeconds) {
      return {
        phaseId: phase.id,
        phaseName: phase.displayName,
        timeInPhaseSeconds: Math.max(0, absoluteSeconds - accumulated),
      };
    }
    accumulated += d;
  }

  // Fallback: última fase, al final
  const lastPhase = phases[phases.length - 1];
  return {
    phaseId: lastPhase.id,
    phaseName: lastPhase.displayName,
    timeInPhaseSeconds: getPhaseDuration(lastPhase),
  };
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useTimelineDrag({
  trackRef,
  playheadRef,
  tooltipRef,
  totalDuration,
  phases,
  getPhaseDuration,
  onSeek,
}: UseTimelineDragOptions): UseTimelineDragReturn {
  // Ref: consultada por el rAF loop — nunca dispara re-renders
  const isDraggingRef = useRef(false);

  // State local: 1 render al inicio + 1 al final del drag (sólo para cursor CSS)
  const [isDragging, setIsDragging] = useState(false);

  const startDrag = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Solo botón primario (izquierdo) o touch
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      e.preventDefault();
      e.stopPropagation();

      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);

      isDraggingRef.current = true;
      setIsDragging(true);

      if (trackRef.current) {
        trackRef.current.style.userSelect = 'none';
      }

      const updatePositionFromEvent = (clientX: number) => {
        if (!trackRef.current || !playheadRef.current) return;

        const rect = trackRef.current.getBoundingClientRect();
        const rawPct = (clientX - rect.left) / rect.width;
        const pct = Math.min(1, Math.max(0, rawPct));

        // Mover la aguja directamente en el DOM
        playheadRef.current.style.left = `${pct * 100}%`;

        // Actualizar tooltip de tiempo y fase
        if (tooltipRef.current) {
          const absoluteSeconds = pct * totalDuration;
          const target = resolveSeekTarget(pct, phases, getPhaseDuration, totalDuration);
          const phaseSuffix = target ? ` · ${target.phaseName}` : '';
          tooltipRef.current.textContent = `${formatTime(absoluteSeconds)}${phaseSuffix}`;

          const tooltipWidth = tooltipRef.current.offsetWidth || 80;
          const trackWidth = rect.width;
          const rawLeft = pct * trackWidth - tooltipWidth / 2;
          const clampedLeft = Math.min(
            Math.max(0, rawLeft),
            trackWidth - tooltipWidth,
          );
          tooltipRef.current.style.left = `${clampedLeft}px`;
          tooltipRef.current.style.opacity = '1';
        }
      };

      // Inmediatamente posicionar al presionar
      updatePositionFromEvent(e.clientX);

      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (!isDraggingRef.current) return;
        updatePositionFromEvent(moveEvent.clientX);
      };

      const handlePointerUp = (upEvent: PointerEvent) => {
        isDraggingRef.current = false;
        setIsDragging(false);

        if (trackRef.current) {
          trackRef.current.style.userSelect = '';
        }

        if (tooltipRef.current) {
          tooltipRef.current.style.opacity = '0';
        }

        el.removeEventListener('pointermove', handlePointerMove);
        el.removeEventListener('pointerup', handlePointerUp);
        el.removeEventListener('pointercancel', handlePointerUp);

        if (!trackRef.current) return;

        const rect = trackRef.current.getBoundingClientRect();
        const rawPct = (upEvent.clientX - rect.left) / rect.width;
        const pct = Math.min(1, Math.max(0, rawPct));

        const target = resolveSeekTarget(pct, phases, getPhaseDuration, totalDuration);
        if (target) {
          onSeek(target.phaseId, target.timeInPhaseSeconds);
        }
      };

      el.addEventListener('pointermove', handlePointerMove);
      el.addEventListener('pointerup', handlePointerUp);
      el.addEventListener('pointercancel', handlePointerUp);
    },
    [totalDuration, phases, getPhaseDuration, onSeek, trackRef, playheadRef, tooltipRef],
  );

  return {
    isDraggingRef,
    isDragging,
    onPlayheadPointerDown: startDrag,
    onTimelinePointerDown: startDrag,
  };
}
