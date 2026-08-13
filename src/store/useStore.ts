import { create } from 'zustand';
import type { MomentMixStore, Phase, Track } from '../types';

let currentProjectName: string | null = null;

const saveStateToStorage = (state: MomentMixStore) => {
  if (!currentProjectName) return;
  const metadata = {
    volume: state.volume,
    crossfadeDuration: state.crossfadeDuration,
    phases: state.phases.map((p) => ({
      folderName: p.folderName,
      volume: p.volume ?? 1.0,
      maxDurationMinutes: p.maxDurationMinutes,
      tracks: p.tracks.map((t) => ({ 
        filename: t.filename, 
        startMinute: t.startMinute, 
        maxDuration: t.maxDuration 
      })),
    })),
  };
  localStorage.setItem(`momentmix_project_${currentProjectName}`, JSON.stringify(metadata));
};

export const useStore = create<MomentMixStore>((set, get) => ({
  masterPhases: [],
  phases: [],
  currentPhaseId: null,
  currentTrackId: null,
  playbackStatus: 'IDLE',
  volume: 1.0,
  crossfadeDuration: 3,
  seekTarget: null,

  initPhases: (phases: Phase[], projectName: string) => {
    set({ masterPhases: phases });
    get().loadPhases(phases, projectName);
  },

  loadPhases: (phases: Phase[], projectName: string) => {
    currentProjectName = projectName;
    const savedDataStr = localStorage.getItem(`momentmix_project_${projectName}`);
    
    // Deep clone to prevent mutating masterPhases when restoring config
    const clonedPhases = phases.map(p => ({
      ...p,
      tracks: [...p.tracks]
    }));

    let finalPhases = clonedPhases;
    let initialVolume = 1.0;
    let initialCrossfade = 3;

    if (savedDataStr) {
      try {
        const savedData = JSON.parse(savedDataStr);
        initialVolume = savedData.volume ?? 1.0;
        initialCrossfade = savedData.crossfadeDuration ?? 3;

        const orderedPhases: Phase[] = [];
        for (const savedPhase of savedData.phases) {
          const originalPhase = clonedPhases.find((p) => p.folderName === savedPhase.folderName);
          if (originalPhase) {
            const orderedTracks: Track[] = [];
            for (const savedTrack of savedPhase.tracks) {
              const trackFilename = typeof savedTrack === 'string' ? savedTrack : savedTrack.filename;
              const track = originalPhase.tracks.find((t) => t.filename === trackFilename);
              if (track) {
                if (typeof savedTrack !== 'string') {
                  track.startMinute = savedTrack.startMinute;
                  track.maxDuration = savedTrack.maxDuration;
                }
                orderedTracks.push(track);
              }
            }
            const newTracks = originalPhase.tracks.filter(
              (t) => !savedPhase.tracks.some((st: any) => (typeof st === 'string' ? st === t.filename : st.filename === t.filename))
            );

            originalPhase.tracks = [...orderedTracks, ...newTracks];
            originalPhase.volume = savedPhase.volume ?? 1.0;
            originalPhase.maxDurationMinutes = savedPhase.maxDurationMinutes;

            orderedPhases.push(originalPhase);
          }
        }

        const newPhases = clonedPhases.filter((p) => !savedData.phases.some((sp: any) => sp.folderName === p.folderName));
        finalPhases = [...orderedPhases, ...newPhases];
      } catch (e) {
        console.error('Error parsing saved metadata', e);
      }
    }

    set({ phases: finalPhases, volume: initialVolume, crossfadeDuration: initialCrossfade });
  },
  
  playPhase: (phaseId: string) => {
    const { phases } = get();
    const phase = phases.find(p => p.id === phaseId);
    if (phase && phase.tracks.length > 0) {
      const firstTrack = phase.tracks[0];
      set({ 
        currentPhaseId: phaseId, 
        currentTrackId: firstTrack.id,
        playbackStatus: 'PLAYING',
        seekTarget: (firstTrack.startMinute || 0) * 60
      });
    } else {
      set({ currentPhaseId: phaseId });
    }
  },
  
  playPhaseAtTime: (phaseId: string, timeInPhaseSeconds: number) => {
    const { phases } = get();
    const phase = phases.find(p => p.id === phaseId);
    if (!phase || phase.tracks.length === 0) {
      set({ currentPhaseId: phaseId });
      return;
    }

    let accumulatedTime = 0;
    let targetTrack = phase.tracks[0];
    let offsetInFragment = 0;

    for (const track of phase.tracks) {
      const trackDuration = track.maxDuration != null ? track.maxDuration : (track.duration || 300);
      if (accumulatedTime + trackDuration > timeInPhaseSeconds) {
        targetTrack = track;
        offsetInFragment = timeInPhaseSeconds - accumulatedTime;
        break;
      }
      accumulatedTime += trackDuration;
      targetTrack = track; // If we exceed, stick to the last track
      offsetInFragment = trackDuration; // At the end of the last track
    }

    const startSecond = (targetTrack.startMinute || 0) * 60;
    const seekTarget = startSecond + offsetInFragment;

    set({
      currentPhaseId: phaseId,
      currentTrackId: targetTrack.id,
      playbackStatus: 'PLAYING',
      seekTarget: seekTarget,
    });
  },
  
  playTrack: (phaseId: string, trackId: string) => {
    const { phases } = get();
    const phase = phases.find(p => p.id === phaseId);
    if (phase) {
      const track = phase.tracks.find(t => t.id === trackId);
      if (track) {
        set({
          currentPhaseId: phaseId,
          currentTrackId: trackId,
          playbackStatus: 'PLAYING',
          seekTarget: (track.startMinute || 0) * 60
        });
      }
    }
  },
  
  playNextTrack: () => {
    const { phases, currentPhaseId, currentTrackId } = get();
    if (!currentPhaseId) {
      const firstPhase = phases.find(p => p.tracks.length > 0);
      if (firstPhase && firstPhase.tracks.length > 0) {
        const firstTrack = firstPhase.tracks[0];
        set({
          currentPhaseId: firstPhase.id,
          currentTrackId: firstTrack.id,
          playbackStatus: 'PLAYING',
          seekTarget: (firstTrack.startMinute || 0) * 60,
        });
      }
      return;
    }

    const currentPhaseIndex = phases.findIndex(p => p.id === currentPhaseId);
    if (currentPhaseIndex === -1) return;

    const currentPhase = phases[currentPhaseIndex];
    const trackIndex = currentPhase.tracks.findIndex(t => t.id === currentTrackId);
    
    // Si hay una siguiente pista en la misma fase, reproducirla
    if (trackIndex !== -1 && trackIndex < currentPhase.tracks.length - 1) {
      const nextTrack = currentPhase.tracks[trackIndex + 1];
      set({
        currentTrackId: nextTrack.id,
        playbackStatus: 'PLAYING',
        seekTarget: (nextTrack.startMinute || 0) * 60,
      });
      return;
    }

    // Si es la última pista, avanzar a la siguiente fase con pistas disponibles
    let nextPhaseWithTracks: typeof phases[number] | null = null;
    for (let i = currentPhaseIndex + 1; i < phases.length; i++) {
      if (phases[i].tracks.length > 0) {
        nextPhaseWithTracks = phases[i];
        break;
      }
    }

    if (nextPhaseWithTracks && nextPhaseWithTracks.tracks.length > 0) {
      const firstTrack = nextPhaseWithTracks.tracks[0];
      set({
        currentPhaseId: nextPhaseWithTracks.id,
        currentTrackId: firstTrack.id,
        playbackStatus: 'PLAYING',
        seekTarget: (firstTrack.startMinute || 0) * 60,
      });
    } else {
      // Fin de todas las fases
      set({ playbackStatus: 'IDLE' });
    }
  },

  playPreviousTrack: () => {
    const { phases, currentPhaseId, currentTrackId } = get();
    if (!currentPhaseId) return;

    const currentPhaseIndex = phases.findIndex(p => p.id === currentPhaseId);
    if (currentPhaseIndex === -1) return;

    const currentPhase = phases[currentPhaseIndex];
    const trackIndex = currentPhase.tracks.findIndex(t => t.id === currentTrackId);
    
    // Si hay una pista anterior en la misma fase, reproducirla
    if (trackIndex > 0) {
      const prevTrack = currentPhase.tracks[trackIndex - 1];
      set({
        currentTrackId: prevTrack.id,
        playbackStatus: 'PLAYING',
        seekTarget: (prevTrack.startMinute || 0) * 60,
      });
      return;
    }

    // Si es la primera pista, retroceder a la fase anterior con pistas
    let prevPhaseWithTracks: typeof phases[number] | null = null;
    for (let i = currentPhaseIndex - 1; i >= 0; i--) {
      if (phases[i].tracks.length > 0) {
        prevPhaseWithTracks = phases[i];
        break;
      }
    }

    if (prevPhaseWithTracks && prevPhaseWithTracks.tracks.length > 0) {
      // Reproducir la ÚLTIMA pista de la fase anterior
      const lastTrack = prevPhaseWithTracks.tracks[prevPhaseWithTracks.tracks.length - 1];
      set({
        currentPhaseId: prevPhaseWithTracks.id,
        currentTrackId: lastTrack.id,
        playbackStatus: 'PLAYING',
        seekTarget: (lastTrack.startMinute || 0) * 60,
      });
    } else {
      // Si estamos en la primera pista de la primera fase, reiniciar la pista actual
      const currentTrack = currentPhase.tracks[0];
      if (currentTrack) {
        set({
          playbackStatus: 'PLAYING',
          seekTarget: (currentTrack.startMinute || 0) * 60,
        });
      }
    }
  },
  
  playNextPhase: () => {
    const { phases, currentPhaseId } = get();
    if (!currentPhaseId) return;

    const phaseIndex = phases.findIndex(p => p.id === currentPhaseId);
    if (phaseIndex === -1) {
      set({ currentPhaseId: null, currentTrackId: null, playbackStatus: 'IDLE' });
      return;
    }

    // Find the next phase that actually has tracks, skipping empty ones
    let nextPhaseWithTracks: typeof phases[number] | null = null;
    for (let i = phaseIndex + 1; i < phases.length; i++) {
      if (phases[i].tracks.length > 0) {
        nextPhaseWithTracks = phases[i];
        break;
      }
    }

    if (!nextPhaseWithTracks) {
      // No more phases with audio — stop playback cleanly
      set({ currentPhaseId: null, currentTrackId: null, playbackStatus: 'IDLE' });
      return;
    }

    const firstTrack = nextPhaseWithTracks.tracks[0];
    set({
      currentPhaseId: nextPhaseWithTracks.id,
      currentTrackId: firstTrack.id,
      playbackStatus: 'PLAYING',
      seekTarget: (firstTrack.startMinute || 0) * 60,
    });
  },

  playPreviousPhase: () => {
    const { phases, currentPhaseId } = get();
    if (!currentPhaseId) return;

    const phaseIndex = phases.findIndex(p => p.id === currentPhaseId);
    if (phaseIndex === -1) return;

    let prevPhaseWithTracks: typeof phases[number] | null = null;
    for (let i = phaseIndex - 1; i >= 0; i--) {
      if (phases[i].tracks.length > 0) {
        prevPhaseWithTracks = phases[i];
        break;
      }
    }

    if (!prevPhaseWithTracks || prevPhaseWithTracks.tracks.length === 0) return;

    const firstTrack = prevPhaseWithTracks.tracks[0];
    set({
      currentPhaseId: prevPhaseWithTracks.id,
      currentTrackId: firstTrack.id,
      playbackStatus: 'PLAYING',
      seekTarget: (firstTrack.startMinute || 0) * 60,
    });
  },
  
  pause: () => set({ playbackStatus: 'PAUSED' }),
  
  resume: () => {
    const { phases, currentPhaseId, currentTrackId, playbackStatus } = get();

    if (playbackStatus === 'PAUSED') {
      set({ playbackStatus: 'PLAYING' });
      return;
    }

    // If IDLE or stopping, find the last active phase/track or fallback to first
    let targetPhase = phases.find(p => p.id === currentPhaseId);
    if (!targetPhase && phases.length > 0) {
      targetPhase = phases.find(p => p.tracks.length > 0) || phases[0];
    }

    if (!targetPhase || targetPhase.tracks.length === 0) return;

    let targetTrack = targetPhase.tracks.find(t => t.id === currentTrackId);
    if (!targetTrack) {
      targetTrack = targetPhase.tracks[0];
    }

    const startSec = (targetTrack.startMinute || 0) * 60;
    set({
      currentPhaseId: targetPhase.id,
      currentTrackId: targetTrack.id,
      playbackStatus: 'PLAYING',
      seekTarget: startSec,
    });
  },
  
  stopPlayback: () => {
    const { phases, currentPhaseId, currentTrackId } = get();
    const currentPhase = phases.find(p => p.id === currentPhaseId);
    const currentTrack = currentPhase?.tracks.find(t => t.id === currentTrackId);
    const startSec = currentTrack ? (currentTrack.startMinute || 0) * 60 : 0;

    set({
      playbackStatus: 'IDLE',
      seekTarget: startSec,
    });
  },

  triggerFadeOut: (_durationMs: number) => {
    set({ playbackStatus: 'FADING_OUT' });
  },

  triggerStopFadeOut: () => {
    set({ playbackStatus: 'FADING_STOP' });
  },
  
  setVolume: (volume: number) => {
    set({ volume });
    saveStateToStorage(get());
  },
  
  setPhaseVolume: (phaseId: string, volume: number) => {
    const { phases } = get();
    const phaseIndex = phases.findIndex(p => p.id === phaseId);
    if (phaseIndex === -1) return;
    
    const newPhases = [...phases];
    newPhases[phaseIndex] = { ...newPhases[phaseIndex], volume };
    set({ phases: newPhases });
    saveStateToStorage(get());
  },

  setCrossfadeDuration: (seconds: number) => {
    set({ crossfadeDuration: seconds });
    saveStateToStorage(get());
  },

  reorderPhases: (draggedId: string, targetId: string) => {
    const { phases } = get();
    const draggedIndex = phases.findIndex(p => p.id === draggedId);
    const targetIndex = phases.findIndex(p => p.id === targetId);
    
    if (draggedIndex === -1 || targetIndex === -1 || draggedIndex === targetIndex) return;

    const newPhases = [...phases];
    const [draggedPhase] = newPhases.splice(draggedIndex, 1);
    newPhases.splice(targetIndex, 0, draggedPhase);

    set({ phases: newPhases });
    saveStateToStorage(get());
  },

  removeTrack: (phaseId: string, trackId: string) => {
    const { phases, currentPhaseId, currentTrackId, playbackStatus } = get();
    const phaseIndex = phases.findIndex(p => p.id === phaseId);
    if (phaseIndex === -1) return;

    const phase = phases[phaseIndex];
    const trackIndex = phase.tracks.findIndex(t => t.id === trackId);
    if (trackIndex === -1) return;

    const newPhases = [...phases];
    const newPhase = { ...phase, tracks: [...phase.tracks] };
    newPhase.tracks.splice(trackIndex, 1);
    newPhases[phaseIndex] = newPhase;

    if (phaseId === currentPhaseId && trackId === currentTrackId) {
      if (playbackStatus === 'PLAYING') {
        if (newPhase.tracks.length > trackIndex) {
          set({ phases: newPhases, currentTrackId: newPhase.tracks[trackIndex].id });
        } else {
          set({ phases: newPhases, currentTrackId: null, playbackStatus: 'IDLE' });
        }
      } else {
        set({ phases: newPhases, currentTrackId: null, playbackStatus: 'IDLE' });
      }
    } else {
      set({ phases: newPhases });
    }
    saveStateToStorage(get());
  },

  reorderTracks: (phaseId: string, oldIndex: number, newIndex: number) => {
    const { phases } = get();
    const phaseIndex = phases.findIndex(p => p.id === phaseId);
    if (phaseIndex === -1) return;

    const phase = phases[phaseIndex];
    if (oldIndex < 0 || oldIndex >= phase.tracks.length || newIndex < 0 || newIndex >= phase.tracks.length) return;

    const newPhases = [...phases];
    const newPhase = { ...phase, tracks: [...phase.tracks] };
    const [movedTrack] = newPhase.tracks.splice(oldIndex, 1);
    newPhase.tracks.splice(newIndex, 0, movedTrack);
    newPhases[phaseIndex] = newPhase;

    set({ phases: newPhases });
    saveStateToStorage(get());
  },

  setPhaseMaxDuration: (phaseId: string, minutes: number | undefined) => {
    const { phases } = get();
    const phaseIndex = phases.findIndex(p => p.id === phaseId);
    if (phaseIndex === -1) return;
    
    const newPhases = [...phases];
    newPhases[phaseIndex] = { ...newPhases[phaseIndex], maxDurationMinutes: minutes };
    set({ phases: newPhases });
    saveStateToStorage(get());
  },

  addTracks: (phaseId: string, files: File[]) => {
    const { phases } = get();
    const phaseIndex = phases.findIndex(p => p.id === phaseId);
    if (phaseIndex === -1) return;
    
    const newTracks = files.map(file => ({
      id: Math.random().toString(36).substr(2, 9),
      filename: file.name,
      title: file.name.replace(/\.[^/.]+$/, ""),
      fileRef: file,
      status: 'PENDING' as const
    }));

    const newPhases = [...phases];
    newPhases[phaseIndex] = { 
      ...newPhases[phaseIndex], 
      tracks: [...newPhases[phaseIndex].tracks, ...newTracks] 
    };
    
    const { masterPhases } = get();
    const newMasterPhases = [...masterPhases];
    const masterPhaseIndex = newMasterPhases.findIndex(p => p.id === phaseId);
    if (masterPhaseIndex !== -1) {
      newMasterPhases[masterPhaseIndex] = {
        ...newMasterPhases[masterPhaseIndex],
        tracks: [...newMasterPhases[masterPhaseIndex].tracks, ...newTracks]
      };
    }
    
    set({ phases: newPhases, masterPhases: newMasterPhases });
    saveStateToStorage(get());
  },

  removePhase: (phaseId: string) => {
    const { phases, currentPhaseId, playbackStatus } = get();
    const phaseIndex = phases.findIndex(p => p.id === phaseId);
    if (phaseIndex === -1) return;

    const newPhases = phases.filter(p => p.id !== phaseId);

    if (phaseId === currentPhaseId) {
      if (newPhases.length > 0) {
        const nextPhase = newPhases[Math.min(phaseIndex, newPhases.length - 1)];
        const firstTrack = nextPhase.tracks[0];
        set({
          phases: newPhases,
          currentPhaseId: nextPhase.id,
          currentTrackId: firstTrack ? firstTrack.id : null,
          playbackStatus: firstTrack && playbackStatus === 'PLAYING' ? 'PLAYING' : 'IDLE',
          seekTarget: firstTrack ? (firstTrack.startMinute || 0) * 60 : null,
        });
      } else {
        set({
          phases: newPhases,
          currentPhaseId: null,
          currentTrackId: null,
          playbackStatus: 'IDLE',
          seekTarget: null,
        });
      }
    } else {
      set({ phases: newPhases });
    }
    saveStateToStorage(get());
  },

  selectPhase: (phaseId: string) => {
    const { phases } = get();
    const phase = phases.find(p => p.id === phaseId);
    if (phase) {
      set({ currentPhaseId: phaseId });
    }
  },

  setTrackConfig: (phaseId: string, trackId: string, config: { startMinute?: number, maxDuration?: number }) => {
    const { phases } = get();
    const phaseIndex = phases.findIndex(p => p.id === phaseId);
    if (phaseIndex === -1) return;

    const phase = phases[phaseIndex];
    const trackIndex = phase.tracks.findIndex(t => t.id === trackId);
    if (trackIndex === -1) return;

    const newPhases = [...phases];
    const newPhase = { ...phase, tracks: [...phase.tracks] };
    newPhase.tracks[trackIndex] = { ...newPhase.tracks[trackIndex], ...config };
    newPhases[phaseIndex] = newPhase;

    set({ phases: newPhases });
    saveStateToStorage(get());
  },

  exportConfig: () => {
    if (!currentProjectName) return null;
    return localStorage.getItem(`momentmix_project_${currentProjectName}`);
  },

  importConfig: (jsonString: string) => {
    if (!currentProjectName) return;
    try {
      const parsed = JSON.parse(jsonString);
      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.phases)) {
        throw new Error("Formato de configuración inválido");
      }
      localStorage.setItem(`momentmix_project_${currentProjectName}`, jsonString);
      get().loadPhases(get().masterPhases, currentProjectName);
    } catch (e) {
      console.error("Failed to import config", e);
      alert("Error al importar la configuración: Archivo inválido.");
    }
  },

  clearPhases: () => {
    // Reset the store and disconnect audio nodes
    get().stopPlayback();
    set({
      masterPhases: [],
      phases: [],
      currentPhaseId: null,
      currentTrackId: null,
      playbackStatus: 'IDLE',
      seekTarget: null
    });
    currentProjectName = null;
  },
}));
