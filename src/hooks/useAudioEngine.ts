import { useEffect, useRef } from 'react';
import { AudioEngine } from '../services/AudioEngine';

export const useAudioEngine = () => {
  const engineRef = useRef<AudioEngine | null>(null);

  useEffect(() => {
    // Initialize the singleton instance and subscribe to store once
    if (!engineRef.current) {
      engineRef.current = AudioEngine.getInstance();
    }
  }, []);

  return engineRef.current;
};
