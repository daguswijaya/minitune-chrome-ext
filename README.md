# MiniTune — Chrome Extension

A minimal, local-first music player for Chrome. Import audio files, build a local library, play/pause, skip tracks, seek, adjust volume, and repeat one/all. Playback is hosted in a Chrome Offscreen Document so it can continue after the popup closes.

## Requirements

- Google Chrome with Manifest V3 and the Offscreen API
- Node.js 20 or newer
- npm

## Install dependencies and build

```bash
npm install
npm run build
```

The production extension is generated in `dist/`.

## Load into Chrome

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Click **Load unpacked**.
4. Select this project's `dist` directory.
5. Pin MiniTune from the Extensions menu.

After changing source code, run `npm run build` again and click Reload on the extension card.

## Use

- Click the MiniTune toolbar icon.
- Click **Add music** and select one or more audio files.
- Click a track to play it.
- Use the center button for play/pause; the side buttons skip tracks.
- Click the repeat icon to cycle through **Off → Repeat all → Repeat one**.
- Adjust volume with the slider.
- Remove tracks with the trash icon.

## Supported formats

Actual format support depends on the codecs available in your Chrome installation. MP3, WAV, OGG, FLAC, M4A/AAC, and WebM are accepted for import; not every browser build supports every codec.

## Architecture

- React + TypeScript + Vite for the popup.
- Chrome Manifest V3 service worker for lifecycle and message routing.
- Offscreen Document with `HTMLAudioElement` for persistent audio playback.
- The service worker loads saved preferences for the offscreen player.
- IndexedDB for audio blobs and song metadata.
- `chrome.storage.local` for small playback preferences and playlist IDs.

## Notes and limitations

- The library is stored locally in the extension's IndexedDB. Removing the extension or clearing its site data can remove the library.
- Track titles currently come from filenames; embedded ID3 metadata and artwork are not parsed.
- This MVP intentionally has no account, backend, online streaming, or cloud sync.
- The popup is 380px wide and designed as a compact dark player.
- Browser autoplay policies can still block playback in unusual contexts; starting playback from a user click normally satisfies the requirement.

## Development

```bash
npm run dev
```

The Vite dev server is useful for UI iteration, but Chrome extension APIs and the offscreen engine should be tested using the production build loaded from `dist/`.
