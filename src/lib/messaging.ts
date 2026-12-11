import type { PlayerCommand, PlayerResponse } from "../types/music";

export function sendPlayerCommand(command: PlayerCommand): Promise<PlayerResponse> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(command, (response: PlayerResponse | undefined) => {
      const error = chrome.runtime.lastError;
      if (error) resolve({ ok: false, error: error.message });
      else resolve(response ?? { ok: false, error: "No response from the audio engine." });
    });
  });
}