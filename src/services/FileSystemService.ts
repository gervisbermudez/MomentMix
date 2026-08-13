import type { Phase, Track } from '../types';

const generateId = () => {
  return (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID()
    : Math.random().toString(36).substring(2, 11);
};

export class FileSystemService {
  public static async openProjectDirectory(): Promise<{phases: Phase[], projectName: string}> {
    try {
      // File System Access API is not standard TypeScript yet, use any for now
      if (!('showDirectoryPicker' in window)) {
        throw new Error('File System Access API is not supported in this browser.');
      }

      const dirHandle = await (window as any).showDirectoryPicker();
      const phases: Phase[] = [];

      // Iterate over top-level directories
      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'directory') {
          const phaseDirHandle = entry as any;
          const tracks: Track[] = [];

          // Iterate over files in the phase directory
          for await (const fileEntry of phaseDirHandle.values()) {
            if (fileEntry.kind === 'file') {
              const fileHandle = fileEntry as any;
              const file: File = await fileHandle.getFile();
              
              // Filter audio files
              if (file.name.toLowerCase().endsWith('.mp3') || file.name.toLowerCase().endsWith('.wav')) {
                const title = file.name.replace(/\.[^/.]+$/, ""); // Remove extension
                
                const duration = await new Promise<number>((resolve) => {
                  const objectUrl = URL.createObjectURL(file);
                  const audio = new Audio(objectUrl);
                  audio.onloadedmetadata = () => {
                    URL.revokeObjectURL(objectUrl);
                    resolve(audio.duration);
                  };
                  audio.onerror = () => {
                    URL.revokeObjectURL(objectUrl);
                    resolve(0);
                  };
                });

                tracks.push({
                  id: generateId(),
                  filename: file.name,
                  title: title,
                  fileRef: file,
                  duration: duration,
                  status: 'PENDING',
                });
              }
            }
          }

          // Sort tracks by filename to maintain order (e.g., 01_track.mp3, 02_track.mp3)
          tracks.sort((a, b) => a.filename.localeCompare(b.filename));

          // Clean folder name for display (e.g., '01_Recepcion' -> 'Recepcion')
          let displayName = entry.name;
          displayName = displayName.replace(/^\d+_?/, '').replace(/_/g, ' ').trim();

          phases.push({
            id: generateId(),
            folderName: entry.name,
            displayName: displayName,
            tracks: tracks,
            isActive: false,
          });
        }
      }

      // Sort phases by folderName to maintain logical order
      phases.sort((a, b) => a.folderName.localeCompare(b.folderName));

      return { phases, projectName: dirHandle.name };
    } catch (error) {
      console.error('Error opening directory:', error);
      throw error; 
    }
  }
}
