# Software Design Document (SDD) - Proyecto: MomentMix

## 1. Visión General y Alcance (Scope)
MomentMix es una aplicación web *local-first* diseñada para la gestión secuencial de audio en eventos mediante fases predefinidas (ej. Recepción, Ceremonia, Almuerzo, Baile). El desarrollo sigue el paradigma *State-Driven Development*, aislando la lógica de audio y sistema de archivos de la capa visual.

### 1.1 Hitos del Proyecto
- **Hito 1 (MVP Actual):** Aplicación web local sin servidor, estable y a prueba de fallos de red. Debe estar operativa y testeada para su despliegue en producción el 25 de septiembre de 2026 en Buenos Aires. Cero dependencias externas durante la ejecución; el estado y los archivos viven en memoria.
- **Hito 2 (Escalabilidad Futura):** Migración del frontend a Tauri para acceso nativo y contenedores Docker para control remoto vía WebSockets (con UI responsiva optimizada para operar desde dispositivos móviles como un Samsung Galaxy S23+).

## 2. Arquitectura del Sistema
El sistema se divide en tres capas estrictamente separadas:

1. **Servicios Core (Core Services):** Interactúan con las APIs del navegador (`FileSystemService`, `AudioEngine`).
2. **Estado Global (State Store):** La única fuente de verdad (*Single Source of Truth*) gestionada con **Zustand**. Los servicios mutan el estado, y la UI reacciona a él de forma performante.
3. **Capa Visual (UI):** Componentes React (Vite + TypeScript) estilizados con CSS Modules (con un diseño Dark Mode premium, incorporando *glassmorphism* y micro-interacciones). Los componentes son "tontos"; solo disparan acciones del store.

## 3. Interfaces y Modelos de Datos (TypeScript)

```typescript
// types/index.ts

export type PlaybackStatus = 'IDLE' | 'PLAYING' | 'PAUSED' | 'CROSSFADING' | 'FADING_OUT';

export interface Track {
  id: string;
  filename: string;
  title: string;          // Nombre limpio a mostrar (ej. sin la extensión .mp3)
  fileRef: File;          // Referencia directa al archivo local para crear el objectURL
  duration?: number;      // En segundos, a poblarse tras la carga de metadatos
  status: 'PENDING' | 'PLAYING' | 'FINISHED';
}

export interface Phase {
  id: string;
  folderName: string;     // ej. "01_Recepcion"
  displayName: string;    // ej. "Recepción"
  tracks: Track[];
  isActive: boolean;
}

export interface AudioState {
  phases: Phase[];
  currentPhaseId: string | null;
  currentTrackId: string | null;
  playbackStatus: PlaybackStatus;
  volume: number;         // Rango de 0.0 a 1.0
}

export interface AudioActions {
  loadPhases: (phases: Phase[]) => void;
  playPhase: (phaseId: string) => void;
  playNextTrack: () => void;
  pause: () => void;
  resume: () => void;
  triggerFadeOut: (durationMs: number) => void;
  setVolume: (volume: number) => void;
}

export type MomentMixStore = AudioState & AudioActions;
```

## 4. Definición de Servicios Core y Especificaciones Técnicas

### 4.1 FileSystemService
Módulo responsable de abstraer la *File System Access API*.

- **Método principal:** `openProjectDirectory(): Promise<Phase[]>`
- **Lógica:** Llama a `window.showDirectoryPicker()`, itera sobre las subcarpetas de primer nivel, crea los objetos `Phase` (limpiando los nombres para presentación, ej. `01_Recepcion` -> `Recepción`), y dentro de cada carpeta lee los archivos `.mp3` o `.wav` para instanciar los `Track`. Deriva el campo `title` removiendo la extensión de `filename`.
- **Restricción de Seguridad:** La API de *File System* requiere una interacción inicial explícita del usuario (click). Además, si el usuario refresca la página (F5), se perderá la referencia al manejador de archivos. El sistema debe iniciar siempre con un estado "Pendiente de Carga" requiriendo volver a seleccionar la carpeta.

### 4.2 AudioEngine (Web Audio API)
Clase Singleton que abstrae la reproducción y mezcla avanzada, utilizando el **`AudioContext`**.

- **Arquitectura de Nodos:** 
  - Se utilizan instancias de `HTMLAudioElement` (alimentadas mediante `URL.createObjectURL(fileRef)`) como origen del *stream* de audio. Esto previene saturar la RAM, ya que evita el uso de `decodeAudioData` que carga la canción entera en memoria.
  - Cada elemento se enruta al `AudioContext` a través de un `MediaElementAudioSourceNode`.
  - Dicha fuente pasa por un `GainNode` individual (para control de volumen y *crossfade*) antes de conectarse al `audioContext.destination`.
- **Crossfading:** Para lograr transiciones sin cortes, el `AudioEngine` mantiene activos dos `HTMLAudioElement` y sus respectivos nodos cuando ocurre un cambio de pista. Automatiza el valor de ambos `GainNode`s usando métodos como `linearRampToValueAtTime()` (subiendo la ganancia del entrante y bajando la del saliente).
- **Responsabilidad:** No exporta componentes React. Se suscribe directamente a los cambios del *store* de Zustand (mediante `useStore.subscribe`) para reaccionar a cambios en `currentTrackId` o `playbackStatus`.
- **Eventos:** Registra eventos (`ended`, `timeupdate`) en los elementos de audio. Si un *track* finaliza, despacha la acción `playNextTrack()` del store.

## 5. Plan de Ejecución Iterativo
**Instrucciones para el Agente:** Construye este proyecto paso a paso, esperando mi confirmación antes de avanzar al siguiente bloque.

- **Paso 1: Inicialización.** Crea el proyecto con Vite (React + TS). Configura la estructura de carpetas: `/src/store`, `/src/services`, `/src/types`, `/src/components`. Crea el archivo `types/index.ts` y configura una plantilla base con CSS Modules (diseño oscuro/premium).
- **Paso 2: Estado Global.** Implementa el store en **Zustand** utilizando las interfaces `AudioState` y `AudioActions`. Configura el estado inicial y las mutaciones.
- **Paso 3: FileSystemService.** Implementa la lectura recursiva de archivos locales. Conecta un botón inicial ("Abrir Directorio") al servicio y puebla el store con los datos estructurados.
- **Paso 4: AudioEngine (Web Audio API).** Construye la clase base del motor de audio. Suscríbete al store de Zustand e implementa la reproducción básica mediante `GainNode` y `HTMLAudioElement`.
- **Paso 5: UI y Crossfade Avanzado.** Construye la interfaz en dos columnas (Timeline de Fases a la izquierda, Cola a la derecha). Implementa el motor de *Crossfade* (interpolación de volumen entre dos nodos) y los controles de reproducción.

## 6. Producto, UX y UI (Experiencia de Usuario)
El diseño de MomentMix no debe imitar a un reproductor de uso personal, sino a un panel de control de misión crítica para eventos en vivo. Quien opere la aplicación estará bajo presión y no debe cometer errores que generen silencios incómodos en momentos clave (como la firma o el brindis).

### 6.1 Principios de Diseño (UX)
- **A prueba de errores (Foolproof):** Las acciones destructivas o de cambio brusco (como saltar de fase mientras hay música sonando) deben tener una confirmación visual o ejecutar un *crossfade* automático en lugar de un corte seco.
- **Protección contra cierre accidental (`window.onbeforeunload`):** Si hay una fase activa o música sonando, el navegador debe lanzar una alerta bloqueante si el usuario intenta cerrar la pestaña o presiona F5. Esta es la última línea de defensa en un evento en vivo.
- **Cero Silencios (No Dead Air):** La interfaz debe proveer alertas visuales sutiles (cambio de color, parpadeo tenue) cuando la lista de reproducción de la fase actual esté a punto de terminar.
- **Prevención de Suspensión:** La aplicación debe implementar la *Wake Lock API* del navegador de forma automática al iniciar la reproducción para evitar que la pantalla de la laptop se apague o entre en reposo durante momentos largos (como el almuerzo).
- **Visibilidad en Entornos Reales:** El diseño debe ser obligatoriamente en **Dark Mode premium**. En salones de eventos, una pantalla blanca brillante resulta molesta.

### 6.2 Estructura de la Interfaz (UI Layout)
La pantalla debe aprovechar todo el ancho disponible (Full-width) sin scroll general en el *body*, dividida en las siguientes áreas:

#### A. Panel Lateral Izquierdo: El Timeline (30% del ancho)
- Muestra la lista de Fases (Carpetas) en orden vertical.
- **Estado visual claro:** La fase activa debe estar fuertemente resaltada (usando un panel con efecto *glassmorphism* y un borde sutil luminoso). Las fases ya completadas deben verse atenuadas (opacidad reducida).
- Debe mostrar un indicador visual de "Sonando ahora" junto a la fase activa.

#### B. Panel Central/Derecho: Cola de Reproducción (70% del ancho)
- Muestra las canciones (Tracks) de la Fase seleccionada, permitiendo scroll interno independiente.
- **Código de colores por estado:**
  - **Reproducido:** Texto gris oscuro / opacidad baja.
  - **Sonando ahora:** Tipografía más grande, en negrita, con un indicador animado (mini ecualizador visual) y color de acento.
  - **En cola:** Texto estándar de alto contraste.

#### C. Barra Inferior: Controles de Mando (Sticky Bottom)
- Panel anclado en la parte inferior, siempre visible, con fondo desenfocado (`backdrop-filter: blur`).
- **Botones XXL (Fat-finger proof):** Los controles principales (Play, Pause, Next) deben tener un área de clic muy amplia para no fallar al presionarlos rápido.
- **Botón de Emergencia / Transición:** Un botón destacado de "Fade Out" (Desvanecer). Este es el control más importante del operador para terminar una canción elegantemente si un momento del evento acaba antes de lo previsto.
- Slider de control de volumen general visible y accesible.

### 6.3 Sistema de Diseño (CSS Modules)
- **Tipografía:** Sans-serif moderna, geométrica y de alta legibilidad (ej. Inter, Poppins o tipografía del sistema de Apple). Tamaños de fuente grandes.
- **Colores y Estética:**
  - **Fondo General:** Negro profundo (`#0A0A0A` a `#121212`) con sutiles gradientes radiales muy oscuros de fondo para dar profundidad.
  - **Superficies (Glassmorphism):** Paneles translúcidos con fondos rgba oscuros (`rgba(255, 255, 255, 0.05)`), bordes sutiles de 1px (`rgba(255, 255, 255, 0.1)`) y desenfoque (`backdrop-filter: blur(12px)`).
  - **Texto principal:** Blanco crudo (`#EDEDED`) para máxima legibilidad.
  - **Acento (Active State):** Un color vibrante y elegante (ej. un tono ámbar tenue o azul cian, dependiendo de la paleta elegida) aplicado de forma minimalista en indicadores y textos clave, sin saturar la pantalla.
  - **Peligro/Alerta:** Rojo suave o Naranja (exclusivo para botones críticos como Fade Out o advertencias).

## 7. Políticas de Resiliencia en Código (Misión Crítica)
Dado el contexto de la aplicación, el motor de audio y la UI operan bajo un conjunto estricto de prácticas de seguridad:

- **Garbage Collection Manual (AudioNodes):** Para prevenir el desbordamiento de RAM en eventos largos, cada vez que finaliza un *track* (o un *crossfade*), los grafos de `GainNode` se desconectan explícitamente (`.disconnect()`) y las referencias de objeto de memoria se liberan (`URL.revokeObjectURL`).
- **Autoplay Policy Bypass:** Para prevenir el silencio derivado del estado `suspended` del `AudioContext` (políticas antispam de Chrome/Safari), el contexto se despierta de manera síncrona en el *Call Stack* de la interacción inicial de usuario (`handleOpenDir`).
- **Recuperación de Visibilidad:** El candado de `WakeLock` se pierde si el operador cambia de ventana. Un listener de `visibilitychange` regenera el bloqueo automáticamente al regresar a la pestaña, blindando el equipo contra suspensiones letales.
- **Tolerancia a LAN (Contexto Inseguro):** El uso de APIs reservadas a HTTPS (como `crypto.randomUUID`) poseen fallbacks para `Math.random()`, permitiendo servir MomentMix por IP local (ej. `http://192.168.1.50:5173`) sin crashear.