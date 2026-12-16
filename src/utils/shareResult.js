// Shares a result the best way the browser allows, in this order:
//   1. the share sheet with the image card (navigator.share + canShare({ files }))
//   2. the share sheet with the text
//   3. copy the text to the clipboard
//   4. download the image card
// Returns what happened: 'shared' | 'copied' | 'downloaded' | 'cancelled' |
// 'failed'. Closing the share sheet is 'cancelled', never an error.
// `env` stands in for { navigator, document, URL } in tests.

function isAbort(err) {
  return Boolean(err) && (err.name === 'AbortError');
}

export async function shareResult({ text, title, blob = null, fileName = 'stop-the-clock.png' }, env = {}) {
  const nav = env.navigator || (typeof navigator !== 'undefined' ? navigator : undefined);
  const doc = env.document || (typeof document !== 'undefined' ? document : undefined);
  const url = env.URL || (typeof URL !== 'undefined' ? URL : undefined);

  if (nav && typeof nav.share === 'function') {
    let file = null;
    if (blob && typeof File === 'function') {
      try {
        file = new File([blob], fileName, { type: 'image/png' });
      } catch (e) {
        file = null;
      }
    }
    try {
      if (file && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
        await nav.share({ files: [file], text, title });
        return 'shared';
      }
      await nav.share({ text, title });
      return 'shared';
    } catch (err) {
      if (isAbort(err)) return 'cancelled';
      // Not allowed or failed: fall through to copy / download.
    }
  }

  if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return 'copied';
    } catch (e) {
      // e.g. permission denied: try the download instead
    }
  }

  if (blob && doc && url && typeof url.createObjectURL === 'function') {
    try {
      const href = url.createObjectURL(blob);
      const a = doc.createElement('a');
      a.href = href;
      a.download = fileName;
      a.rel = 'noopener';
      doc.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => url.revokeObjectURL && url.revokeObjectURL(href), 1000);
      return 'downloaded';
    } catch (e) {
      return 'failed';
    }
  }

  return 'failed';
}

export const SHARE_FEEDBACK = {
  shared: 'Shared!',
  copied: 'Copied!',
  downloaded: 'Saved image',
  cancelled: '',
  failed: "Couldn't share on this device",
};
