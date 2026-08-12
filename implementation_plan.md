# Especificaciones Técnicas de Frontend - MomentMix

Este documento define las bases arquitectónicas y los patrones de diseño para el frontend de MomentMix, asegurando un desarrollo escalable, performante y alineado con las restricciones del proyecto MVP (Vite, React, TypeScript, Zustand, CSS Modules, APIs Nativas).

## Sección 1: Estructura de Carpetas (Folder Tree)

El proyecto adoptará una estructura basada en dominios y responsabilidades estrictas dentro de `/src`. Se evitará el anidamiento profundo.

```text
src/
├── components/           # Componentes de React (PascalCase)
│   ├── ui/               # Dumb/Presentational components (ej. Button, ProgressBar, Card)
│   │                     # No tienen conexión con Zustand ni servicios. Reciben props.
│   └── player/           # Smart/Container components (ej. Timeline, Deck, Controls)
│                         # Conectados al store de Zustand y a los Custom Hooks.
├── store/                # Estado global (camelCase)
│   ├── slices/           # Fragmentos lógicos del estado (playerSlice.ts, fileSlice.ts)
│   └── useStore.ts       # Store unificado de Zustand
├── services/             # Lógica pura en Vanilla JS/TS (PascalCase para clases)
│   ├── FileSystemService.ts # Integración con File System Access API
│   └── AudioEngine.ts    # Motor de Web Audio API (Singleton)
├── hooks/                # Custom Hooks de React (camelCase)
│   ├── useAudioEngine.ts # Puente de conexión entre React y AudioEngine
│   └── usePhaseLoader.ts # Orquestación entre FileSystemService y Zustand
├── styles/               # CSS global y tokens (kebab-case)
│   ├── index.css         # Reset y variables globales (:root)
│   └── animations.css    # Keyframes reusables
├── types/                # Definiciones y contratos TS (index.ts)
├── utils/                # Funciones puras de ayuda (timeFormat.ts, math.ts)
├── App.tsx               # Root component (Layout principal)
└── main.tsx              # Entry point (Vite)
```

**Reglas de Nomenclatura:**
- Archivos de componentes React: `PascalCase.tsx`.
- Archivos de hooks y lógica: `camelCase.ts`.
- Archivos de estilos: `[ComponentName].module.css` (PascalCase).
- Clases Vanilla TS: `PascalCase.ts`.

## Sección 2: Estrategia de Gestión de Estado y Rendimiento (Zustand)

El mayor riesgo en una aplicación de audio es la pérdida de rendimiento por re-renders innecesarios en el Virtual DOM de React.

**Estructura del Store:**
Utilizaremos un **Store Único dividido en Slices** (Patrón *Slice Pattern* de Zustand). Esto permite agrupar la lógica sin perder la capacidad de que un slice lea datos de otro (ej. el player necesita saber qué archivos cargó el file slice).
- `createPlayerSlice`: Maneja el estado de reproducción (`playbackStatus`, `currentTrackId`, `volume`).
- `createFileSlice`: Maneja la estructura de carpetas (`phases`, `tracks`).

**Estrategia de Actualización de Progreso (Evitar 60fps re-renders):**
Está estrictamente prohibido guardar el `currentTime` (tiempo actual de la canción en milisegundos) dentro del store de Zustand. Si lo hiciéramos, toda la aplicación, o al menos los componentes suscritos, se re-renderizarían en cada frame.

*Solución Técnica:* 
Se utilizará un **ciclo de `requestAnimationFrame` aislado** dentro del componente presentacional `<ProgressBar />`.
1. `<ProgressBar />` recibe una referencia (Ref) a un nodo del DOM (ej. la barra de llenado y el texto de tiempo).
2. Internamente, inicializa un `requestAnimationFrame` que consulta directamente `AudioEngine.getInstance().getCurrentTime()`.
3. Actualiza el ancho (style.width) y el texto (textContent) mutando el DOM de forma directa.
Esto logra 60fps de fluidez visual garantizando **CERO re-renders** en el ciclo de vida de React.

## Sección 3: Integración del Motor de Audio (Patrón de Conexión)

El motor de audio debe sobrevivir a los ciclos de vida de React (montajes, desmontajes y StrictMode) sin duplicar nodos de audio ni generar "fugas de sonido".

**Patrón Singleton en Vanilla TS:**
El `AudioEngine` será una clase estricta.

```typescript
// Firma conceptual
class AudioEngine {
  private static instance: AudioEngine;
  private context: AudioContext;
  
  private constructor() { /* inicialización perezosa */ }
  
  public static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }
  
  public play(track: Track): void { ... }
  public fadeOut(durationMs: number): void { ... }
}
```

**Patrón de Conexión en React (Custom Hook):**
Los componentes "Smart" nunca instanciarán la clase directamente. Utilizarán un Hook `useAudioEngine` que encapsulará la obtención de la instancia y garantizará la estabilidad de las funciones mediante `useCallback` para no romper dependencias en los efectos de React.

```typescript
// Firma conceptual
export const useAudioEngine = () => {
  const engine = AudioEngine.getInstance();
  
  const play = useCallback((track: Track) => engine.play(track), [engine]);
  const fadeOut = useCallback(() => engine.fadeOut(2000), [engine]);
  
  return { play, fadeOut };
};
```

## Sección 4: Arquitectura CSS y Glassmorphism

Mantendremos el stack limpio utilizando exclusívamente **CSS Modules** para lograr un scope local por componente, previniendo colisiones de clases (ej. `.card` en `Timeline.module.css` no colisionará con `.card` en `TrackList.module.css`).

**Esquema de Variables CSS Globales (`styles/index.css`):**
Toda la paleta de colores y el sistema *Glassmorphism* se definirá en el `:root`. Los componentes leerán estas variables, garantizando consistencia absoluta en el Dark Mode Premium.

```css
:root {
  /* Fondo y Superficies Base */
  --bg-app: #0A0A0A;          /* Negro profundo para salón de eventos */
  --text-main: #EDEDED;       /* Blanco crudo, no puro (anti-fatiga) */
  --text-muted: #888888;
  
  /* Colores de Acento y Alerta */
  --accent-color: #00E5FF;    /* Cian técnico brillante para 'Sonando ahora' */
  --danger-color: #FF3B30;    /* Rojo sutil de iOS para FadeOut/Emergencia */

  /* Glassmorphism Design Tokens */
  --glass-bg: rgba(255, 255, 255, 0.03);          /* Fondo ultra translúcido */
  --glass-bg-hover: rgba(255, 255, 255, 0.08);    /* Highlight en hover */
  --glass-border: rgba(255, 255, 255, 0.08);      /* Borde de 1px brillante sutil */
  --glass-blur: blur(16px);                       /* Filtro base */
  --glass-shadow: 0 8px 32px 0 rgba(0, 0, 0, 0.6); /* Sombra para despegar del fondo */
  
  /* Tipografía */
  --font-sans: 'Inter', system-ui, -apple-system, sans-serif;
}
```

**Uso en CSS Modules:**
Cualquier panel lateral (ej. el Timeline de Fases) simplemente aplicará:
```css
/* Timeline.module.css */
.panel {
  background: var(--glass-bg);
  backdrop-filter: var(--glass-blur);
  -webkit-backdrop-filter: var(--glass-blur);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
  border-radius: 12px;
}
```

---

> [!IMPORTANT]
> **Aprobación de la Especificación**
> Revisa este documento técnico. Si el enfoque arquitectónico (especialmente la resolución de rendimiento con `requestAnimationFrame` y el Singleton de Audio) cumple con tus expectativas, **aprueba este plan** y procederemos de inmediato con la creación del proyecto Vite y el scaffolding inicial.
