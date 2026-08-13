import { useEffect } from 'react';
import { useAudioEngine } from './hooks/useAudioEngine';
import { Timeline } from './components/player/Timeline';
import { TrackList } from './components/player/TrackList';
import { PlayerControls } from './components/player/PlayerControls';
import { FileSystemService } from './services/FileSystemService';
import { AudioEngine } from './services/AudioEngine';
import { useStore } from './store/useStore';
import { PlaylistSidebar } from './components/sidebar/PlaylistSidebar';
import styles from './App.module.css';

function App() {
  useAudioEngine();
  const initPhases = useStore(state => state.initPhases);
  const phases = useStore(state => state.phases);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      const state = useStore.getState();
      // Protect the tab if there are any phases loaded, regardless of playback status
      if (state.phases.length > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    let wakeLock: any = null;
    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator) {
          wakeLock = await (navigator as any).wakeLock.request('screen');
        }
      } catch (err) {
        console.error('Wake Lock error:', err);
      }
    };
    requestWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLock) {
        wakeLock.release().catch(console.error);
      }
    };
  }, []);

  const handleOpenDir = async () => {
    try {
      // Force unlock AudioContext on the first explicit user interaction
      const engine = AudioEngine.getInstance();
      if (engine.isSuspended()) {
        await engine.resumeContext();
      }

      const { phases: loadedPhases, projectName } = await FileSystemService.openProjectDirectory();
      initPhases(loadedPhases, projectName);
    } catch (e) {
      console.error(e);
    }
  };

  if (phases.length === 0) {
    return (
      <div className={styles.emptyState}>
        <h1>MomentMix</h1>
        <p>Panel de Control de Audio para Eventos</p>
        <button className={styles.primaryButton} onClick={handleOpenDir}>
          Abrir Directorio de Fases
        </button>
      </div>
    );
  }

  return (
    <div className={styles.appContainer}>
      <div className={styles.appLayout}>
        <PlaylistSidebar />
        <div className={styles.mainContent}>
          <div className={styles.deck}>
            <TrackList />
          </div>
          <div className={styles.timelineContainer}>
            <Timeline />
          </div>
        </div>
      </div>
      <div className={styles.bottomBar}>
        <PlayerControls />
      </div>
    </div>
  )
}

export default App;
