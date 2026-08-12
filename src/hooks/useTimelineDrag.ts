import { useRef, useState, useCallback } from 'react';
import type { Phase } from '../types';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SeekTarget {
  phaseId: string;
  timeInPhaseSeconds: number;
}

interface UseTimelineDragOptions {
  trackRef: React.RefObject<HTMLDivElement>;
  playheadRef: React.RefObject<HTMLDivElement>;
  tooltipRef: React.RefObject<HTMLDivElement>;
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
  /** Handler a colocar en onPointerDown del playhead */
  onPlayheadPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
}

// ─── Utilities ────────────────────────────────────────────────────────────────

/** Formatea segundos → "HH:MM:SS" o "MM:SS" */
function formatTime(seconds: number): string {
  const s = Math.floor(seconds);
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
        timeInPhaseSeconds: Math.max(0, absoluteSeconds - accumulated),
      };
    }
    accumulated += d;
  }

  // Fallback: última fase, al final
  const lastPhase = phases[phases.length - 1];
  return {
    phaseId: lastPhase.id,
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

  const onPlayheadPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      // Solo botón primario (izquierdo) o touch
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      e.preventDefault();
      e.stopPropagation(); // evitar que dispare handlePhaseClick del phaseBlock

      const el = e.currentTarget as HTMLDivElement;

      // Captura el pointer: todos los eventos futuros (incluso fuera del contenedor)
      // se entregarán a este elemento
      el.setPointerCapture(e.pointerId);

      isDraggingRef.current = true;
      setIsDragging(true);

      // Deshabilitar user-select en el track para evitar selección de texto
      if (trackRef.current) {
        trackRef.current.style.userSelect = 'none';
      }

      // ── onPointerMove: DOM directo, CERO re-renders ───────────────────────
      const handlePointerMove = (moveEvent: PointerEvent) => {
        if (!isDraggingRef.current) return;
        if (!trackRef.current || !playheadRef.current) return;

        const rect = trackRef.current.getBoundingClientRect();
        const rawPct = (moveEvent.clientX - rect.left) / rect.width;
        const pct = Math.min(1, Math.max(0, rawPct));

        // Mover la aguja directamente en el DOM
        playheadRef.current.style.left = `${pct * 100}%`;

        // Actualizar tooltip de tiempo
        if (tooltipRef.current) {
          const absoluteSeconds = pct * totalDuration;
          tooltipRef.current.textContent = formatTime(absoluteSeconds);

          // Posicionar el tooltip centrado sobre la aguja, con clamp para no salir
          const tooltipWidth = tooltipRef.current.offsetWidth;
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

      // ── onPointerUp: único commit al estado global ────────────────────────
      const handlePointerUp = (upEvent: PointerEvent) => {
        isDraggingRef.current = false;
        setIsDragging(false);

        // Restaurar user-select
        if (trackRef.current) {
          trackRef.current.style.userSelect = '';
        }

        // Ocultar tooltip
        if (tooltipRef.current) {
          tooltipRef.current.style.opacity = '0';
        }

        // Limpiar listeners del elemento capturado
        el.removeEventListener('pointermove', handlePointerMove);
        el.removeEventListener('pointerup', handlePointerUp);
        el.removeEventListener('pointercancel', handlePointerUp);

        if (!trackRef.current) return;

        const rect = trackRef.current.getBoundingClientRect();
        const rawPct = (upEvent.clientX - rect.left) / rect.width;
        const pct = Math.min(1, Math.max(0, rawPct));

        const target = resolveSeekTarget(pct, phases, getPhaseDuration, totalDuration);
        if (target) {
          // Único call al store: dispara seek + posible cambio de fase
          onSeek(target.phaseId, target.timeInPhaseSeconds);
        }
      };

      // Adjuntar listeners al elemento capturado
      el.addEventListener('pointermove', handlePointerMove);
      el.addEventListener('pointerup', handlePointerUp);
      el.addEventListener('pointercancel', handlePointerUp);
    },
    // totalDuration, phases y getPhaseDuration se leen en el closure de handlePointerUp.
    // Se incluyen como deps para que el callback siempre cierre sobre valores frescos.
    [totalDuration, phases, getPhaseDuration, onSeek],
  );

  return { isDraggingRef, isDragging, onPlayheadPointerDown };
}
