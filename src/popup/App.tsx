import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines, Disc3, ListMusic, Music2, Pause, Play, Plus, Repeat,
  SkipBack, SkipForward, Trash2, Volume2, VolumeX, X
} from "lucide-react";
import { musicDb } from "../lib/database";
import { sendPlayerCommand } from "../lib/messaging";
import type { PlayerSnapshot, RepeatMode, Song } from "../types/music";

const ACCEPTED = new Set(["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/ogg", "audio/flac", "audio/mp4", "audio/aac", "audio/webm"]);
const formatTime = (value: number) => {
  if (!Number.isFinite(value)) return "0:00";
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};
const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
const makeId = () => crypto.randomUUID();

export default function App() {
  const [songs, setSongs] = useState<Song[]>([]);
  const [player, setPlayer] = useState<PlayerSnapshot>({
    currentSongId: null, isPlaying: false, currentTime: 0, duration: 0,
    volume: 0.8, repeatMode: "off", playlistIds: []
  });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const currentSong = songs.find((song) => song.id === player.currentSongId) ?? null;

  const refreshLibrary = useCallback(async () => {
    const library = await musicDb.getAll();
    library.sort((a, b) => a.createdAt - b.createdAt);
    setSongs(library);
    await sendPlayerCommand({ type: "SET_PLAYLIST", songIds: library.map((song) => song.id) });
  }, []);

  useEffect(() => {
    refreshLibrary().catch(() => setNotice("Could not load your music library."));
    sendPlayerCommand({ type: "GET_STATE" }).then((response) => {
      if (response.state) setPlayer(response.state);
    });
    const listener = (message: any) => {
      if (message?.type === "PLAYER_STATE_CHANGED" && message.state) setPlayer(message.state as PlayerSnapshot);
    };
    chrome.runtime.onMessage.addListener(listener);
    return () => chrome.runtime.onMessage.removeListener(listener);
  }, [refreshLibrary]);

  useEffect(() => {
    chrome.storage.local.set({
      minituneRepeat: player.repeatMode,
      minituneVolume: player.volume,
      minitunePlaylist: songs.map((song) => song.id)
    });
  }, [player.repeatMode, player.volume, songs]);

  const command = useCallback(async (type: "PLAY" | "PAUSE" | "TOGGLE" | "NEXT" | "PREVIOUS", songId?: string) => {
    const response = await sendPlayerCommand({ type, ...(songId ? { songId } : {}) } as any);
    if (!response.ok && response.error) setNotice(response.error);
    if (response.state) setPlayer(response.state);
  }, []);

  const importFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    setBusy(true);
    setNotice("");
    try {
      const accepted = Array.from(fileList).filter((file) =>
        file.type.startsWith("audio/") || ACCEPTED.has(file.type) || /\.(mp3|wav|ogg|flac|m4a|aac|webm)$/i.test(file.name)
      );
      if (!accepted.length) throw new Error("No supported audio files found. Try MP3, WAV, OGG, FLAC or M4A.");
      for (const file of accepted) {
        const baseName = file.name.replace(/\.[^.]+$/, "");
        const song: Song = {
          id: makeId(),
          title: baseName,
          artist: "Local file",
          filename: file.name,
          mimeType: file.type || "audio/mpeg",
          duration: 0,
          size: file.size,
          blob: file,
          createdAt: Date.now()
        };
        await musicDb.put(song);
      }
      await refreshLibrary();
      setNotice(`${accepted.length} ${accepted.length === 1 ? "song" : "songs"} added to your library.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Import failed.");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const removeSong = async (song: Song) => {
    await musicDb.delete(song.id);
    await sendPlayerCommand({ type: "REMOVE_SONG", songId: song.id });
    await refreshLibrary();
  };

  const setRepeat = async () => {
    const modes: RepeatMode[] = ["off", "all", "one"];
    const next = modes[(modes.indexOf(player.repeatMode) + 1) % modes.length];
    const response = await sendPlayerCommand({ type: "SET_REPEAT", mode: next });
    if (response.state) setPlayer(response.state);
  };

  const seek = async (value: number) => {
    await sendPlayerCommand({ type: "SEEK", time: value });
  };
  const setVolume = async (value: number) => {
    const response = await sendPlayerCommand({ type: "SET_VOLUME", volume: value });
    if (response.state) setPlayer(response.state);
  };

  const progress = player.duration > 0 ? Math.min(100, (player.currentTime / player.duration) * 100) : 0;
  const totalSize = useMemo(() => songs.reduce((sum, song) => sum + song.size, 0), [songs]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><AudioLines size={19} /></div>
          <div><strong>minitune</strong><span>YOUR LOCAL MUSIC PLAYER</span></div>
        </div>
        <button className="icon-button subtle" title="Add music" onClick={() => fileInput.current?.click()}><Plus size={19} /></button>
        <input ref={fileInput} type="file" accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac" multiple hidden onChange={(event) => importFiles(event.target.files)} />
      </header>

      <section className="now-playing">
        <div className="section-kicker"><span className="live-dot" /> NOW PLAYING</div>
        <div className="track-feature">
          <div className={`cover-art ${player.isPlaying ? "is-playing" : ""}`}>
            <div className="cover-orbit orbit-one" /><div className="cover-orbit orbit-two" />
            <Disc3 size={55} strokeWidth={1.1} />
            <span className="cover-center" />
          </div>
          <div className="track-copy">
            <h1>{currentSong?.title ?? "Nothing playing"}</h1>
            <p>{currentSong?.artist ?? "Add music to get started"}</p>
            <span className="source-label">{currentSong ? "LOCAL LIBRARY" : "READY WHEN YOU ARE"}</span>
          </div>
        </div>

        <div className="timeline">
          <input aria-label="Playback position" type="range" min="0" max={Math.max(player.duration, 1)} step="0.1" value={Math.min(player.currentTime, player.duration || 0)} style={{ "--progress": `${progress}%` } as React.CSSProperties} onChange={(e) => seek(Number(e.target.value))} />
          <div className="time-labels"><span>{formatTime(player.currentTime)}</span><span>{formatTime(player.duration)}</span></div>
        </div>

        <div className="controls">
          <button className={`icon-button repeat-button ${player.repeatMode !== "off" ? "active" : ""}`} title={`Repeat: ${player.repeatMode}`} onClick={setRepeat}>
            <Repeat size={17} />{player.repeatMode === "one" && <small>1</small>}
          </button>
          <div className="transport-controls">
            <button className="icon-button transport" title="Previous" onClick={() => command("PREVIOUS")} disabled={!songs.length}><SkipBack size={22} fill="currentColor" /></button>
            <button className="play-button" title={player.isPlaying ? "Pause" : "Play"} onClick={() => command("TOGGLE")} disabled={!songs.length}>
              {player.isPlaying ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
            </button>
            <button className="icon-button transport" title="Next" onClick={() => command("NEXT")} disabled={!songs.length}><SkipForward size={22} fill="currentColor" /></button>
          </div>
          <div className="volume-control">
            <button className="icon-button tiny" title="Mute / unmute" onClick={() => setVolume(player.volume > 0 ? 0 : 0.8)}>{player.volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}</button>
            <input aria-label="Volume" type="range" min="0" max="1" step="0.01" value={player.volume} onChange={(e) => setVolume(Number(e.target.value))} />
          </div>
        </div>
      </section>

      <section className="library-section">
        <div className="library-heading">
          <div><div className="section-kicker">YOUR COLLECTION</div><h2>Library <span>{songs.length}</span></h2></div>
          <button className="add-button" onClick={() => fileInput.current?.click()}><Plus size={15} /> Add music</button>
        </div>

        {songs.length === 0 ? (
          <button className="empty-state" onClick={() => fileInput.current?.click()}>
            <div className="empty-icon"><ListMusic size={24} /></div>
            <strong>{busy ? "Adding music..." : "Your library is empty"}</strong>
            <span>Choose audio files from your computer</span>
            <em><Plus size={14} /> Browse files</em>
          </button>
        ) : (
          <div className="song-list">
            {songs.map((song, index) => {
              const active = song.id === player.currentSongId;
              return (
                <div className={`song-row ${active ? "selected" : ""}`} key={song.id}>
                  <button className="song-main" onClick={() => command("PLAY", song.id)}>
                    <div className="song-index">{active && player.isPlaying ? <AudioLines size={16} /> : String(index + 1).padStart(2, "0")}</div>
                    <div className="song-details"><strong>{song.title}</strong><span>{song.filename} · {formatSize(song.size)}</span></div>
                  </button>
                  {active && <span className="playing-label">PLAYING</span>}
                  <button className="remove-button" title={`Remove ${song.title}`} onClick={() => removeSong(song)}><Trash2 size={15} /></button>
                </div>
              );
            })}
          </div>
        )}
        <div className="library-footer"><span>{songs.length} TRACKS</span><span>{formatSize(totalSize)} STORED LOCALLY</span></div>
      </section>

      {notice && <div className="notice" role="status"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button></div>}
      <footer><Music2 size={13} /> MUSIC THAT STAYS WITH YOU</footer>
    </main>
  );
}