import React from 'react';
import { Music } from 'lucide-react';
import useSettingsStore from '../../stores/useSettingsStore';
import { blurAfterPointerClick } from '../../utils/motion';

// Background music on / off. Separate from MuteToggle (sound effects).
export default function MusicToggle() {
  const musicMuted = useSettingsStore((s) => s.musicMuted);
  const toggleMusicMuted = useSettingsStore((s) => s.toggleMusicMuted);
  const label = musicMuted ? 'Turn music on' : 'Turn music off';

  return (
    <button
      type="button"
      onClick={(e) => {
        blurAfterPointerClick(e);
        toggleMusicMuted();
      }}
      // Like MuteToggle: the label names the action, so no aria-pressed.
      aria-label={label}
      title={label}
      className={`flex items-center justify-center p-2 rounded-lg border transition-colors ${
        musicMuted
          ? 'border-gray-700 text-gray-500 hover:text-gray-300'
          : 'border-gray-800 text-gray-400 hover:text-white'
      }`}
    >
      <span className="relative flex">
        <Music size={16} />
        {musicMuted && (
          // lucide has no "music off" icon: strike the note through.
          <span
            aria-hidden="true"
            className="absolute left-1/2 top-1/2 h-[1.5px] w-[22px] -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded bg-current"
          />
        )}
      </span>
    </button>
  );
}
