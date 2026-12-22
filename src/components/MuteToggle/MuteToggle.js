import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import useSettingsStore from '../../stores/useSettingsStore';
import { blurAfterPointerClick } from '../../utils/motion';

export default function MuteToggle() {
  const muted = useSettingsStore((s) => s.muted);
  const toggleMuted = useSettingsStore((s) => s.toggleMuted);
  const label = muted ? 'Unmute all sound' : 'Mute all sound';

  return (
    <button
      type="button"
      onClick={(e) => {
        blurAfterPointerClick(e);
        toggleMuted();
      }}
      // The label names what the button will do, so it's not also marked
      // aria-pressed (screen readers would read "Unmute all sound, pressed").
      aria-label={label}
      title={label}
      className={`flex items-center justify-center p-2 rounded-lg border transition-colors ${
        muted
          ? 'border-gray-700 text-gray-500 hover:text-gray-300'
          : 'border-gray-800 text-gray-400 hover:text-white'
      }`}
    >
      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
    </button>
  );
}
