/// <reference types="chrome" />

const OFFSCREEN_URL = "offscreen.html";

async function ensureOffscreenDocument() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)]
  });

  if (contexts.length === 0) {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: [chrome.offscreen.Reason.AUDIO_PLAYBACK],
      justification: "Keep local music playback running when the extension popup is closed."
    });
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureOffscreenDocument();
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureOffscreenDocument();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target === "background" && message?.type === "GET_PLAYER_SETTINGS") {
    chrome.storage.local.get(["minitunePlaylist", "minituneRepeat", "minituneVolume"])
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error: unknown) => sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Could not load player settings."
      }));
    return true;
  }

  // Ignore state broadcasts from the offscreen player; the popup consumes them directly.
  if (message?.type === "PLAYER_STATE_CHANGED" || message?.target === "offscreen") return false;
  (async () => {
    try {
      await ensureOffscreenDocument();
      const response = await chrome.runtime.sendMessage({
        ...message,
        target: "offscreen"
      });
      sendResponse(response ?? { ok: false, error: "Audio engine did not respond." });
    } catch (error) {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "Could not reach audio engine."
      });
    }
  })();
  return true;
});