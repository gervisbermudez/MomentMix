import { useState, useEffect, useRef } from 'react';
import { useStore } from '../../store/useStore';
import { SortableTrackItem } from './SortableTrackItem';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import type { Phase } from '../../types';
import { formatHumanDuration } from '../../utils/formatTime';
import { FileSystemService } from '../../services/FileSystemService';
import styles from './PlaylistSidebar.module.css';

const DynamicVolumeIcon = ({ volume }: { volume: number }) => {
  if (volume === 0) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <line x1="23" y1="9" x2="17" y2="15"></line>
        <line x1="17" y1="9" x2="23" y2="15"></line>
      </svg>
    );
  } else if (volume <= 0.25) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
      </svg>
    );
  } else if (volume <= 0.75) {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 10 10 0 0 1 0 14.14"></path>
      </svg>
    );
  } else {
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 10 10 0 0 1 0 14.14"></path>
        <path d="M22 2a14.5 14.5 0 0 1 0 20"></path>
      </svg>
    );
  }
};

const ChevronIcon = ({ isExpanded }: { isExpanded: boolean }) => (
  <span className={`${styles.chevron} ${isExpanded ? styles.chevronExpanded : ''}`}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6"></polyline>
    </svg>
  </span>
);

export function PlaylistSidebar() {
  const {
    phases,
    currentPhaseId,
    currentTrackId,
    playbackStatus,
    removeTrack,
    reorderTracks,
    playTrack,
    playPhase,
    selectPhase,
    removePhase,
    setPhaseVolume,
    setPhaseMaxDuration,
    exportConfig,
    importConfig,
    clearPhases,
    initPhases,
    addTracks,
  } = useStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  // Conjunto de IDs de fases expandidas en el acordeón
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Si no hay ninguna expandida al inicio, expandir la primera fase
  useEffect(() => {
    setExpandedIds((prev) => {
      if (prev.size === 0 && phases.length > 0) {
        return new Set([phases[0].id]);
      }
      return prev;
    });
  }, [phases]);

  const toggleAccordion = (phaseId: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(phaseId)) {
        next.delete(phaseId);
      } else {
        next.add(phaseId);
      }
      return next;
    });
  };

  const handleHeaderClick = (phaseId: string) => {
    selectPhase(phaseId);
    setExpandedIds((prev) => {
      if (!prev.has(phaseId)) {
        const next = new Set(prev);
        next.add(phaseId);
        return next;
      }
      return prev;
    });
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent, phaseId: string) => {
    const { active, over } = event;
    if (!over) return;

    const phase = phases.find((p) => p.id === phaseId);
    if (!phase) return;

    if (active.id !== over.id) {
      const oldIndex = phase.tracks.findIndex((t) => t.id === active.id);
      const newIndex = phase.tracks.findIndex((t) => t.id === over.id);
      if (oldIndex !== -1 && newIndex !== -1) {
        reorderTracks(phaseId, oldIndex, newIndex);
      }
    }
  };

  const handleAddTrack = (e: React.ChangeEvent<HTMLInputElement>, phaseId: string) => {
    if (e.target.files && e.target.files.length > 0) {
      addTracks(phaseId, Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const getPhaseCoverage = (phase: Phase) => {
    const tracksSum = phase.tracks.reduce(
      (acc, t) => acc + (t.maxDuration != null ? t.maxDuration : (t.duration || 0)),
      0
    );
    const maxSeconds = phase.maxDurationMinutes ? phase.maxDurationMinutes * 60 : null;
    const coveragePct =
      maxSeconds && maxSeconds > 0
        ? Math.min(100, Math.round((tracksSum / maxSeconds) * 100))
        : null;
    const uncoveredSeconds = maxSeconds ? Math.max(0, maxSeconds - tracksSum) : 0;
    return { coveragePct, uncoveredSeconds };
  };

  const handleExport = () => {
    const configStr = exportConfig();
    if (!configStr) {
      alert("No hay configuración para exportar. Primero abre un directorio.");
      return;
    }
    const blob = new Blob([configStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `momentmix_config_${new Date().getTime()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result;
      if (typeof content === 'string') {
        importConfig(content);
      }
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsText(file);
  };

  const handleRescan = async () => {
    setIsMenuOpen(false);
    try {
      const { phases: loadedPhases, projectName } = await FileSystemService.openProjectDirectory();
      initPhases(loadedPhases, projectName);
    } catch (e) {
      console.error(e);
    }
  };

  const handleCloseProject = () => {
    setIsMenuOpen(false);
    clearPhases();
  };

  return (
    <div className={styles.sidebarContainer}>
      <div className={styles.topHeader}>
        <div className={styles.topTitleGroup}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--accent-color)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 18V5l12-2v13"></path>
            <circle cx="6" cy="18" r="3"></circle>
            <circle cx="18" cy="16" r="3"></circle>
          </svg>
          <h2>Playlists</h2>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className={styles.playlistCountBadge}>{phases.length} listas</span>
          
          <div className={styles.dropdownWrapper} ref={dropdownRef}>
            <button className={styles.headerActionBtn} onClick={() => setIsMenuOpen(!isMenuOpen)} title="Opciones">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="1"></circle>
                <circle cx="12" cy="5" r="1"></circle>
                <circle cx="12" cy="19" r="1"></circle>
              </svg>
            </button>
            {isMenuOpen && (
              <div className={styles.dropdownMenu}>
                <button 
                  className={styles.dropdownItem} 
                  onClick={() => {
                    setIsMenuOpen(false);
                    if (fileInputRef.current) fileInputRef.current.click();
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="17 8 12 3 7 8"></polyline>
                    <line x1="12" y1="3" x2="12" y2="15"></line>
                  </svg>
                  Importar configuración
                </button>
                <button 
                  className={styles.dropdownItem} 
                  onClick={() => {
                    setIsMenuOpen(false);
                    handleExport();
                  }}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                    <polyline points="7 10 12 15 17 10"></polyline>
                    <line x1="12" y1="15" x2="12" y2="3"></line>
                  </svg>
                  Exportar configuración
                </button>
                
                <div className={styles.dropdownDivider}></div>
                
                <button className={styles.dropdownItem} onClick={handleRescan}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 4 23 10 17 10"></polyline>
                    <polyline points="1 20 1 14 7 14"></polyline>
                    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
                  </svg>
                  Escanear directorio
                </button>
                <div className={styles.dropdownDivider}></div>
                <button className={`${styles.dropdownItem} ${styles.danger}`} onClick={handleCloseProject}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 6 6 18"></path>
                    <path d="m6 6 12 12"></path>
                  </svg>
                  Cerrar proyecto
                </button>
              </div>
            )}
          </div>

          <input 
            type="file" 
            ref={fileInputRef}
            style={{ display: 'none' }}
            accept=".json"
            onChange={handleImport}
          />
        </div>
      </div>

      {phases.length === 0 ? (
        <div className={styles.emptyState}>No hay playlists cargadas</div>
      ) : (
        <div className={styles.accordionList}>
          {phases.map((phase) => {
            const isExpanded = expandedIds.has(phase.id);
            const isActive = phase.id === currentPhaseId;
            const isPlayingThisPhase = isActive && playbackStatus === 'PLAYING';
            const { coveragePct, uncoveredSeconds } = getPhaseCoverage(phase);

            return (
              <div
                key={phase.id}
                className={`${styles.accordionItem} ${isActive ? styles.accordionItemActive : ''}`}
              >
                {/* Cabecera del acordeón */}
                <div
                  className={styles.accordionHeader}
                  onClick={() => handleHeaderClick(phase.id)}
                  title="Clic para seleccionar fase y ver pistas"
                >
                  <div className={styles.headerLeft}>
                    <button
                      type="button"
                      className={styles.chevronBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleAccordion(phase.id);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      title={isExpanded ? "Contraer playlist" : "Expandir playlist"}
                    >
                      <ChevronIcon isExpanded={isExpanded} />
                    </button>
                    {isActive && <div className={styles.activeDot} title="Fase activa" />}
                    <span className={styles.phaseTitle}>{phase.displayName}</span>
                  </div>

                  <div className={styles.headerRight}>
                    <span className={styles.trackCountSmall}>
                      {phase.tracks.length}
                    </span>

                    {/* Botón reproducir playlist completa */}
                    <button
                      type="button"
                      className={styles.headerActionBtn}
                      onClick={(e) => {
                        e.stopPropagation();
                        playPhase(phase.id);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      title={`Reproducir playlist "${phase.displayName}"`}
                    >
                      {isPlayingThisPhase ? (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="var(--accent-color)" stroke="var(--accent-color)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="6" y="4" width="4" height="16"></rect>
                          <rect x="14" y="4" width="4" height="16"></rect>
                        </svg>
                      ) : (
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polygon points="5 3 19 12 5 21 5 3"></polygon>
                        </svg>
                      )}
                    </button>

                    {/* Botón eliminar playlist */}
                    <button
                      type="button"
                      className={`${styles.headerActionBtn} ${styles.deletePhaseActionBtn}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        removePhase(phase.id);
                      }}
                      onPointerDown={(e) => e.stopPropagation()}
                      title={`Eliminar playlist "${phase.displayName}"`}
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <line x1="18" y1="6" x2="6" y2="18"></line>
                        <line x1="6" y1="6" x2="18" y2="18"></line>
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Contenido expandido del acordeón */}
                {isExpanded && (
                  <div className={styles.accordionBody}>
                    {/* Controles de la fase */}
                    <div className={styles.controlsGroup}>
                      <div className={styles.controlRow}>
                        <label htmlFor={`limit-${phase.id}`}>Límite (min):</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          {coveragePct !== null && (
                            <span
                              className={`${styles.coverageBadge} ${
                                coveragePct >= 100
                                  ? styles.coverageFull
                                  : coveragePct >= 70
                                  ? styles.coverageWarn
                                  : styles.coverageLow
                              }`}
                              title={
                                coveragePct >= 100
                                  ? 'Playlist completa: cubre el tiempo límite'
                                  : `Faltan ${formatHumanDuration(uncoveredSeconds)} sin pistas`
                              }
                            >
                              {coveragePct >= 100 ? '✓ 100%' : `${coveragePct}%`}
                            </span>
                          )}
                          <input
                            id={`limit-${phase.id}`}
                            type="number"
                            min="1"
                            placeholder="0"
                            value={phase.maxDurationMinutes || ''}
                            onChange={(e) => {
                              const val = e.target.value ? parseInt(e.target.value, 10) : undefined;
                              setPhaseMaxDuration(phase.id, val && !isNaN(val) ? val : undefined);
                            }}
                            className={styles.limitInput}
                            title="Límite máximo en minutos"
                          />
                        </div>
                      </div>

                      <div className={styles.controlRow}>
                        <label>Volumen:</label>
                        <div className={styles.volumeWrapper}>
                          <DynamicVolumeIcon volume={phase.volume ?? 1.0} />
                          <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.01"
                            value={phase.volume ?? 1.0}
                            onChange={(e) => setPhaseVolume(phase.id, parseFloat(e.target.value))}
                            className={styles.volumeSlider}
                            title="Volumen de la fase"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Lista de pistas con drag-and-drop */}
                    <div className={styles.trackList}>
                      {phase.tracks.length === 0 ? (
                        <div className={styles.emptyTracksText}>Sin pistas en esta lista</div>
                      ) : (
                        <DndContext
                          sensors={sensors}
                          collisionDetection={closestCenter}
                          onDragEnd={(e) => handleDragEnd(e, phase.id)}
                        >
                          <SortableContext
                            items={phase.tracks.map((t) => t.id)}
                            strategy={verticalListSortingStrategy}
                          >
                            {phase.tracks.map((track) => (
                              <SortableTrackItem
                                key={track.id}
                                track={track}
                                isPlaying={track.id === currentTrackId && isActive}
                                onRemove={() => removeTrack(phase.id, track.id)}
                                onPlay={() => playTrack(phase.id, track.id)}
                              />
                            ))}
                          </SortableContext>
                        </DndContext>
                      )}

                      {/* Botón Añadir Pista */}
                      <input
                        type="file"
                        id={`sidebar-add-${phase.id}`}
                        multiple
                        accept="audio/*"
                        className={styles.fileInput}
                        onChange={(e) => handleAddTrack(e, phase.id)}
                      />
                      <label htmlFor={`sidebar-add-${phase.id}`} className={styles.addTrackBtn}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="12" y1="5" x2="12" y2="19"></line>
                          <line x1="5" y1="12" x2="19" y2="12"></line>
                        </svg>
                        Añadir Pista
                      </label>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
