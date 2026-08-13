# 🎛️ MomentMix

![React](https://img.shields.io/badge/react-%2320232a.svg?style=for-the-badge&logo=react&logoColor=%2361DAFB)
![TypeScript](https://img.shields.io/badge/typescript-%23007ACC.svg?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/vite-%23646CFF.svg?style=for-the-badge&logo=vite&logoColor=white)
![Zustand](https://img.shields.io/badge/zustand-%2320232a.svg?style=for-the-badge&logo=react&logoColor=white)

**MomentMix** es una aplicación web *local-first* de grado profesional diseñada para la gestión secuencial y automatizada de audio en eventos en vivo de misión crítica (Bodas, Conferencias, Fiestas). Opera bajo la premisa absoluta de **"Cero Silencios"** y garantiza resiliencia total frente a fallos de red al no depender de servidores externos.

---

## 🎯 Características Principales

*   **Offline & Local-First por Diseño:** Utiliza la *File System Access API* para acceder recursivamente a los audios locales, sin latencia ni dependencias de nube.
*   **Motor Web Audio de Precisión:** Arquitectura basada en grafos de `GainNode` para transiciones *crossfade* suaves, sin saturación del heap de memoria y con prevención del *Autoplay Policy*.
*   **Manejo Inteligente de Fases:** Estructura basada en la taxonomía de carpetas del sistema. Organiza el evento cronológicamente (Ej. `01_Recepcion`, `02_Ceremonia`).
*   **Resiliencia y Protección Crítica:**
    *   **Autorecovery y Wake Lock:** Evita que el sistema operativo entre en reposo o apague la pantalla.
    *   **Bloqueo de Interrupción (`beforeunload`):** Intercepción nativa contra el cierre o refresco accidental (F5) de la pestaña.
    *   **Garbage Collection Manual:** Liberación explícita de `ObjectURLs` y desconexión de nodos de audio para soporte de operaciones ininterrumpidas de más de 8 horas.

---

## 🏗️ Arquitectura de Software

MomentMix sigue un patrón **State-Driven** apoyado en un modelo de capas estrictas, asegurando que la interfaz de usuario sea solo una representación reactiva del motor de audio subyacente.

```mermaid
graph TD;
    subgraph UI Layer
      React[React UI Components]
      CSS[CSS Modules - Premium Dark Mode]
    end

    subgraph State Management
      Zustand[(Zustand Store)]
    end

    subgraph Core Services
      Audio[AudioEngine WebAudio API]
      FS[FileSystem Service]
    end

    React -.-> |Dispatches Actions| Zustand
    FS -.-> |Populates Tracks| Zustand
    Audio -.-> |Listens to Changes| Zustand
    Zustand -.-> |Re-renders| React
    Audio -.-> |Hardware Output| Speaker
```

---

## 📂 Estructura de Archivos Soportada

El sistema procesa automáticamente tu evento basándose en la nomenclatura de tus carpetas. Selecciona la carpeta raíz ("Abrir Directorio") y MomentMix hará el resto. Formatos soportados: `.mp3` y `.wav`.

```text
/Mi_Evento_Premium
├── 01_Recepcion
│   ├── jazz_suave_1.mp3
│   └── saxo_lounge.mp3
├── 02_Ceremonia
│   └── entrada_principal.wav
└── 03_Fiesta
    ├── hit_verano.mp3
    └── clasico.mp3
```

---

## 🚀 Guía de Inicio Rápido (Desarrollo)

> **⚠️ Requisito de Entorno:** MomentMix requiere de un navegador basado en Chromium (Google Chrome, Microsoft Edge, Brave) debido a la utilización exhaustiva de la `File System Access API`.

1.  **Clonar e instalar dependencias:**
    ```bash
    npm install
    ```
2.  **Ejecutar servidor de desarrollo:**
    ```bash
    npm run dev
    ```
3.  Abrir `http://localhost:5173`. 

---

## 🧪 Estrategia de Testing y QA

El desarrollo ha sido rigurosamente supervisado bajo estándares de Staff Engineering, prestando vital atención a:
*   **Memory Leaks:** Auditorías continuas del Heap Snapshot para garantizar que los audios salientes son completamente eliminados por el recolector de basura.
*   **Stress Testing:** Validación del cambio simultáneo de múltiples *tracks* con colisión de transiciones (Crossfades) concurrentes.
*   **State Stability:** Desacoplamiento de componentes de UI que previene re-renders innecesarios durante eventos `timeupdate` del audio.

---

*Diseñado y desarrollado con precisión técnica.*
