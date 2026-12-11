import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

function runSource(path, globals) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  runInNewContext(javascript, { ...globals, exports: {}, Error });
}

function setupWorker(getSettings) {
  let listener;
  const chrome = {
    runtime: {
      onInstalled: { addListener() {} },
      onStartup: { addListener() {} },
      onMessage: { addListener(callback) { listener = callback; } }
    },
    storage: { local: { get: getSettings } }
  };
  runSource("../src/background/service-worker.ts", { chrome });
  return () => new Promise((resolve) => {
    assert.equal(listener({ target: "background", type: "GET_PLAYER_SETTINGS" }, {}, resolve), true);
  });
}

function setupPlayer(sendMessage, console) {
  let listener;
  const chrome = {
    runtime: {
      sendMessage,
      onMessage: { addListener(callback) { listener = callback; } }
    }
  };
  class Audio {
    paused = true;
    currentTime = 0;
    duration = 0;
    addEventListener() {}
  }
  runSource("../src/offscreen/audio-engine.ts", {
    chrome, console, Audio, require: () => ({ musicDb: {} })
  });
  return () => new Promise((resolve) => {
    assert.equal(listener({ target: "offscreen", type: "GET_STATE" }, {}, resolve), true);
  });
}

test("the worker provides saved settings and the player waits for them", async () => {
  let finishLoading;
  let requestedKeys;
  const requestSettings = setupWorker((keys) => {
    requestedKeys = Array.from(keys);
    return new Promise((resolve) => { finishLoading = resolve; });
  });
  const sendMessage = (message) => message.type === "GET_PLAYER_SETTINGS"
    ? requestSettings()
    : Promise.resolve();
  const getState = setupPlayer(sendMessage, console);
  let responded = false;
  const statePromise = getState().then((response) => {
    responded = true;
    return response;
  });
  await Promise.resolve();
  assert.equal(responded, false);
  assert.deepEqual(requestedKeys, ["minitunePlaylist", "minituneRepeat", "minituneVolume"]);
  finishLoading({ minitunePlaylist: ["song-1"], minituneRepeat: "one", minituneVolume: 0.3 });
  const response = await statePromise;
  assert.equal(response.ok, true);
  assert.equal(response.state.playlistIds[0], "song-1");
  assert.equal(response.state.repeatMode, "one");
  assert.equal(response.state.volume, 0.3);
});

test("storage errors are logged and returned to player commands", async () => {
  const requestSettings = setupWorker(() => Promise.reject(new Error("Storage unavailable")));
  const errors = [];
  const getState = setupPlayer(() => requestSettings(), {
    error: (...args) => errors.push(args)
  });
  const response = await getState();
  assert.equal(response.ok, false);
  assert.equal(response.error, "Storage unavailable");
  assert.equal(errors.length, 1);
});
