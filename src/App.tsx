import { useEffect, useRef, useState } from 'react';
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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingConfig, setPendingConfig] = useState<string | null>(null);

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
      
      if (pendingConfig) {
        localStorage.setItem(`momentmix_project_${projectName}`, pendingConfig);
        setPendingConfig(null);
      }

      initPhases(loadedPhases, projectName);
    } catch (e) {
      console.error(e);
    }
  };

  const handleImportClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleConfigFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const jsonString = await file.text();
      const parsed = JSON.parse(jsonString);

      if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.phases)) {
        alert('El archivo seleccionado no contiene una configuración válida de MomentMix.');
        if (fileInputRef.current) fileInputRef.current.value = '';
        return;
      }

      // Save the config to state instead of immediately asking for the directory
      // to avoid SecurityError (showDirectoryPicker requires a direct user gesture)
      setPendingConfig(jsonString);
    } catch (err: any) {
      console.error('Error al leer configuración:', err);
      alert('Error al leer el archivo de configuración.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  if (phases.length === 0) {
    return (
      <div className={styles.emptyState}>
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleConfigFileChange}
          accept=".json,application/json"
          style={{ display: 'none' }}
        />
        <div className={styles.glassCard}>
          <div className={styles.brandIconContainer}>
            <svg
              width="32"
              height="32"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 10v4" />
              <path d="M6 6v12" />
              <path d="M10 3v18" />
              <path d="M14 7v10" />
              <path d="M18 5v14" />
              <path d="M22 10v4" />
            </svg>
          </div>

          <h1 className={styles.brandTitle}>MomentMix</h1>
          
          {pendingConfig ? (
            <p className={styles.brandSubtitle} style={{ color: 'var(--accent-color)', fontWeight: 500 }}>
              ✓ Configuración cargada. Selecciona el directorio de audio para vincular los archivos.
            </p>
          ) : (
            <p className={styles.brandSubtitle}>Panel de Control de Audio para Eventos</p>
          )}

          <div className={styles.actionsContainer}>
            <button className={styles.primaryButton} onClick={handleOpenDir}>
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
              </svg>
              Seleccionar Directorio
            </button>

            {!pendingConfig && (
              <button className={styles.secondaryButton} onClick={handleImportClick}>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" y1="3" x2="12" y2="15" />
                </svg>
                Importar configuración previa...
              </button>
            )}
          </div>

          <div className={styles.cardFooter}>
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            <span>Arquitectura Local-First • Formatos MP3 & WAV</span>
          </div>
        </div>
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
