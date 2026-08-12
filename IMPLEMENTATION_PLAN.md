# Plan de Implementación: MomentMix MVP (V2 Final)

Este documento define la guía paso a paso para ejecutar la construcción del MVP de MomentMix, respetando las decisiones de negocio establecidas y la arquitectura inicial (`ARCHITECTURE.md`), incorporando el **Control de Timeline y Programación Horaria**.

## 1. Inicialización de Proyecto y Estructura (Completado/En Progreso)
- El proyecto Vite React + TS ya está inicializado.
- **Tipado (`/src/types/index.ts`):** 
  - La interfaz `Phase` incluye la propiedad opcional `scheduledTime?: string` (formato "HH:mm") y `colorCode?: string` (para distinguir fases en la UI).
  - La interfaz `AudioState` (o el store) incluye `crossfadeDuration: number` (rango 1 a 10 segundos).

## 2. Estado Global - Zustand
- **Archivo principal:** `src/store/useStore.ts`.
- **Nuevas Acciones Requeridas:**
  - `setCrossfadeDuration(seconds: number): void`
  - `setPhaseScheduledTime(phaseId: string, time: string): void` (Para ingresar horas manualmente en la UI).
  - Las acciones estándar: `loadPhases`, `playPhase`, `playNextTrack`, `triggerFadeOut`, `setVolume`.

## 3. Servicio Core: FileSystemService
- **Archivo principal:** `src/services/FileSystemService.ts`.
- **Lógica:**
  - Leer y filtrar archivos `.mp3` y `.wav` dentro de subcarpetas seleccionadas por `window.showDirectoryPicker()`.
  - Asignar a cada fase creada un color distinto (ej. iterando sobre una paleta predefinida) para su identificación visual.

## 4. Servicio Core: AudioEngine
- **Archivo principal:** `src/services/AudioEngine.ts`.
- **Reglas de Negocio:**
  - Control de Memoria mediante `URL.revokeObjectURL()`.
  - **Bucle de Fase Activa:** Reiniciar la fase (índice 0) si se acaba la lista.
  - **Crossfade Automático y Manual:** Transición entre pistas usando `linearRampToValueAtTime`. Si cambia la fase abruptamente, hacer crossfade de emergencia.
  - Botón Fade Out para detener todo progresivamente en 3s.

## 5. Servicio Core: SchedulerEngine (Control de Horario)
- **Archivo principal:** `src/services/SchedulerEngine.ts` o un Hook global `useTimeScheduler.ts`.
- **Propósito:** Un `setInterval` (tick cada 1s o 5s) que obtenga la hora del sistema.
- **Lógica:** Si la hora actual en formato "HH:mm" coincide con el `scheduledTime` de una fase que **no** está reproduciéndose, el Scheduler despachará la acción `playPhase` a esa nueva fase, provocando que el `AudioEngine` inicie el *Crossfade de Emergencia* automáticamente.

## 6. UI y Experiencia Visual (Control de Timeline)
- **Timeline de Fases (Sidebar Izquierdo):**
  - Debe mostrar un Reloj Global en la parte superior.
  - Cada Fase estará renderizada como una tarjeta, identificada por el **color asignado** (`colorCode`).
  - La tarjeta de la Fase tendrá un pequeño input visual para ajustar la hora de inicio (`scheduledTime`).
- **Barra Inferior (Sticky Bottom):**
  - Controles de reproducción con botones XXL.
  - Slider de segundos para ajuste del crossfade en vivo.
- **Estética Global:** Dark Mode Premium, sin scroll global, diseño *glassmorphism*.
