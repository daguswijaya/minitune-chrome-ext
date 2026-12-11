import { musicDb } from "../lib/database";
import type { PlayerCommand, PlayerSnapshot, RepeatMode, Song } from "../types/music";

const audio = new Audio();
audio.preload = "metadata";

let playlistIds: string[] = [];
let currentSongId: string | null = null;
let repeatMode: RepeatMode = "off";
let volume = 0.8;
let objectUrl: string | null = null;
let lastReportedAt = 0;

function snapshot(): PlayerSnapshot {
  return {
    currentSongId,
    isPlaying: !audio.paused,
    currentTime: Number.isFinite(audio.currentTime) ? audio.currentTime : 0,
    duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    volume,
    repeatMode,
    playlistIds
  };
}

function reportState(force = false) {
  const now = Date.now();
  if (!force && now - lastReportedAt < 500) return;
  lastReportedAt = now;
  chrome.runtime.sendMessage({ type: "PLAYER_STATE_CHANGED", state: snapshot() }).catch(() => {});
}

async function loadSong(songId: string, autoplay = true) {
  const song = await musicDb.get(songId);
  if (!song) throw new Error("This song is no longer in your library.");

  if (objectUrl) URL.revokeObjectURL(objectUrl);
  objectUrl = URL.createObjectURL(song.blob);
  currentSongId = song.id;
  audio.src = objectUrl;
  audio.volume = volume;
  audio.load();

  if (autoplay) await audio.play();
  reportState(true);
}

function nextSongId(): string | null {
  if (playlistIds.length === 0) return null;
  const index = currentSongId ? playlistIds.indexOf(currentSongId) : -1;
  if (index < 0) return playlistIds[0] ?? null;
  if (index + 1 < playlistIds.length) return playlistIds[index + 1];
  return repeatMode === "all" ? playlistIds[0] : null;
}

async function playNext() {
  const next = nextSongId();
  if (next) await loadSong(next, true);
  else {
    audio.pause();
    audio.currentTime = 0;
    reportState(true);
  }
}

audio.addEventListener("ended", async () => {
  if (repeatMode === "one") {
    audio.currentTime = 0;
    await audio.play().catch(() => {});
    return;
  }
  await playNext().catch(() => {});
});
audio.addEventListener("timeupdate", () => reportState());
audio.addEventListener("play", () => reportState(true));
audio.addEventListener("pause", () => reportState(true));
audio.addEventListener("loadedmetadata", () => reportState(true));
audio.addEventListener("error", () => reportState(true));

async function handleCommand(command: PlayerCommand): Promise<{ ok: boolean; state?: PlayerSnapshot; error?: string }> {
  switch (command.type) {
    case "GET_STATE":
      return { ok: true, state: snapshot() };
    case "SET_PLAYLIST":
      playlistIds = command.songIds;
      if (currentSongId && !playlistIds.includes(currentSongId)) {
        audio.pause();
        currentSongId = null;
        audio.removeAttribute("src");
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      break;
    case "PLAY": {
      const target = command.songId ?? currentSongId ?? playlistIds[0];
      if (!target) throw new Error("Add a song to your library first.");
      if (target !== currentSongId || !audio.src) await loadSong(target, true);
      else await audio.play();
      break;
    }
    case "PAUSE":
      audio.pause();
      break;
    case "TOGGLE":
      if (audio.paused) {
        if (!currentSongId && playlistIds[0]) await loadSong(playlistIds[0], true);
        else await audio.play();
      } else audio.pause();
      break;
    case "NEXT":
      await playNext();
      break;
    case "PREVIOUS":
      if (audio.currentTime > 3) audio.currentTime = 0;
      else {
        const index = currentSongId ? playlistIds.indexOf(currentSongId) : -1;
        const previous = index > 0 ? playlistIds[index - 1] : repeatMode === "all" ? playlistIds.at(-1) : null;
        if (previous) await loadSong(previous, true);
        else audio.currentTime = 0;
      }
      break;
    case "SEEK":
      if (Number.isFinite(command.time)) audio.currentTime = Math.max(0, Math.min(command.time, audio.duration || command.time));
      break;
    case "SET_VOLUME":
      volume = Math.max(0, Math.min(1, command.volume));
      audio.volume = volume;
      break;
    case "SET_REPEAT":
      repeatMode = command.mode;
      break;
    case "REMOVE_SONG":
      playlistIds = playlistIds.filter((id) => id !== command.songId);
      if (currentSongId === command.songId) {
        audio.pause();
        currentSongId = null;
        audio.removeAttribute("src");
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      break;
  }
  reportState(true);
  return { ok: true, state: snapshot() };
}

async function restoreSettings() {
  const response: { ok: boolean; settings?: Record<string, unknown>; error?: string } =
    await chrome.runtime.sendMessage({ target: "background", type: "GET_PLAYER_SETTINGS" });
  if (!response?.ok || !response.settings) {
    throw new Error(response?.error ?? "Could not load player settings.");
  }
  const saved = response.settings;
  playlistIds = Array.isArray(saved.minitunePlaylist) ? saved.minitunePlaylist : [];
  repeatMode = saved.minituneRepeat === "all" || saved.minituneRepeat === "one" ? saved.minituneRepeat : "off";
  volume = typeof saved.minituneVolume === "number" ? Math.max(0, Math.min(1, saved.minituneVolume)) : 0.8;
  audio.volume = volume;
  reportState(true);
}

const initialization = restoreSettings();
void initialization.catch((error: unknown) => console.error("Could not initialize audio engine:", error));

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.target !== "offscreen") return;
  initialization
    .then(() => handleCommand(message as PlayerCommand))
    .then(sendResponse)
    .catch((error: unknown) => sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : "Playback command failed."
    }));
  return true;
});