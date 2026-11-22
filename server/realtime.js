// Minimal realtime for entity subscriptions (entities.X.subscribe in the app).
//
// Speaks just enough Socket.IO v5 / Engine.IO v4 over a raw WebSocket (no
// dependencies) for @base44/sdk's RoomsSocket client:
//   path /ws-user-apps/socket.io/?EIO=4&transport=websocket&token=...
//   client -> server: 40 (connect), 42["join",room], 42["leave",room], 3 (pong)
//   server -> client: 0{open}, 40{sid}, 2 (ping), 42["update_model",{room,data}]
// Rooms are `entities:<appId>:<Entity>`; every store write is broadcast to its
// room as { type: create|update|delete, data, id, timestamp }.
//
// Not implemented: polling transport, binary frames, fragmented frames, agent
// conversation rooms. Tokens are checked; an invalid token is refused.

import crypto from 'node:crypto';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const PATH = '/ws-user-apps/socket.io/';
const PING_INTERVAL = 25000;

function encodeFrame(text, opcode = 0x1) {
  const payload = Buffer.from(text);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

// Parse as many complete (masked, unfragmented) client frames as `buf` holds.
function decodeFrames(buf) {
  const frames = [];
  let offset = 0;
  while (buf.length - offset >= 2) {
    const b0 = buf[offset];
    const b1 = buf[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let pos = offset + 2;
    if (len === 126) { if (buf.length < pos + 2) break; len = buf.readUInt16BE(pos); pos += 2; }
    else if (len === 127) { if (buf.length < pos + 8) break; len = Number(buf.readBigUInt64BE(pos)); pos += 8; }
    const maskLen = masked ? 4 : 0;
    if (buf.length < pos + maskLen + len) break;
    const mask = masked ? buf.subarray(pos, pos + 4) : null;
    pos += maskLen;
    const data = Buffer.from(buf.subarray(pos, pos + len));
    if (mask) for (let i = 0; i < data.length; i += 1) data[i] ^= mask[i % 4];
    frames.push({ opcode, data });
    offset = pos + len;
  }
  return { frames, rest: buf.subarray(offset) };
}

/**
 * @param {import('node:http').Server} server
 * @param {{ verifyToken: (token: string) => boolean, log?: Function }} o
 */
export function attachRealtime(server, { verifyToken, log = () => {} }) {
  const clients = new Set();

  server.on('upgrade', (req, socket) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname !== PATH || url.searchParams.get('transport') !== 'websocket' || !req.headers['sec-websocket-key']) {
      socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    const token = url.searchParams.get('token');
    if (token && !verifyToken(token)) {
      socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return;
    }
    const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + WS_GUID).digest('base64');
    socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'));

    const client = { socket, rooms: new Set(), sid: crypto.randomBytes(10).toString('base64url') };
    clients.add(client);
    const send = (text) => { if (!socket.destroyed) socket.write(encodeFrame(text)); };
    send(`0${JSON.stringify({ sid: client.sid, upgrades: [], pingInterval: PING_INTERVAL, pingTimeout: 20000, maxPayload: 1000000 })}`);
    const ping = setInterval(() => send('2'), PING_INTERVAL);
    client.send = send;

    let pending = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      const { frames, rest } = decodeFrames(Buffer.concat([pending, chunk]));
      pending = rest;
      for (const { opcode, data } of frames) {
        if (opcode === 0x8) { socket.end(encodeFrame('', 0x8)); return; }
        if (opcode === 0x9) { socket.write(encodeFrame(data.toString(), 0xa)); continue; }
        if (opcode !== 0x1) continue;
        const text = data.toString('utf8');
        if (text === '40' || text.startsWith('40{')) send(`40${JSON.stringify({ sid: crypto.randomBytes(10).toString('base64url') })}`);
        else if (text.startsWith('42')) {
          try {
            const [event, room] = JSON.parse(text.slice(2));
            if (event === 'join' && typeof room === 'string') client.rooms.add(room);
            if (event === 'leave') client.rooms.delete(room);
          } catch { /* ignore malformed */ }
        } else if (text === '41') { socket.end(encodeFrame('', 0x8)); }
        // '3' (pong) needs no answer
      }
    });
    const cleanup = () => { clearInterval(ping); clients.delete(client); };
    socket.on('close', cleanup);
    socket.on('error', (err) => { log(`[realtime] socket error: ${err.message}`); cleanup(); });
  });

  return {
    broadcast(room, message) {
      const packet = `42${JSON.stringify(['update_model', { room, data: JSON.stringify(message) }])}`;
      for (const c of clients) if (c.rooms.has(room)) c.send(packet);
    },
    get size() { return clients.size; },
    close() {
      for (const c of clients) { try { c.socket.end(encodeFrame('', 0x8)); } catch { /* already gone */ } }
      clients.clear();
    },
  };
}

/**
 * Wrap a store so every write is reported to `onChange(entity, type, record)`.
 * Reads pass straight through.
 */
export function notifyingStore(store, onChange) {
  const safe = (...args) => { try { onChange(...args); } catch { /* never break a write */ } };
  return new Proxy(store, {
    get(target, prop) {
      const v = target[prop];
      if (prop === 'insert') return async (entity, record) => { const r = await v.call(target, entity, record); safe(entity, 'create', r); return r; };
      if (prop === 'patch' || prop === 'replace') {
        return async (entity, id, changes) => { const r = await v.call(target, entity, id, changes); if (r) safe(entity, 'update', r); return r; };
      }
      if (prop === 'remove') return async (entity, id) => { const ok = await v.call(target, entity, id); if (ok) safe(entity, 'delete', { id: String(id) }); return ok; };
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}
