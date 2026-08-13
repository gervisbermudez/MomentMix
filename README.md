# MomentMix

MomentMix es una aplicación web *local-first* de grado profesional diseñada para la gestión secuencial de audio en eventos en vivo (Bodas, Conferencias, Fiestas). Opera bajo la premisa de "Cero Silencios" y no requiere conexión a internet para funcionar, asegurando resiliencia total frente a fallos de red.

## Características Principales (Hito 1 - MVP)

- **Local-First & Offline:** Cero dependencias externas durante la ejecución. Usa la *File System Access API* para leer los audios directamente desde el disco duro local sin subir nada a la nube ni descodificar la pista entera en memoria RAM.
- **Motor de Audio Avanzado (Web Audio API):** Procesamiento de *crossfades* a través de grafos de nodos (`GainNode`) para transiciones fluidas y sin cortes.
- **Gestor de Fases:** Divide tu evento en momentos estructurados (Ej. 01_Recepcion, 02_Ceremonia, 03_Baile) basándose en la estructura de carpetas de tu PC.
- **Protección de Misión Crítica:**
  - *Wake Lock API con Auto-Recovery*: Previene que la pantalla se apague, renovando el candado automáticamente si cambias de pestaña.
  - *Bloqueo de Cierre Accidental (`beforeunload`)*: Evita recargar la página o perder los punteros de disco (F5) si el panel está en uso.
  - *Context Unlocking*: Desbloqueo forzado del `AudioContext` en el primer clic para saltar la estricta "Autoplay Policy" del navegador.
  - *Memory Safe*: Desconexión manual en cascada de los nodos de Web Audio (`disconnect`) probada para no saturar el Heap JS en maratones de 8+ horas.

## Tecnologías Utilizadas

- **Core:** React 19 + TypeScript + Vite
- **Estado Global:** Zustand
- **Audio:** Native Web Audio API (`AudioContext`, `MediaElementAudioSourceNode`)
- **Estilos:** CSS Modules (Dark Mode Premium)

## Estructura de Directorios

La aplicación espera que selecciones un directorio raíz ("Abrir Directorio") que contenga subcarpetas numeradas. Estas se convertirán en "Fases". Solo se cargarán archivos `.mp3` y `.wav`.

```text
/Mi_Evento_2026
├── 01_Recepcion
│   ├── jazz_1.mp3
│   └── bossanova.mp3
├── 02_Ceremonia
│   └── marcha_nupcial.wav
└── 03_Fiesta
    ├── hit_verano.mp3
    └── clasico.mp3
```

## Desarrollo (Local Setup)

1. Instalar dependencias: `npm install`
2. Iniciar el servidor local: `npm run dev`
3. Abre `http://localhost:5173`. 
> **Nota de Compatibilidad:** Se requiere un navegador basado en Chromium (Google Chrome, Microsoft Edge, Brave) para soporte nativo completo de la `File System Access API`. Safari / Firefox tienen un soporte limitado o nulo de lectura recursiva de directorios.
