import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Track } from '../../types';
import styles from './PlaylistSidebar.module.css';

interface SortableTrackItemProps {
  track: Track;
  isPlaying: boolean;
  onRemove: () => void;
  onPlay: () => void;
}

export function SortableTrackItem({ track, isPlaying, onRemove, onPlay }: SortableTrackItemProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: track.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${styles.trackItem} ${isPlaying ? styles.isPlaying : ''} ${
        isDragging ? styles.isDragging : ''
      }`}
      {...attributes}
      {...listeners}
    >
      <div className={styles.trackInfo}>
        <div className={styles.dragHandle}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            <path d="M4 6h8V4H4v2zm0 6h8v-2H4v2z" />
          </svg>
        </div>
        <span className={styles.trackTitle} title={track.title}>
          {track.title}
        </span>
      </div>
      <div className={styles.actions}>
        <button 
          className={styles.playButton} 
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          title="Reproducir pista"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
        </button>
        <button 
          className={styles.deleteButton} 
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          onPointerDown={(e) => e.stopPropagation()} // Prevent drag start when clicking delete
          title="Eliminar pista"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
    </div>
  );
}
