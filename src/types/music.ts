export type RepeatMode = "off" | "all" | "one";

export interface Song {
  id: string;
  title: string;
  artist: string;
  filename: string;
  mimeType: string;
  duration: number;
  size: number;
  blob: Blob;
  createdAt: number;
}

export interface PlayerSnapshot {
  currentSongId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  repeatMode: RepeatMode;
  playlistIds: string[];
}

export type PlayerCommand =
  | { type: "GET_STATE" }
  | { type: "PLAY"; songId?: string }
  | { type: "PAUSE" }
  | { type: "TOGGLE" }
  | { type: "NEXT" }
  | { type: "PREVIOUS" }
  | { type: "SEEK"; time: number }
  | { type: "SET_VOLUME"; volume: number }
  | { type: "SET_REPEAT"; mode: RepeatMode }
  | { type: "SET_PLAYLIST"; songIds: string[] }
  | { type: "REMOVE_SONG"; songId: string };

export interface PlayerResponse {
  ok: boolean;
  state?: PlayerSnapshot;
  error?: string;
}