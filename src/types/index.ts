export type PlaybackStatus = 'IDLE' | 'PLAYING' | 'PAUSED' | 'CROSSFADING' | 'FADING_OUT' | 'FADING_STOP';

export interface Track {
  id: string;
  filename: string;
  title: string;
  fileRef: File;
  duration?: number;
  status: 'PENDING' | 'PLAYING' | 'FINISHED';
  startMinute?: number;
  maxDuration?: number;
}

export interface Phase {
  id: string;
  folderName: string;
  displayName: string;
  tracks: Track[];
  isActive: boolean;
  volume?: number; // 0.0 to 1.0
  maxDurationMinutes?: number; // in minutes
}

export interface AudioState {
  masterPhases: Phase[];
  phases: Phase[];
  currentPhaseId: string | null;
  currentTrackId: string | null;
  playbackStatus: PlaybackStatus;
  volume: number;
  crossfadeDuration: number; // in seconds
  seekTarget: number | null;
}

export interface AudioActions {
  initPhases: (phases: Phase[], projectName: string) => void;
  loadPhases: (phases: Phase[], projectName: string) => void;
  playPhase: (phaseId: string) => void;
  playPhaseAtTime: (phaseId: string, timeInPhaseSeconds: number) => void;
  playTrack: (phaseId: string, trackId: string) => void;
  playNextTrack: () => void;
  playPreviousTrack: () => void;
  pause: () => void;
  resume: () => void;
  triggerFadeOut: (durationMs: number) => void;
  triggerStopFadeOut: () => void;
  setVolume: (volume: number) => void;
  setPhaseVolume: (phaseId: string, volume: number) => void;
  setCrossfadeDuration: (seconds: number) => void;
  reorderPhases: (draggedId: string, targetId: string) => void;
  removeTrack: (phaseId: string, trackId: string) => void;
  reorderTracks: (phaseId: string, oldIndex: number, newIndex: number) => void;
  setPhaseMaxDuration: (phaseId: string, minutes: number | undefined) => void;
  stopPlayback: () => void;
  addTracks: (phaseId: string, files: File[]) => void;
  playNextPhase: () => void;
  playPreviousPhase: () => void;
  removePhase: (phaseId: string) => void;
  selectPhase: (phaseId: string) => void;
  setTrackConfig: (phaseId: string, trackId: string, config: { startMinute?: number, maxDuration?: number }) => void;
  exportConfig: () => string | null;
  importConfig: (jsonString: string) => void;
  clearPhases: () => void;
}

export type MomentMixStore = AudioState & AudioActions;
