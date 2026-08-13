import { useStore } from '../store/useStore';
import type { Track } from '../types';

// ─── Debug helper ────────────────────────────────────────────────────────────
const dbg = (...args: unknown[]) => console.log('[AudioEngine]', ...args);

export class AudioEngine {
  private static instance: AudioEngine;
  private context: AudioContext;
  private currentTrackId: string | null = null;
  private playbackStatus: string = 'IDLE';

  // State for current playing node
  private currentAudioElement: HTMLAudioElement | null = null;
  private currentGainNode: GainNode | null = null;
  private currentObjectUrl: string | null = null;

  // State for crossfading out node
  private previousAudioElement: HTMLAudioElement | null = null;
  private previousGainNode: GainNode | null = null;

  private globalGainNode: GainNode;
  private currentVolume: number = 1.0;
  private currentSeekTarget: number | null = null;
  private phaseTimerInterval: number | null = null;

  // Track startSecond and trimEnd for dynamic live config updates
  private currentStartSecond: number = 0;
  private currentTrimEnd: number | null = null;

  // Trim-end: referencia al ELEMENTO al que se adjuntó el listener
  // (no currentAudioElement, que puede haber sido reemplazado)
  private trimEndAudioElement: HTMLAudioElement | null = null;
  private trimEndHandler: (() => void) | null = null;

  private constructor() {
    this.context = new (window.AudioContext || (window as any).webkitAudioContext)();

    // Global volume control
    this.globalGainNode = this.context.createGain();
    this.globalGainNode.connect(this.context.destination);

    // Subscribe to Zustand store
    useStore.subscribe((state) => {
      this.handleStateChange(state);
    });

    this.startPhaseTimer();
  }

  // ─── Phase-level max-duration timer ─────────────────────────────────────────
  private startPhaseTimer() {
    if (this.phaseTimerInterval) {
      window.clearInterval(this.phaseTimerInterval);
    }

    this.phaseTimerInterval = window.setInterval(() => {
      const state = useStore.getState();
      if (state.playbackStatus !== 'PLAYING') return;

      const currentPhase = state.phases.find(p => p.id === state.currentPhaseId);
      if (!currentPhase || !currentPhase.maxDurationMinutes) return;

      let elapsedInPhase = 0;
      let foundCurrent = false;
      const engineTime = this.getCurrentTime();

      for (const track of currentPhase.tracks) {
        // Use effective fragment duration for elapsed calc
        const effectiveDuration = track.maxDuration != null ? track.maxDuration : (track.duration || 0);
        if (track.id === state.currentTrackId) {
          const startSecond = (track.startMinute || 0) * 60;
          const trackElapsed = Math.min(Math.max(0, engineTime - startSecond), effectiveDuration);
          elapsedInPhase += trackElapsed;
          foundCurrent = true;
          break;
        } else if (!foundCurrent) {
          elapsedInPhase += effectiveDuration;
        }
      }

      if (elapsedInPhase >= currentPhase.maxDurationMinutes * 60) {
        dbg('Phase max duration reached — advancing to next phase');
        useStore.getState().playNextPhase();
      }
    }, 1000);
  }

  public static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  public getCurrentTime(): number {
    return this.currentAudioElement ? this.currentAudioElement.currentTime : 0;
  }

  public getDuration(): number {
    return this.currentAudioElement ? this.currentAudioElement.duration : 0;
  }

  public isSuspended(): boolean {
    return this.context.state === 'suspended';
  }

  public async resumeContext(): Promise<void> {
    if (this.context.state === 'suspended') {
      await this.context.resume();
    }
  }

  // ─── Safe seek: only executes after metadata is loaded ──────────────────────
  public seekTo(time: number): void {
    const el = this.currentAudioElement;
    if (!el) return;

    const duration = el.duration;
    if (!isFinite(duration) || duration === 0) {
      dbg(`seekTo(${time}): metadata not ready yet — seek deferred`);
      return;
    }

    const clamped = Math.min(Math.max(0, time), duration - 0.1);
    if (clamped !== time) {
      dbg(`seekTo: clamped ${time}s → ${clamped}s (track duration: ${duration}s)`);
    }
    el.currentTime = clamped;
  }

  // ─── State change handler ────────────────────────────────────────────────────
  private handleStateChange(state: any) {
    // 1. Global + Phase Volume
    const currentPhase = state.phases.find((p: any) => p.id === state.currentPhaseId);
    const phaseVolume = currentPhase?.volume ?? 1.0;
    const targetVolume = state.volume * phaseVolume;

    if (this.currentVolume !== targetVolume) {
      this.currentVolume = targetVolume;
      this.globalGainNode.gain.setTargetAtTime(targetVolume, this.context.currentTime, 0.1);
    }

    // 2. Seek target: solo cuando el valor cambia Y el track ya está cargado.
    //    Después de consumirlo se resetea a null para que seeks repetidos al
    //    mismo segundo también sean detectados la próxima vez.
    if (state.seekTarget !== null && state.seekTarget !== this.currentSeekTarget) {
      this.currentSeekTarget = state.seekTarget;
      if (this.currentTrackId === state.currentTrackId) {
        this.seekTo(state.seekTarget);
        // Reset para permitir seek futuro al mismo tiempo
        setTimeout(() => useStore.setState({ seekTarget: null }), 0);
      }
      // Si cambia el track, seekTarget se consume dentro de playTrack()
    }

    // 3. Track change → load + crossfade
    if (this.currentTrackId !== state.currentTrackId) {
      this.currentTrackId = state.currentTrackId;
      if (this.currentTrackId) {
        const track = this.findTrackById(state.phases, this.currentTrackId);
        if (track) {
          // Compute trim-end for this track (startSecond + fragmentDuration)
          const startSecond = (track.startMinute || 0) * 60;
          const trimEnd = track.maxDuration != null
            ? startSecond + track.maxDuration
            : null; // null = play to natural end
          this.playTrack(track, state.crossfadeDuration, state.seekTarget, trimEnd);
        }
      } else {
        this.stopAll();
      }
    } else if (this.currentTrackId) {
      // Track is already playing, but its configuration (startMinute / maxDuration) might have changed
      const track = this.findTrackById(state.phases, this.currentTrackId);
      if (track) {
        const startSecond = (track.startMinute || 0) * 60;
        const trimEnd = track.maxDuration != null
          ? startSecond + track.maxDuration
          : null;
        this.updateCurrentTrackConfig(track, startSecond, trimEnd);
      }
    }

    // 4. Playback Status (Pause / Resume / Stop IDLE / FadeOut)
    if (this.playbackStatus !== state.playbackStatus) {
      this.playbackStatus = state.playbackStatus;

      if (this.playbackStatus === 'PAUSED') {
        this.context.suspend();
        this.currentAudioElement?.pause();
      } else if (this.playbackStatus === 'PLAYING') {
        this.context.resume();
        if (this.currentAudioElement) {
          this.currentAudioElement.play().catch(console.error);
        } else if (state.currentTrackId) {
          const track = this.findTrackById(state.phases, state.currentTrackId);
          if (track) {
            const startSecond = (track.startMinute || 0) * 60;
            const trimEnd = track.maxDuration != null ? startSecond + track.maxDuration : null;
            this.playTrack(track, state.crossfadeDuration, state.seekTarget ?? startSecond, trimEnd);
          }
        }
      } else if (this.playbackStatus === 'IDLE') {
        if (this.currentAudioElement) {
          this.currentAudioElement.pause();
          this.currentAudioElement.currentTime = this.currentStartSecond;
        }
      } else if (this.playbackStatus === 'FADING_OUT') {
        this.fadeOut(state.crossfadeDuration, false);
      } else if (this.playbackStatus === 'FADING_STOP') {
        this.fadeOut(state.crossfadeDuration, true);
      }
    }
  }

  public updateCurrentTrackConfig(track: Track, startSecond: number, trimEnd: number | null) {
    const configChanged = this.currentStartSecond !== startSecond || this.currentTrimEnd !== trimEnd;
    if (!configChanged) return;

    dbg(`Track config updated for "${track.title}": start=${startSecond}s, trimEnd=${trimEnd}s`);
    this.currentStartSecond = startSecond;
    this.currentTrimEnd = trimEnd;

    if (this.currentAudioElement) {
      this.removeTrimEndHandler();

      if (trimEnd !== null) {
        const audioEl = this.currentAudioElement;
        this.trimEndHandler = () => {
          if (audioEl.currentTime >= trimEnd) {
            dbg(`Trim-end reached at ${audioEl.currentTime}s (limit: ${trimEnd}s) — advancing track`);
            this.removeTrimEndHandler();
            const state = useStore.getState();
            const currentPhase = state.phases.find(p => p.id === state.currentPhaseId);
            const isLast = currentPhase?.tracks.at(-1)?.id === track.id;
            if (isLast) {
              state.playNextPhase();
            } else {
              state.playNextTrack();
            }
          }
        };
        audioEl.addEventListener('timeupdate', this.trimEndHandler);
        this.trimEndAudioElement = audioEl;
      }

      // If current position is before startSecond, seek to startSecond
      if (this.currentAudioElement.currentTime < startSecond) {
        this.seekTo(startSecond);
      } else if (trimEnd !== null && this.currentAudioElement.currentTime >= trimEnd) {
        const state = useStore.getState();
        const currentPhase = state.phases.find(p => p.id === state.currentPhaseId);
        const isLast = currentPhase?.tracks.at(-1)?.id === track.id;
        if (isLast) {
          state.playNextPhase();
        } else {
          state.playNextTrack();
        }
      }
    }
  }

  private findTrackById(phases: any[], trackId: string): Track | null {
    for (const phase of phases) {
      const track = phase.tracks.find((t: Track) => t.id === trackId);
      if (track) return track;
    }
    return null;
  }

  // ─── Core playback with fixed seek timing ───────────────────────────────────
  /**
   * Loads a track and starts playback.
   *
   * FIX: currentTime is ONLY set inside `canplay` (after metadata + enough
   * buffer), never synchronously. `audio.play()` is also deferred to that
   * moment to avoid the race where the browser fires `ended` before seeking.
   *
   * @param track         - Track object with fileRef
   * @param crossfadeDuration - Seconds for crossfade
   * @param startTime     - Absolute seek target in seconds (from store seekTarget)
   * @param trimEnd       - Stop and advance when currentTime reaches this value (seconds)
   */
  private async playTrack(
    track: Track,
    crossfadeDuration: number,
    startTime: number | null = null,
    trimEnd: number | null = null,
  ) {
    if (this.context.state === 'suspended') {
      await this.context.resume();
    }

    this.currentStartSecond = (track.startMinute || 0) * 60;
    this.currentTrimEnd = trimEnd;

    const objectUrl = URL.createObjectURL(track.fileRef);
    const newAudio = new Audio();
    newAudio.crossOrigin = 'anonymous';
    newAudio.preload = 'auto';

    dbg(`Loading track "${track.title}" | startTime=${startTime}s | trimEnd=${trimEnd}s`);

    // ── Connect to Web Audio graph BEFORE assigning src ─────────────────────
    // (createMediaElementSource must happen before play())
    const newSource = this.context.createMediaElementSource(newAudio);
    const newGain = this.context.createGain();
    newSource.connect(newGain);
    newGain.connect(this.globalGainNode);

    // ── Trim-end handler via timeupdate ────────────────────────────────────
    // Remove any previous timeupdate listener
    this.removeTrimEndHandler();
    this.currentTrimEnd = trimEnd;

    if (trimEnd !== null) {
      this.trimEndHandler = () => {
        if (newAudio.currentTime >= trimEnd) {
          dbg(`Trim-end reached at ${newAudio.currentTime}s (limit: ${trimEnd}s) — advancing track`);
          this.removeTrimEndHandler();
          const state = useStore.getState();
          const currentPhase = state.phases.find(p => p.id === state.currentPhaseId);
          const isLast = currentPhase?.tracks.at(-1)?.id === track.id;
          if (isLast) {
            state.playNextPhase();
          } else {
            state.playNextTrack();
          }
        }
      };
      newAudio.addEventListener('timeupdate', this.trimEndHandler);
      this.trimEndAudioElement = newAudio; // guardar referencia al elemento correcto
    }

    // ── ended: natural EOF ─────────────────────────────────────────────────
    newAudio.addEventListener('ended', () => {
      dbg(`"ended" fired for track "${track.title}" at currentTime=${newAudio.currentTime}s | duration=${newAudio.duration}s`);
      this.removeTrimEndHandler();
      const state = useStore.getState();
      const currentPhase = state.phases.find(p => p.id === state.currentPhaseId);
      const isLastTrack = currentPhase && currentPhase.tracks.at(-1)?.id === track.id;
      if (isLastTrack) {
        state.playNextPhase();
      } else {
        state.playNextTrack();
      }
    });

    // ── error ──────────────────────────────────────────────────────────────
    newAudio.addEventListener('error', (e) => {
      console.error(`[AudioEngine] "error" on track "${track.title}":`, e, newAudio.error);
      // Skip to next to prevent perpetual silence if file is deleted/corrupted
      useStore.getState().playNextTrack();
    });

    // ── FIX: Seek + play inside canplay, NOT synchronously ─────────────────
    const onCanPlay = async () => {
      newAudio.removeEventListener('canplay', onCanPlay);

      const duration = newAudio.duration;
      dbg(`"canplay" → duration=${duration}s | requested startTime=${startTime}s`);

      if (startTime !== null && startTime > 0) {
        if (!isFinite(duration) || duration === 0) {
          dbg('Duration unknown at canplay — playing from 0 as fallback');
        } else if (startTime >= duration) {
          console.warn(
            `[AudioEngine] startTime (${startTime}s) >= duration (${duration}s) for "${track.title}". Falling back to 0.`,
          );
          newAudio.currentTime = 0;
        } else {
          const safeStart = Math.min(startTime, duration - 0.1);
          dbg(`Seeking to ${safeStart}s`);
          newAudio.currentTime = safeStart;
        }
      }

      // Ensure AudioContext is running (it may have been suspended)
      if (this.context.state === 'suspended') {
        await this.context.resume();
      }

      // Apply crossfade-in gain schedule
      const now = this.context.currentTime;
      newGain.gain.setValueAtTime(0, now);
      newGain.gain.linearRampToValueAtTime(1, now + Math.max(crossfadeDuration, 0.01));

      try {
        await newAudio.play();
        dbg(`Playback started for "${track.title}"`);
      } catch (e) {
        console.error('[AudioEngine] play() rejected:', e);
      }
    };

    newAudio.addEventListener('canplay', onCanPlay);

    // ── Swap previous element and schedule crossfade-out ───────────────────
    if (this.currentAudioElement && this.currentGainNode) {
      this.previousAudioElement = this.currentAudioElement;
      this.previousGainNode = this.currentGainNode;
      
      const prevUrl = this.currentObjectUrl;
      const prevAudio = this.previousAudioElement;
      const prevGain = this.previousGainNode; // Capture node explicitly to avoid leak

      const now = this.context.currentTime;
      prevGain.gain.cancelScheduledValues(now); // Prevent conflicts with ongoing ramps
      prevGain.gain.setValueAtTime(prevGain.gain.value, now);
      prevGain.gain.linearRampToValueAtTime(0, now + crossfadeDuration);

      setTimeout(() => {
        prevAudio.pause();
        prevAudio.removeAttribute('src');
        prevAudio.load();
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl); // Free object URL memory of the PREVIOUS track
        }
        prevGain.disconnect(); // Free AudioNode from the AudioContext
      }, crossfadeDuration * 1000);
    }

    this.currentAudioElement = newAudio;
    this.currentGainNode = newGain;
    this.currentObjectUrl = objectUrl;

    // Gain is set to 0 initially; it will ramp up inside onCanPlay
    newGain.gain.setValueAtTime(0, this.context.currentTime);

    // Trigger load — canplay will fire when enough data is buffered
    newAudio.src = objectUrl;
    newAudio.load();
  }

  // ─── Trim-end listener cleanup ───────────────────────────────────────────────
  private removeTrimEndHandler() {
    if (this.trimEndHandler && this.trimEndAudioElement) {
      // Quitar el listener del elemento al que fue adjuntado originalmente
      this.trimEndAudioElement.removeEventListener('timeupdate', this.trimEndHandler);
    }
    this.trimEndAudioElement = null;
    this.trimEndHandler = null;
  }

  // ─── Fade out (FADING_OUT / FADING_STOP) ────────────────────────────────────
  private fadeOut(duration: number, stopCompletely: boolean = false) {
    if (this.currentGainNode && this.currentAudioElement) {
      this.removeTrimEndHandler();
      const now = this.context.currentTime;
      this.currentGainNode.gain.setValueAtTime(this.currentGainNode.gain.value, now);
      this.currentGainNode.gain.linearRampToValueAtTime(0, now + duration);

      setTimeout(() => {
        if (stopCompletely) {
          useStore.getState().stopPlayback();
          this.stopAll();
        } else {
          useStore.getState().playNextTrack();
        }
      }, duration * 1000);
    } else if (stopCompletely) {
      useStore.getState().stopPlayback();
      this.stopAll();
    }
  }

  // ─── Stop all audio ──────────────────────────────────────────────────────────
  private stopAll() {
    this.removeTrimEndHandler();
    if (this.currentAudioElement) {
      this.currentAudioElement.pause();
      this.currentAudioElement.removeAttribute('src');
      this.currentAudioElement.load();
    }
    if (this.currentObjectUrl) {
      URL.revokeObjectURL(this.currentObjectUrl);
      this.currentObjectUrl = null;
    }
    if (this.previousAudioElement) {
      this.previousAudioElement.pause();
      this.previousAudioElement.removeAttribute('src');
      this.previousAudioElement.load();
    }
    this.currentTrackId = null;
  }
}
