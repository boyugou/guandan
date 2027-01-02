// No application logs or database for game traffic. The upgrade URL is always one of two fixed paths.
// Use a socket attachment for routing and the encrypted disconnect notice, never a storage write.
import { DurableObject } from 'cloudflare:workers';
import { connection, disconnect, listens, receive, ticket } from './wire.ts';

const denied = (status) => new Response(null, { status, headers: { 'Cache-Control': 'no-store' } });
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.search || !/^\/room\/[01]$/.test(url.pathname)) return denied(404);
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return denied(426);
    const protocol = request.headers.get('Sec-WebSocket-Protocol');
    const room = ticket(protocol);
    if (!room) return denied(400);
    const peer = request.headers.get('CF-Connecting-IP');
    if (peer && !(await env.CONNECTIONS.limit({ key: peer })).success) return denied(429);
    const id = env.ROOMS.idFromName(url.pathname + '/' + room);
    // Forward only the opaque room tag and the upgrade. No cookies, IP, user agent or referring page.
    return env.ROOMS.get(id).fetch('https://room.internal/', {
      headers: { Upgrade: 'websocket', 'Sec-WebSocket-Protocol': protocol },
    });
  },
};

export class Room extends DurableObject {
  fetch(request) {
    if (this.ctx.getWebSockets().length >= 24) return denied(503);
    const protocol = request.headers.get('Sec-WebSocket-Protocol');
    const room = ticket(protocol);
    if (!room) return denied(400);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(connection(room));
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': protocol } });
  }

  forward(tag, data) {
    for (const peer of this.ctx.getWebSockets()) {
      if (peer.readyState !== WebSocket.OPEN || !listens(peer.deserializeAttachment(), tag)) continue;
      try { peer.send(data); } catch { /* The receiver has left. */ }
    }
  }
  webSocketMessage(ws, message) {
    const state = ws.deserializeAttachment();
    try {
      receive(state, message, Date.now(), (out) => ws.send(out), (tag, out) => this.forward(tag, out));
      ws.serializeAttachment(state);
      if (!state.will) ws.close(1000);
    } catch {
      ws.close(1008);
    }
  }
  webSocketClose(ws) {
    const state = ws.deserializeAttachment();
    disconnect(state, (tag, data) => this.forward(tag, data));
    ws.serializeAttachment(state);
    if (ws.readyState === WebSocket.CLOSING) ws.close(1000);
  }
  webSocketError(ws) {
    this.webSocketClose(ws);
  }
}
