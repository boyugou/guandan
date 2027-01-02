// What the app does for a room on the local network (apple/App/Lan.swift), without an app: for working on the game and
// for tests. It serves the web app, guests connect at /ws, and the page that deals at /host.
//
//   npm run relay [port] [-- --web <dir>]     then open the address with ?host on this computer, and the links elsewhere
//
// With `npm run dev`, let Vite pass /ws on to it, and inject hostScript(port) into the page that deals.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { isIPv4 } from 'node:net';
import { networkInterfaces } from 'node:os';
import { dirname, extname, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.txt': 'text/plain; charset=utf-8',
};
const MOST = 12, LONGEST = 2 ** 16, BEAT = 5000, BUSY = 300;

const near = (ip) => /^(10|127|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))\./.test(ip);
/** The addresses that Tailscale gives out, 100.64.0.0/10. Mobile networks use them as well. */
const tail = (ip) => /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip);
/** A name in the public DNS could belong to a strange page that leads it here. */
const known = (host) => {
  const name = /^([a-z0-9.-]+)(:\d{1,5})?$/.exec(host ?? '')?.[1];
  return !!name && (isIPv4(name) ? near(name) || tail(name) : name.endsWith('.local') || !name.includes('.'));
};
const addresses = (port) =>
  Object.entries(networkInterfaces())
    .filter(([name]) => /^(en|eth|wl|bridge|utun|tailscale)/.test(name))
    .flatMap(([name, all]) => {
      const tunnel = /^(utun|tailscale)/.test(name);
      return all.filter((a) => a.family === 'IPv4' && (tunnel ? tail : near)(a.address) && !/^(127|169)\./.test(a.address)).map((a) => [name === 'en0' ? 0 : tunnel ? 3 : name.startsWith('bridge') ? 2 : 1, a.address]);
    })
    .sort(([a], [b]) => a - b)
    .map(([, address]) => `http://${address}:${port}/`);

/** @param {{ port?: number, root?: string, links?: string[] }} [o] Port 0 takes any that is free. `links`: for tests, instead of the addresses of this machine. */
export async function start({ port = 8899, root = join(dirname(fileURLToPath(import.meta.url)), '../dist'), links: fixed } = {}) {
  const found = () => fixed ?? addresses(server.address().port);
  let host = null, open = false, count = 0, links = [];
  const guests = new Map();
  const tell = (what) => host?.readyState === 1 && host.send(JSON.stringify(what));

  const server = createServer((q, a) => {
    const end = (status, head = {}, body = '') => a.writeHead(status, { 'Content-Length': Buffer.byteLength(body), ...head }).end(q.method === 'HEAD' ? undefined : body);
    if (q.method !== 'GET' && q.method !== 'HEAD') return end(405, { Allow: 'GET, HEAD' });
    let path, query;
    try {
      [path, query] = [decodeURIComponent(q.url.split('?')[0]), q.url.split('?')[1]];
    } catch {
      return end(400);
    }
    if (path === '/ws' || path === '/host') return end(426, { Upgrade: 'websocket' });
    const file = join(root, path === '/' ? 'index.html' : path);
    if (path.includes('\0') || !existsSync(file) || !realpathSync(file).startsWith(realpathSync(root) + sep) || !statSync(file).isFile()) return end(404);
    let body = readFileSync(file);
    const about = statSync(file), tag = `"${about.mtimeMs.toString(36)}-${about.size}"`;
    const head = { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tag, 'X-Content-Type-Options': 'nosniff' };
    if (query === 'host' && path === '/' && local(q)) {
      body = body.toString().replace(/<head>|^/, (tag) => `${tag}<script>${hostScript(server.address().port)}</script>`);
      return end(200, { ...head, ETag: '"host"', 'Cache-Control': 'no-store' }, body);
    }
    if (q.headers['if-none-match']?.includes(tag)) return end(304, { ETag: tag });
    end(200, head, body);
  });
  const ip = (q) => q.socket.remoteAddress?.replace('::ffff:', '') ?? '';
  const local = (q) => ip(q).startsWith('127.') || ip(q) === '::1';

  const sockets = new WebSocketServer({ noServer: true, maxPayload: LONGEST, perMessageDeflate: false });
  const desk = new WebSocketServer({ noServer: true, maxPayload: 2 ** 26 });
  server.on('upgrade', (q, socket, rest) => {
    socket.on('error', () => {});
    const no = (status) => socket.end(`HTTP/1.1 ${status} No\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    const path = q.url.split('?')[0], origin = q.headers.origin?.toLowerCase(), at = q.headers.host?.toLowerCase();
    if (path === '/host') {
      if (!local(q) || (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) return no(403);
      return desk.handleUpgrade(q, socket, rest, lead);
    }
    if (path !== '/ws') return no(404);
    if (!near(ip(q)) && !local(q) && !(tail(ip(q)) && tail(q.socket.localAddress?.replace('::ffff:', '') ?? ''))) return no(403);
    if (!known(at) || (origin && origin !== `http://${at}`)) return no(403);
    if (!open || guests.size >= MOST) return no(503);
    sockets.handleUpgrade(q, socket, rest, enter);
  });

  /** The page that deals. A newer one takes the place of the one before. */
  function lead(line) {
    shut();
    host?.close();
    host = line;
    line.on('error', () => {});
    line.on('close', () => {
      if (host !== line) return;
      shut();
      host = null;
    });
    line.on('message', (data) => {
      const say = JSON.parse(data);
      if (host !== line) return;
      if (say.do === 'open') {
        open = true;
        links = found();
        tell({ at: 'open', links });
      } else if (say.do === 'close') shut();
      else if (say.do === 'send') guests.get(say.guest)?.send(say.text);
      else if (say.do === 'drop') {
        const guest = guests.get(say.guest);
        left(say.guest);
        guest?.close(1000);
      }
    });
  }
  function shut() {
    open = false;
    const all = [...guests.values()];
    guests.clear();
    for (const guest of all) guest.close(1001);
  }

  function enter(line) {
    const guest = ++count;
    guests.set(guest, line);
    Object.assign(line, { heard: Date.now(), frames: 0 });
    tell({ at: 'guest', guest, event: 'open' });
    const busy = () => {
      line.heard = Date.now();
      if (++line.frames > BUSY) line.close(1008);
    };
    line.on('ping', busy);
    line.on('pong', busy);
    line.on('message', (data, binary) => {
      busy();
      if (binary) line.close(1003);
      else if (guests.has(guest) && line.readyState === 1) tell({ at: 'guest', guest, event: 'text', text: data.toString() });
    });
    line.on('error', () => {});
    line.on('close', () => left(guest));
  }
  function left(guest) {
    if (guests.delete(guest)) tell({ at: 'guest', guest, event: 'gone' });
  }

  const clock = setInterval(() => {
    for (const line of guests.values()) {
      line.frames = 0;
      if (Date.now() - line.heard > 14_500) line.terminate();
      else if (line.readyState === 1) line.ping();
    }
    const now = open ? found() : links;
    if (now.join() !== links.join()) tell({ at: 'links', links: (links = now) });
  }, BEAT);
  clock.unref();

  await new Promise((done, failed) => server.once('error', failed).listen(port, done));
  const close = () => {
    clearInterval(clock);
    for (const line of [...sockets.clients, ...desk.clients]) line.terminate();
    server.closeAllConnections();
    return new Promise((done) => server.close(() => done()));
  };
  return { port: server.address().port, links: found(), close };
}

/** For a page before it loads, in Playwright with addInitScript: gives it the `guandanLan` that the app would give it. */
export const hostScript = (port) => `(${page})(${Number(port)})`;

function page(port) {
  let line, answer;
  const here = new Set();
  const say = (what) => line?.readyState === 1 && line.send(JSON.stringify(what));
  const connect = () =>
    new Promise((done, failed) => {
      if (line?.readyState === 1) return done();
      const mine = (line = new WebSocket(`ws://127.0.0.1:${port}/host`));
      mine.onopen = () => done();
      mine.onerror = () => failed(new Error('The room could not be opened.'));
      mine.onmessage = (e) => {
        const { at, links, guest, event, text } = JSON.parse(e.data);
        if (at === 'open') answer?.({ links });
        else if (at === 'links') lan.onlinks?.(links);
        else {
          here[event === 'gone' ? 'delete' : 'add'](guest);
          lan.onguest(guest, event, text);
        }
      };
      mine.onclose = () => {
        for (const guest of here) lan.onguest(guest, 'gone');
        here.clear();
      };
    });
  const lan = (window.guandanLan = {
    async open() {
      await connect();
      return new Promise((done) => {
        answer = done;
        say({ do: 'open' });
      });
    },
    close() {
      here.clear();
      say({ do: 'close' });
    },
    send: (guest, text) => void say({ do: 'send', guest, text }),
    drop: (guest) => void say({ do: 'drop', guest }),
    onguest() {},
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const at = process.argv.indexOf('--web');
  const { port, links } = await start({ port: Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 8899), ...(at > 0 ? { root: process.argv[at + 1] } : {}) });
  console.log(`To deal:   http://localhost:${port}/?host\nFor guests: ${links.join('  ') || 'no network'}`);
}
