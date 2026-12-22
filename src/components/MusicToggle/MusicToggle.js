import React from 'react';
import { Music } from 'lucide-react';
import useSettingsStore from '../../stores/useSettingsStore';
import { blurAfterPointerClick } from '../../utils/motion';

// Background music on / off. Independent preference from MuteToggle (master
// mute); when master-muted, music is inaudible and the icon reflects that.
export default function MusicToggle() {
  const muted = useSettingsStore((s) => s.muted);
  const musicMuted = useSettingsStore((s) => s.musicMuted);
  const toggleMusicMuted = useSettingsStore((s) => s.toggleMusicMuted);
  const effectivelyMuted = muted || musicMuted;
  const label = muted
    ? (musicMuted ? 'Turn music on (all sound is muted)' : 'Turn music off (all sound is muted)')
    : (musicMuted ? 'Turn music on' : 'Turn music off');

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
      data-effectively-muted={effectivelyMuted ? 'true' : 'false'}
      data-master-muted={muted ? 'true' : 'false'}
      className={`flex items-center justify-center p-2 rounded-lg border transition-colors ${
        muted
          ? 'border-gray-700 text-gray-600 opacity-60 hover:text-gray-400'
          : musicMuted
            ? 'border-gray-700 text-gray-500 hover:text-gray-300'
            : 'border-gray-800 text-gray-400 hover:text-white'
      }`}
    >
      <span className="relative flex">
        <Music size={16} />
        {effectivelyMuted && (
          // lucide has no "music off" icon: strike the note through.
          <span
            aria-hidden="true"
            data-testid="music-muted-strike"
            className="absolute left-1/2 top-1/2 h-[1.5px] w-[22px] -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded bg-current"
          />
        )}
      </span>
    </button>
  );
}
