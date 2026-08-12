import { useEffect, useRef, useCallback } from 'react';
import { useStore } from '../../store/useStore';
import { AudioEngine } from '../../services/AudioEngine';
import styles from './ProgressBar.module.css';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatTime(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

/** Retorna la duración efectiva del fragmento de una pista:
 *  maxDuration (banda configurada) → duration real → 0
 *  FIX: antes usaba engine.getDuration() que devuelve la duración total del archivo.
 */
function getEffectiveDuration(track: { duration?: number; maxDuration?: number; startMinute?: number } | null | undefined): number {
  if (!track) return 0;
  if (track.maxDuration != null) return track.maxDuration;
  if (track.duration != null) return track.duration;
  return 0;
}

// ─── Animated music note icon ─────────────────────────────────────────────────

const MusicIcon = () => (
  <svg
    className={styles.musicIcon}
    width="14" height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </svg>
);

// ─── Component ────────────────────────────────────────────────────────────────

export const ProgressBar = () => {
  const fillRef      = useRef<HTMLDivElement>(null);
  const elapsedRef   = useRef<HTMLSpanElement>(null);
  const remainingRef = useRef<HTMLSpanElement>(null);
  const trackNameRef = useRef<HTMLSpanElement>(null);
  const barRef       = useRef<HTMLDivElement>(null);
  const thumbRef     = useRef<HTMLDivElement>(null);
  const isDraggingRef = useRef(false);

  // Track info from store — only for track name display and effective duration
  const phases         = useStore(state => state.phases);
  const currentPhaseId = useStore(state => state.currentPhaseId);
  const currentTrackId = useStore(state => state.currentTrackId);
  const playPhaseAtTime = useStore(state => state.playPhaseAtTime);

  // Derive current track object and its effective (fragment) duration
  const currentPhase = phases.find(p => p.id === currentPhaseId) ?? null;
  const currentTrack = currentPhase?.tracks.find(t => t.id === currentTrackId) ?? null;

  const currentTrackRef = useRef(currentTrack);
  currentTrackRef.current = currentTrack;
  const currentPhaseRef = useRef(currentPhase);
  currentPhaseRef.current = currentPhase;

  // ── rAF loop: reads AudioEngine and writes DOM directly ────────────────────
  useEffect(() => {
    let rafId: number;
    const engine = AudioEngine.getInstance();

    const update = () => {
      if (!isDraggingRef.current) {
        const track           = currentTrackRef.current;
        const currentTime     = engine.getCurrentTime();
        const effectiveDur    = getEffectiveDuration(track);
        // Fallback: if track has no config yet use engine duration
        const duration        = effectiveDur > 0 ? effectiveDur : (engine.getDuration() || 1);
        // Offset: from startMinute so elapsed is relative to fragment start
        const startOffset     = (track?.startMinute ?? 0) * 60;
        const rawElapsed      = currentTime - startOffset;
        const elapsed         = Math.min(duration, Math.max(0, rawElapsed));
        const pct             = duration > 0 ? Math.min(1, Math.max(0, elapsed / duration)) : 0;
        const remaining       = Math.max(0, duration - elapsed);

        if (fillRef.current)      fillRef.current.style.width       = `${pct * 100}%`;
        if (thumbRef.current)     thumbRef.current.style.left       = `${pct * 100}%`;
        if (elapsedRef.current)   elapsedRef.current.textContent    = formatTime(elapsed);
        if (remainingRef.current) remainingRef.current.textContent  = `-${formatTime(remaining)}`;
      }
      rafId = requestAnimationFrame(update);
    };

    update();
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Track name: updated via React render (only changes on track switch — not hot path)
  const trackTitle = currentTrack?.title ?? (currentPhase ? currentPhase.displayName : '—');

  // ── Drag scrubbing ─────────────────────────────────────────────────────────
  const onBarPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();

    const el = e.currentTarget as HTMLDivElement;
    el.setPointerCapture(e.pointerId);
    isDraggingRef.current = true;

    const commit = (clientX: number) => {
      if (!barRef.current) return;
      const rect = barRef.current.getBoundingClientRect();
      const pct  = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));

      // Update visuals immediately during drag
      if (fillRef.current)  fillRef.current.style.width  = `${pct * 100}%`;
      if (thumbRef.current) thumbRef.current.style.left  = `${pct * 100}%`;

      const track = currentTrackRef.current;
      const effectiveDur = getEffectiveDuration(track);
      const startOffset  = (track?.startMinute ?? 0) * 60;
      const duration     = effectiveDur > 0 ? effectiveDur : (AudioEngine.getInstance().getDuration() || 0);
      const timeInTrack  = pct * duration + startOffset;

      if (elapsedRef.current)   elapsedRef.current.textContent   = formatTime(pct * duration);
      if (remainingRef.current) remainingRef.current.textContent = `-${formatTime((1 - pct) * duration)}`;

      return { pct, timeInTrack };
    };

    // Seed position on initial down
    commit(e.clientX);

    const handleMove = (moveEvent: PointerEvent) => {
      commit(moveEvent.clientX);
    };

    const handleUp = (upEvent: PointerEvent) => {
      isDraggingRef.current = false;
      el.removeEventListener('pointermove', handleMove);
      el.removeEventListener('pointerup', handleUp);
      el.removeEventListener('pointercancel', handleUp);

      const result = commit(upEvent.clientX);
      const track = currentTrackRef.current;
      const phase = currentPhaseRef.current;
      if (!result || !phase || !track || !currentPhaseId) return;

      // Find which track in the phase the scrubbed time lands on
      const effectiveDur = getEffectiveDuration(track);
      const duration     = effectiveDur > 0 ? effectiveDur : (AudioEngine.getInstance().getDuration() || 0);
      const timeInFragment = result.pct * duration;

      // Calculate time within phase: add up preceding tracks' durations
      let timeBeforeThisTrack = 0;
      for (const t of phase.tracks) {
        if (t.id === track.id) break;
        timeBeforeThisTrack += (t.maxDuration != null ? t.maxDuration : (t.duration || 0));
      }
      const timeInPhase = timeBeforeThisTrack + timeInFragment;
      playPhaseAtTime(currentPhaseId, timeInPhase);
    };

    el.addEventListener('pointermove', handleMove);
    el.addEventListener('pointerup', handleUp);
    el.addEventListener('pointercancel', handleUp);
  }, [currentPhaseId, playPhaseAtTime]);

  return (
    <div className={styles.wrapper}>
      {/* ── Track name row ── */}
      <div className={styles.trackNameRow}>
        <MusicIcon />
        <span ref={trackNameRef} className={styles.trackName}>{trackTitle}</span>
      </div>

      {/* ── Progress row ── */}
      <div className={styles.container}>
        <span ref={elapsedRef} className={styles.timeText}>0:00</span>

        {/* Hit area for drag — wraps the visual bar */}
        <div
          ref={barRef}
          className={styles.barBackground}
          onPointerDown={onBarPointerDown}
        >
          <div ref={fillRef} className={styles.barFill} />
          {/* Draggable thumb knob */}
          <div ref={thumbRef} className={styles.thumb} />
        </div>

        <span ref={remainingRef} className={styles.timeRemaining}>-0:00</span>
      </div>
    </div>
  );
};
