import React, { useRef, useState, useEffect } from 'react';
import styles from './TrackTimelineBand.module.css';

interface Props {
  /** Segundo de inicio del fragmento dentro del track */
  startSecond: number;
  /** Duración del fragmento en segundos */
  fragmentDuration: number;
  /** Duración total real del audio (límite máximo de la banda) */
  trackDurationSeconds: number;
  onChange: (startSecond: number, fragmentDuration: number) => void;
}

const formatSeconds = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.round(s % 60);
  return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
};

export const TrackTimelineBand: React.FC<Props> = ({
  startSecond,
  fragmentDuration,
  trackDurationSeconds,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  const [localStart, setLocalStart] = useState(startSecond);
  const [localDuration, setLocalDuration] = useState(fragmentDuration);
  const [isInteracting, setIsInteracting] = useState(false);

  const stateRef = useRef({ start: startSecond, duration: fragmentDuration });

  useEffect(() => {
    if (!isInteracting) {
      setLocalStart(startSecond);
      setLocalDuration(fragmentDuration);
      stateRef.current = { start: startSecond, duration: fragmentDuration };
    }
  }, [startSecond, fragmentDuration, isInteracting]);

  const handlePointerDown = (e: React.PointerEvent, type: 'drag' | 'resizeLeft' | 'resizeRight') => {
    e.stopPropagation();
    e.preventDefault();

    const container = containerRef.current;
    if (!container) return;

    setIsInteracting(true);

    const startX = e.clientX;
    const initialStart = localStart;
    const initialDuration = localDuration;
    const containerWidth = container.getBoundingClientRect().width;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const deltaX = moveEvent.clientX - startX;
      // deltaX en píxeles → delta en segundos
      const deltaSeconds = (deltaX / containerWidth) * trackDurationSeconds;

      let newStart = initialStart;
      let newDuration = initialDuration;

      if (type === 'drag') {
        newStart = initialStart + deltaSeconds;
        newStart = Math.max(0, Math.min(newStart, trackDurationSeconds - initialDuration));
      } else if (type === 'resizeRight') {
        newDuration = initialDuration + deltaSeconds;
        newDuration = Math.max(1, Math.min(newDuration, trackDurationSeconds - initialStart));
      } else if (type === 'resizeLeft') {
        newStart = initialStart + deltaSeconds;
        newDuration = initialDuration - deltaSeconds;

        if (newStart < 0) {
          newDuration = initialDuration + initialStart;
          newStart = 0;
        }
        if (newDuration < 1) {
          newStart = initialStart + initialDuration - 1;
          newDuration = 1;
        }
      }

      const rounded = {
        start: Math.round(newStart),
        duration: Math.round(newDuration),
      };
      stateRef.current = rounded;
      setLocalStart(rounded.start);
      setLocalDuration(rounded.duration);
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      setIsInteracting(false);
      onChange(stateRef.current.start, stateRef.current.duration);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const safeMax = trackDurationSeconds > 0 ? trackDurationSeconds : 1;
  const leftPercent = (localStart / safeMax) * 100;
  const widthPercent = (localDuration / safeMax) * 100;

  const endSecond = localStart + localDuration;

  return (
    <div className={styles.timelineContainer} ref={containerRef}>
      {/* Marcas de cuartos */}
      <div className={styles.timelineBackground}>
        {[...Array(5)].map((_, i) => (
          <div key={i} className={styles.gridMark} style={{ left: `${i * 25}%` }} />
        ))}
      </div>

      <div
        className={`${styles.band} ${isInteracting ? styles.interacting : ''}`}
        style={{ left: `${leftPercent}%`, width: `${widthPercent}%` }}
        onPointerDown={(e) => handlePointerDown(e, 'drag')}
      >
        <div
          className={styles.resizeHandleLeft}
          onPointerDown={(e) => handlePointerDown(e, 'resizeLeft')}
        />
        <div className={styles.bandContent}>
          {formatSeconds(localStart)} – {formatSeconds(endSecond)}
        </div>
        <div
          className={styles.resizeHandleRight}
          onPointerDown={(e) => handlePointerDown(e, 'resizeRight')}
        />
      </div>
    </div>
  );
};
