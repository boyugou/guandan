// What a page makes and does not show by itself, for tests that play for a long time: to be run in the page before anything
// else. `window.made` then tells what is still alive; things are held weakly, so that counting them keeps none.
export const count = () => {
  if (window.made) return;
  const made = (window.made = { nodes: [], buffers: [], memories: [], calls: [], channels: [], sounds: [], contexts: [], listeners: new Map(), beats: new Set(), timers: new Set(), sent: { direct: 0, relay: 0 }, bombs: 0, unpacked: 0 });
  const watch = (name, list) => {
    const Own = window[name];
    if (Own) window[name] = new Proxy(Own, { construct: (T, a, N) => { const o = Reflect.construct(T, a, N); list.push(new WeakRef(o)); return o; } });
  };
  for (const n of ['GainNode', 'StereoPannerNode', 'AudioBufferSourceNode', 'OscillatorNode', 'BiquadFilterNode', 'ConvolverNode', 'DynamicsCompressorNode', 'WaveShaperNode', 'ConstantSourceNode', 'AnalyserNode', 'MediaStreamAudioSourceNode']) watch(n, made.nodes);
  watch('AudioBuffer', made.buffers);
  watch('Audio', made.sounds);
  watch('AudioContext', made.contexts);
  if (window.OfflineAudioContext) {
    const P = OfflineAudioContext.prototype;
    for (const [n, k] of [['decodeAudioData', 'unpacked'], ['startRendering', '']]) {
      const own = P[n];
      P[n] = async function (...a) { const b = await own.apply(this, a); made.buffers.push(new WeakRef(b)); if (k) made[k]++; return b; };
    }
  }
  // broker.mjs keeps every connection in a list; here that would be the leak that is looked for
  Object.defineProperty(window, 'calls', { configurable: true, get: () => ({ push: (c) => made.calls.push(new WeakRef(c)), some: (f) => made.calls.some((x) => x.deref() && f(x.deref())), forEach: (f) => made.calls.forEach((x) => x.deref() && f(x.deref())) }), set() {} });
  if (window.RTCPeerConnection) {
    const P = RTCPeerConnection.prototype;
    const channel = P.createDataChannel;
    P.createDataChannel = function (...a) { const c = channel.apply(this, a); made.channels.push(new WeakRef(c)); return c; };
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (x) { made.sent.direct += x.byteLength ?? x.length; return send.call(this, x); };
  }
  const say = WebSocket.prototype.send;
  WebSocket.prototype.send = function (x) { made.sent.relay += x.byteLength ?? x.length; return say.call(this, x); };
  const start = WebAssembly.instantiate;
  WebAssembly.instantiate = async (...a) => { const r = await start.apply(WebAssembly, a); const m = (r.instance ?? r).exports.memory; if (m) made.memories.push(m); return r; };
  // those on what never goes: on an element they go with it
  const lasting = (t) => t === window || t === document || t === window.visualViewport || t === navigator.serviceWorker || t === navigator.mediaDevices || t === navigator.connection;
  const { addEventListener: add, removeEventListener: remove } = EventTarget.prototype;
  const ids = new WeakMap();
  let id = 0;
  const key = (t, type, f, o) => `${t === window ? 'window' : t === document ? 'document' : 'other'} ${type} ${ids.get(f) ?? (ids.set(f, ++id), id)} ${!!(typeof o === 'object' ? o?.capture : o)}`;
  EventTarget.prototype.addEventListener = function (type, f, o) {
    const t = this ?? window;
    if (f && lasting(t) && !o?.signal?.aborted) {
      const k = key(t, type, f, o);
      made.listeners.set(k, type);
      if (o?.signal) add.call(o.signal, 'abort', () => made.listeners.delete(k), { once: true });
      if (o?.once) add.call(t, type, () => made.listeners.delete(k), { once: true, capture: !!o.capture });
    }
    return add.call(t, type, f, o);
  };
  EventTarget.prototype.removeEventListener = function (type, f, o) {
    const t = this ?? window;
    if (f && lasting(t)) made.listeners.delete(key(t, type, f, o));
    return remove.call(t, type, f, o);
  };
  const [set, clear, later, never] = [window.setInterval, window.clearInterval, window.setTimeout, window.clearTimeout];
  window.setInterval = (...a) => { const i = set(...a); made.beats.add(i); return i; };
  window.clearInterval = (i) => { made.beats.delete(i); clear(i); };
  window.setTimeout = (f, ms, ...a) => { const i = later(() => { made.timers.delete(i); return typeof f === 'function' ? f(...a) : undefined; }, ms); made.timers.add(i); return i; };
  window.clearTimeout = (i) => { made.timers.delete(i); never(i); };
  new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => n.nodeType === 1 && /\b(climax|smash)\b/.test(n.className) && made.bombs++))).observe(document, { childList: true, subtree: true });
};

/** In the page: what there is now. Ask for a collection of garbage first. */
export const census = async () => {
  const { made } = window;
  const s = document.querySelector('canvas.world')?.stage;
  const alive = (list) => { const left = list.filter((x) => x.deref()); list.splice(0, list.length, ...left); return left.map((x) => x.deref()).filter(Boolean); };
  const [calls, channels] = [alive(made.calls), alive(made.channels)];
  let attached = 1;
  for (const w = document.createTreeWalker(document); w.nextNode(); ) attached++;
  const voice = { bytes: 0 };
  for (const c of calls) if (c.connectionState === 'connected') for (const v of (await c.getStats()).values()) if (v.type === 'outbound-rtp') voice.bytes += v.bytesSent ?? 0;
  const gaps = [];
  let last = 0;
  for (let i = 0; i < 90; i++) await new Promise((ok) => requestAnimationFrame((t) => (last && gaps.push(t - last), (last = t), ok())));
  return {
    attached, lasting: made.listeners.size, kinds: [...made.listeners.values()].sort().join(' '), beats: made.beats.size, timers: made.timers.size,
    calls: calls.length, open: calls.filter((c) => c.connectionState !== 'closed').length, channels: channels.length, channelsOpen: channels.filter((c) => c.readyState === 'open').length,
    sounds: alive(made.sounds).length, contexts: alive(made.contexts).filter((c) => c.state !== 'closed').length, nodes: alive(made.nodes).length,
    pcm: alive(made.buffers).reduce((n, b) => n + b.length * b.numberOfChannels * 4, 0) / 1e6, unpacked: made.unpacked,
    engine: made.memories.reduce((n, x) => n + x.buffer.byteLength, 0) / 1e6,
    geometries: s?.renderer.info.memory.geometries, textures: s?.renderer.info.memory.textures, programs: s?.renderer.info.programs.length,
    match: (localStorage['guandan.table'] ?? '').length, seats: (localStorage['guandan.seats'] ?? '').length, direct: made.sent.direct, relay: made.sent.relay, voice: voice.bytes, bombs: made.bombs,
    gap: gaps.sort((a, b) => a - b)[gaps.length >> 1], slowest: gaps.at(-5),
  };
};
