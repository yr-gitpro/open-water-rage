/**
 * Serverless Zero-Lag WebRTC P2P Multiplayer Engine for Open Water (RAGE Edition)
 *
 * Architecture:
 * - Lazy-loaded signaling via PeerJS (`import('peerjs')` runs ONLY when multiplayer opens;
 *   zero bytes, zero connections, and zero CPU cost in single-player mode).
 * - Full P2P mesh (up to 4 players: Host + 3 guests) directly over WebRTC DataChannels.
 * - Dual-channel transport per peer on ONE shared RTCPeerConnection:
 *   1) Reliable JSON control channel (`ow-ctrl`) for low-frequency events (hello, peer list,
 *      world weather/time sync, race start countdown, ping/pong RTT probes).
 *   2) Negotiated unreliable unordered UDP-like binary channel (`ow-fast`, id: 42,
 *      `ordered: false, maxRetransmits: 0`) carrying compact 60-byte ArrayBuffer snapshots at 20 Hz.
 *      Zero TCP head-of-line blocking, zero retransmit stalls, zero JSON GC overhead.
 * - Adaptive jitter-buffer snapshot interpolation + bounded dead-reckoning (<= 0.18 s) with
 *   pre-allocated 8-slot ring buffers per peer (zero per-frame heap allocations).
 */

const ROOM_PREFIX = 'ow-rage-v2-';
const FAST_DC_ID = 42;
const PACKET_BYTES = 60;
const PKT_STATE = 1;
const SEND_INTERVAL = 1 / 20; // 20 Hz = 1.2 kB/s per peer
const PING_INTERVAL = 2.5;
const MAX_PEERS = 3; // + local player = 4 players total
const SNAP_CAP = 8;
const MAX_EXTRAP = 0.18;
const TELEPORT_SNAP = 30;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export const PEER_COLORS = ['#ff4d1c', '#f0a800', '#1aa3a3', '#8b5cf6'];

export const FLAG_ON_FOOT = 1;
export const FLAG_BIKE = 2;
export const FLAG_SPRINT = 4;
export const FLAG_SWIM = 8;
export const FLAG_AIR = 16;
export const FLAG_RACE_DONE = 32;
export const FLAG_IN_WATER = 64;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export function makeRoomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
  return s;
}

function makeSnap() {
  return {
    t: 0, rxAt: 0, flags: 0, gate: 0, colorIdx: 1,
    bx: 0, bz: 0, bh: 0, bvx: 0, bvz: 0, bAlt: 0, bp: 0,
    px: 0, py: 0, pz: 0, pyaw: 0, pspd: 0, raceFinish: 0,
  };
}

function makePeerEntry(id) {
  return {
    id,
    name: 'Sailor',
    colorIdx: 1,
    isHost: false,
    conn: null,
    fastDC: null,
    rtt: 0,
    hasData: false,
    // Pre-allocated snapshot ring buffer (zero GC per packet/frame)
    snaps: Array.from({ length: SNAP_CAP }, makeSnap),
    head: 0,
    count: 0,
    clockOffset: 0,
    hasClock: false,
    lastRxAt: 0,
    lastSeen: performance.now() * 0.001,
    lastDelta: 0,
    jitter: 0.015,
    // Pre-allocated interpolated output struct reused every frame
    out: makeSnap(),
    validOut: false,
  };
}

export function createMultiplayerManager({
  onStatus,
  onPeersChanged,
  onWorldSync,
  onRaceStart,
  onPeerRemove,
  onHostLeft,
  onBump,
}) {
  let PeerCtor = null;
  let peer = null;
  let isHost = false;
  let code = '';
  let myId = '';
  let myName = 'Captain';
  let myColorIdx = 0;
  let sendAcc = 0;
  let pingTimer = null;
  let connecting = false;
  let active = false;
  let lastWorld = null;
  let unloadBound = false;

  // Map<peerId, PeerEntry>
  const peers = new Map();
  // Pre-allocated binary TX buffer (reused every 50 ms — zero allocations)
  const txBuf = new ArrayBuffer(PACKET_BYTES);
  const txView = new DataView(txBuf);
  const usedColors = new Set([0]);

  const status = (msg) => { if (onStatus) onStatus(msg); };
  const notifyPeers = () => { if (onPeersChanged) onPeersChanged(getSummary()); };

  function allocColor() {
    for (let i = 1; i <= MAX_PEERS; i++) {
      if (!usedColors.has(i)) { usedColors.add(i); return i; }
    }
    return 1 + (peers.size % 3);
  }

  function getSummary() {
    const list = [{ id: myId || 'me', name: myName, colorIdx: myColorIdx, isHost, rtt: 0, self: true }];
    for (const p of peers.values()) {
      list.push({
        id: p.id, name: p.name, colorIdx: p.colorIdx, isHost: p.isHost, rtt: p.rtt,
        fastOpen: !!(p.fastDC && p.fastDC.readyState === 'open'), self: false,
        gate: p.out.gate, raceFinish: p.out.raceFinish,
      });
    }
    return list;
  }

  function sendCtrl(entry, msg) {
    try {
      if (entry.conn && entry.conn.open) entry.conn.send(msg);
    } catch (_) { /* ignore transient close */ }
  }

  function broadcastCtrl(msg) {
    for (const p of peers.values()) sendCtrl(p, msg);
  }

  function broadcastPeerList() {
    if (!isHost) return;
    const list = [{ id: myId, name: myName, colorIdx: 0, host: true }];
    for (const p of peers.values()) {
      list.push({ id: p.id, name: p.name, colorIdx: p.colorIdx, host: false });
    }
    broadcastCtrl({ type: 'peers', list });
  }

  function decodeFastPacket(entry, buf) {
    if (!(buf instanceof ArrayBuffer) || buf.byteLength < PACKET_BYTES) return;
    const dv = new DataView(buf);
    if (dv.getUint8(0) !== PKT_STATE) return;
    const nowS = performance.now() * 0.001;
    const seqT = dv.getFloat32(4, true);
    if (!Number.isFinite(seqT)) return;

    // Drop stale out-of-order packets older than newest buffered snapshot
    if (entry.count > 0) {
      const latest = entry.snaps[(entry.head + SNAP_CAP - 1) % SNAP_CAP];
      if (seqT <= latest.t && latest.t - seqT < 5.0) return;
    }

    // Track sender-to-receiver clock offset & packet jitter for adaptive smoothing
    const rawOff = nowS - seqT;
    if (!entry.hasClock || Math.abs(rawOff - entry.clockOffset) > 1.2) {
      entry.clockOffset = rawOff;
      entry.hasClock = true;
      entry.jitter = 0.015;
    } else {
      entry.clockOffset += (rawOff - entry.clockOffset) * 0.06;
    }
    if (entry.lastRxAt > 0) {
      const delta = nowS - entry.lastRxAt;
      const err = Math.abs(delta - SEND_INTERVAL);
      entry.jitter += (clamp(err, 0, 0.12) - entry.jitter) * 0.15;
      entry.lastDelta = delta;
    }
    entry.lastRxAt = nowS;
    entry.lastSeen = nowS;

    const slot = entry.snaps[entry.head];
    entry.head = (entry.head + 1) % SNAP_CAP;
    if (entry.count < SNAP_CAP) entry.count++;

    slot.t = seqT;
    slot.rxAt = nowS;
    slot.flags = dv.getUint8(1);
    slot.gate = dv.getUint8(2);
    slot.colorIdx = dv.getUint8(3);
    slot.bx = dv.getFloat32(8, true);
    slot.bz = dv.getFloat32(12, true);
    slot.bh = dv.getFloat32(16, true);
    slot.bvx = dv.getFloat32(20, true);
    slot.bvz = dv.getFloat32(24, true);
    slot.bAlt = dv.getFloat32(28, true);
    slot.bp = dv.getFloat32(32, true);
    slot.px = dv.getFloat32(36, true);
    slot.py = dv.getFloat32(40, true);
    slot.pz = dv.getFloat32(44, true);
    slot.pyaw = dv.getFloat32(48, true);
    slot.pspd = dv.getFloat32(52, true);
    slot.raceFinish = dv.getFloat32(56, true);
    entry.hasData = true;
  }

  function attachFastChannel(entry, conn) {
    if (entry.fastDC) return;
    const pc = conn.peerConnection;
    if (!pc) return;
    try {
      // Negotiated unordered zero-retransmit UDP-like DataChannel: zero head-of-line stalling!
      const dc = pc.createDataChannel('ow-fast', {
        ordered: false,
        maxRetransmits: 0,
        negotiated: true,
        id: FAST_DC_ID,
      });
      dc.binaryType = 'arraybuffer';
      entry.fastDC = dc;
      dc.onopen = () => { notifyPeers(); };
      dc.onmessage = (ev) => { decodeFastPacket(entry, ev.data); };
      dc.onclose = () => { entry.fastDC = null; };
      dc.onerror = (err) => { console.warn('[MP] fastDC error:', err); };
    } catch (err) {
      console.warn('[MP] fastDC attach failed:', err);
      entry.fastDC = null;
    }
  }

  function handleHostClosed(hostName, reason = 'left') {
    if (!active && peers.size === 0 && !peer) return;
    const msg = reason === 'timeout'
      ? `Lost connection to host (${hostName || 'Host'}).`
      : `Host closed the room — returned to solo.`;
    leave(true, true);
    status(msg);
    if (onHostLeft) onHostLeft(hostName || 'Host', reason);
  }

  function removePeer(id, reason = '') {
    const entry = peers.get(id);
    if (!entry) return;
    const wasHost = entry.isHost;
    const oldName = entry.name || (wasHost ? 'Host' : 'Sailor');
    peers.delete(id);
    if (isHost && entry.colorIdx > 0) usedColors.delete(entry.colorIdx);
    try { if (entry.fastDC) entry.fastDC.close(); } catch (_) {}
    try { if (entry.conn) entry.conn.close(); } catch (_) {}
    if (onPeerRemove) onPeerRemove(id, oldName, reason);
    // If the host vanished while we are a guest, kick us cleanly out of the room!
    if (!isHost && wasHost && active) {
      handleHostClosed(oldName, reason === 'timeout' ? 'timeout' : 'left');
      return;
    }
    if (isHost) broadcastPeerList();
    notifyPeers();
  }

  function startHeartbeat() {
    if (pingTimer) return;
    // Runs outside requestAnimationFrame so paused or backgrounded Host tabs NEVER drop guests!
    pingTimer = setInterval(() => {
      if (!active) return;
      const nowS = performance.now() * 0.001;
      broadcastCtrl({ type: 'ping', t: performance.now() });
      for (const [id, p] of [...peers.entries()]) {
        if (nowS - p.lastSeen > 18.0) {
          removePeer(id, 'timeout');
          if (!active) return;
        }
      }
      // Keep Host signaling socket alive on 0.peerjs.com so new guests can always find the room
      if (peer && peer.disconnected && !peer.destroyed) {
        try { peer.reconnect(); } catch (_) {}
      }
    }, 2500);
  }
  function stopHeartbeat() {
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
  }

  function onUnload() {
    if (active) broadcastCtrl({ type: 'bye', name: myName, host: isHost });
  }
  function bindUnload(on) {
    if (typeof window === 'undefined') return;
    if (on && !unloadBound) {
      window.addEventListener('pagehide', onUnload);
      window.addEventListener('beforeunload', onUnload);
      unloadBound = true;
    } else if (!on && unloadBound) {
      window.removeEventListener('pagehide', onUnload);
      window.removeEventListener('beforeunload', onUnload);
      unloadBound = false;
    }
  }

  function bindConnection(conn, expectedHost = false) {
    const id = conn.peer;
    if (!id || id === myId) return;
    if (peers.has(id)) {
      const old = peers.get(id);
      if (old.conn && old.conn.open) return;
      removePeer(id);
    }
    if (peers.size >= MAX_PEERS) {
      try { conn.on('open', () => { conn.send({ type: 'full' }); conn.close(); }); } catch (_) {}
      return;
    }
    const entry = makePeerEntry(id);
    entry.conn = conn;
    entry.isHost = expectedHost;
    entry.colorIdx = isHost ? allocColor() : (expectedHost ? 0 : 1);
    peers.set(id, entry);

    // Attach fast UDP channel strictly AFTER ow-ctrl finishes initial SDP handshake & opens
    conn.on('open', () => {
      entry.lastSeen = performance.now() * 0.001;
      if (conn.peerConnection) attachFastChannel(entry, conn);
      sendCtrl(entry, { type: 'hello', name: myName, colorIdx: myColorIdx });
      if (isHost) {
        sendCtrl(entry, { type: 'assign', colorIdx: entry.colorIdx });
        if (lastWorld) sendCtrl(entry, { type: 'world', ...lastWorld });
        broadcastPeerList();
      }
      status('');
      notifyPeers();
    });

    conn.on('data', (msg) => {
      if (!msg || typeof msg !== 'object') return;
      entry.lastSeen = performance.now() * 0.001;
      if (msg.type === 'hello') {
        entry.name = String(msg.name || 'Sailor').slice(0, 14);
        if (!isHost && Number.isInteger(msg.colorIdx)) entry.colorIdx = clamp(msg.colorIdx, 0, 3);
        if (isHost) broadcastPeerList();
        notifyPeers();
      } else if (msg.type === 'assign' && !isHost) {
        if (Number.isInteger(msg.colorIdx)) {
          myColorIdx = clamp(msg.colorIdx, 0, 3);
          notifyPeers();
        }
      } else if (msg.type === 'peers' && !isHost && Array.isArray(msg.list)) {
        for (const info of msg.list) {
          if (!info || !info.id || info.id === myId || info.host) continue;
          const existing = peers.get(info.id);
          if (existing) {
            existing.name = String(info.name || 'Sailor').slice(0, 14);
            existing.colorIdx = clamp(info.colorIdx | 0, 0, 3);
            existing.isHost = !!info.host;
          } else if (myId < info.id && peers.size < MAX_PEERS && peer) {
            // Mesh tie-breaker: lexicographically smaller ID initiates direct P2P connection
            const nextConn = peer.connect(info.id, { reliable: true, serialization: 'json', label: 'ow-ctrl' });
            bindConnection(nextConn, !!info.host);
          }
        }
        notifyPeers();
      } else if (msg.type === 'world' && !isHost) {
        if (onWorldSync) onWorldSync(msg);
      } else if (msg.type === 'raceGo' && !isHost) {
        if (onRaceStart) onRaceStart(msg.go, msg.code || code);
      } else if (msg.type === 'bump') {
        if (onBump) onBump(msg, id);
      } else if (msg.type === 'bye') {
        if (msg.host || (!isHost && entry.isHost)) {
          handleHostClosed(String(msg.name || entry.name || 'Host').slice(0, 14), 'left');
        } else {
          removePeer(id, 'left');
        }
      } else if (msg.type === 'ping') {
        sendCtrl(entry, { type: 'pong', t: msg.t });
      } else if (msg.type === 'pong') {
        const rtt = Math.round(performance.now() - msg.t);
        if (rtt >= 0 && rtt < 5000) {
          entry.rtt = entry.rtt ? Math.round(entry.rtt * 0.6 + rtt * 0.4) : rtt;
          notifyPeers();
        }
      } else if (msg.type === 'full') {
        status('Room is full (4/4 players).');
        leave();
      }
    });

    conn.on('close', () => removePeer(id, 'left'));
    conn.on('error', () => removePeer(id, 'left'));
  }

  async function ensurePeerLib() {
    if (!PeerCtor) {
      const mod = await import('peerjs');
      PeerCtor = mod.Peer || mod.default;
    }
    return PeerCtor;
  }

  function cleanName(name) {
    const t = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 14);
    return t || (isHost ? 'Host' : 'Sailor');
  }

  async function join(roomCode, hostMode, playerName, worldState) {
    if (connecting) return false;
    leave(true);
    connecting = true;
    isHost = !!hostMode;
    code = String(roomCode || '').trim().toUpperCase().slice(0, 5);
    myName = cleanName(playerName);
    myColorIdx = isHost ? 0 : 1;
    usedColors.clear();
    usedColors.add(0);
    if (worldState) lastWorld = { ...worldState };
    status(isHost ? 'Creating P2P room…' : `Joining ${code}…`);

    let Peer;
    try {
      Peer = await ensurePeerLib();
    } catch (e) {
      connecting = false;
      status('Could not load multiplayer library.');
      return false;
    }

    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        connecting = false;
        resolve(ok);
      };
      const fail = (msg) => {
        if (settled) return;
        settled = true;
        connecting = false;
        clearTimeout(timeout);
        leave(true);
        status(msg);
        resolve(false);
      };

      const targetId = isHost ? (ROOM_PREFIX + code) : undefined;
      try {
        peer = targetId
          ? new Peer(targetId, { config: { iceServers: ICE_SERVERS }, debug: 0 })
          : new Peer({ config: { iceServers: ICE_SERVERS }, debug: 0 });
      } catch (e) {
        status('WebRTC unavailable in this browser.');
        done(false);
        return;
      }

      const timeout = setTimeout(() => {
        fail(isHost ? 'Signaling timed out. Try again.' : `Could not reach ${code} (host closed or NAT blocked).`);
      }, 20000);

      peer.on('open', (id) => {
        myId = id;
        sendAcc = 0;
        if (isHost) {
          // Host room is live as soon as signaling registers the room code ID
          active = true;
          bindUnload(true);
          startHeartbeat();
          clearTimeout(timeout);
          status('Share code or invite link.');
          notifyPeers();
          done(true);
        } else {
          // Guest stays active=false until hostConn ACTUALLY opens (keeps timeout & error abort live!)
          status(`Linking P2P to ${code}…`);
          const hostConn = peer.connect(ROOM_PREFIX + code, {
            reliable: true,
            serialization: 'json',
            label: 'ow-ctrl',
          });
          if (!hostConn) {
            fail('Could not start P2P connection.');
            return;
          }
          bindConnection(hostConn, true);
          const pc = hostConn.peerConnection;
          if (pc) {
            pc.addEventListener('iceconnectionstatechange', () => {
              const st = pc.iceConnectionState;
              if (!settled && st === 'checking') status(`Negotiating P2P with ${code}…`);
              else if (!settled && st === 'failed') {
                // Brief grace window so transient ICE restarts don't trigger a false NAT error
                setTimeout(() => {
                  if (!settled && pc.iceConnectionState === 'failed') {
                    fail('Direct P2P blocked by NAT/firewall.');
                  }
                }, 1500);
              }
            });
          }
          hostConn.once('open', () => {
            if (settled) return;
            active = true;
            bindUnload(true);
            startHeartbeat();
            clearTimeout(timeout);
            status('');
            notifyPeers();
            done(true);
          });
          hostConn.once('close', () => {
            fail(`Room ${code} closed or unreachable.`);
          });
          hostConn.once('error', (err) => {
            console.warn('[MP] hostConn error:', err);
            fail(`Room ${code} not found.`);
          });
        }
      });

      peer.on('connection', (conn) => {
        bindConnection(conn, false);
      });

      peer.on('disconnected', () => {
        // Reconnect signaling automatically if the idle WebSocket drops while room is open
        if (active && peer && !peer.destroyed) {
          console.info('[MP] signaling disconnected, reconnecting…');
          try { peer.reconnect(); } catch (_) {}
        }
      });

      peer.on('error', (err) => {
        const type = err && err.type ? err.type : '';
        console.warn('[MP] peer error:', type, err);
        let msg = 'Connection error. Try again.';
        if (type === 'unavailable-id') msg = 'Room code in use — try hosting again.';
        else if (type === 'peer-unavailable') msg = `Room ${code} not found — keep host tab open.`;
        else if (type === 'network' || type === 'disconnected') msg = 'Network signal lost — reconnecting…';
        if (!settled) fail(msg);
        else if (type !== 'network' && type !== 'disconnected') status(msg);
      });
    });
  }

  function leave(silent = false, skipBye = false) {
    const oldPeer = peer;
    const oldEntries = [...peers.values()];
    const wasHost = isHost;
    const oldName = myName;
    if (!skipBye && active && oldEntries.length > 0) {
      for (const p of oldEntries) sendCtrl(p, { type: 'bye', name: oldName, host: wasHost });
    }
    stopHeartbeat();
    bindUnload(false);
    connecting = false;
    active = false;
    peer = null;
    peers.clear();
    for (const entry of oldEntries) {
      if (onPeerRemove) onPeerRemove(entry.id, entry.name, '');
    }
    myId = '';
    code = '';
    isHost = false;
    usedColors.clear();
    usedColors.add(0);
    // Defer socket teardown briefly so 'bye' flushes across WebRTC SCTP before destroying old handles
    const teardown = () => {
      for (const entry of oldEntries) {
        try { if (entry.fastDC) entry.fastDC.close(); } catch (_) {}
        try { if (entry.conn) entry.conn.close(); } catch (_) {}
      }
      if (oldPeer) {
        try { oldPeer.destroy(); } catch (_) {}
      }
    };
    if (!skipBye && oldEntries.length > 0) setTimeout(teardown, 90);
    else teardown();
    if (!silent) status('');
    notifyPeers();
  }

  function sendBump(peerId, ix, iz, yawKick, rollKick, hit) {
    if (!active) return;
    const entry = peers.get(peerId);
    if (entry) sendCtrl(entry, { type: 'bump', ix, iz, yawKick, rollKick, hit });
  }

  function sendWorld(worldState) {
    lastWorld = { ...worldState };
    if (active && isHost) broadcastCtrl({ type: 'world', ...lastWorld });
  }

  function startRace(goTs) {
    if (!active || !isHost) return;
    broadcastCtrl({ type: 'raceGo', go: goTs, code });
  }

  function setName(name) {
    myName = cleanName(name);
    if (active) broadcastCtrl({ type: 'hello', name: myName, colorIdx: myColorIdx });
    notifyPeers();
  }

  function copySnap(dst, src) {
    dst.t = src.t; dst.flags = src.flags; dst.gate = src.gate; dst.colorIdx = src.colorIdx;
    dst.bx = src.bx; dst.bz = src.bz; dst.bh = src.bh; dst.bvx = src.bvx; dst.bvz = src.bvz;
    dst.bAlt = src.bAlt; dst.bp = src.bp;
    dst.px = src.px; dst.py = src.py; dst.pz = src.pz; dst.pyaw = src.pyaw; dst.pspd = src.pspd;
    dst.raceFinish = src.raceFinish;
  }

  /**
   * Called every animation frame. Early-outs in O(1) when disconnected.
   * Writes interpolated snapshots into each peer's pre-allocated `entry.out`.
   */
  function tick(dt, localState) {
    if (!active) return;
    const nowS = performance.now() * 0.001;

    // 1) Transmit compact 60-byte binary state at 20 Hz over unreliable UDP DataChannel
    sendAcc += dt;
    if (sendAcc >= SEND_INTERVAL && localState) {
      sendAcc = sendAcc % SEND_INTERVAL;
      txView.setUint8(0, PKT_STATE);
      txView.setUint8(1, localState.flags & 0xff);
      txView.setUint8(2, localState.gate & 0xff);
      txView.setUint8(3, myColorIdx & 0xff);
      txView.setFloat32(4, nowS, true);
      txView.setFloat32(8, localState.bx, true);
      txView.setFloat32(12, localState.bz, true);
      txView.setFloat32(16, localState.bh, true);
      txView.setFloat32(20, localState.bvx, true);
      txView.setFloat32(24, localState.bvz, true);
      txView.setFloat32(28, localState.bAlt, true);
      txView.setFloat32(32, localState.bp, true);
      txView.setFloat32(36, localState.px, true);
      txView.setFloat32(40, localState.py, true);
      txView.setFloat32(44, localState.pz, true);
      txView.setFloat32(48, localState.pyaw, true);
      txView.setFloat32(52, localState.pspd, true);
      txView.setFloat32(56, localState.raceFinish, true);
      for (const p of peers.values()) {
        const dc = p.fastDC;
        if (dc && dc.readyState === 'open' && dc.bufferedAmount < 4096) {
          try { dc.send(txBuf); } catch (_) {}
        }
      }
    }

    // 2) Interpolation / bounded-extrapolate every remote peer from ring buffer (heartbeat runs in setInterval!)
    for (const p of peers.values()) {
      if (!p.hasData || p.count === 0) { p.validOut = false; continue; }
      const interpDelay = clamp(0.075 + p.jitter * 1.6, 0.075, 0.16);
      const renderT = nowS - p.clockOffset - interpDelay;
      const start = (p.head - p.count + SNAP_CAP) % SNAP_CAP;
      const newest = p.snaps[(p.head + SNAP_CAP - 1) % SNAP_CAP];
      const oldest = p.snaps[start];

      if (p.count === 1 || renderT <= oldest.t) {
        copySnap(p.out, oldest);
      } else if (renderT >= newest.t) {
        // Bounded velocity dead-reckoning when a packet arrives late (max 0.18 s)
        const ex = Math.min(MAX_EXTRAP, renderT - newest.t);
        copySnap(p.out, newest);
        p.out.bx += newest.bvx * ex;
        p.out.bz += newest.bvz * ex;
      } else {
        // Bracket renderT between two consecutive snapshots a <= renderT <= b
        let a = oldest, b = newest;
        for (let k = 0; k < p.count - 1; k++) {
          const s0 = p.snaps[(start + k) % SNAP_CAP];
          const s1 = p.snaps[(start + k + 1) % SNAP_CAP];
          if (renderT >= s0.t && renderT <= s1.t) { a = s0; b = s1; break; }
        }
        const span = b.t - a.t;
        const u = span > 1e-4 ? clamp((renderT - a.t) / span, 0, 1) : 1;
        const jumpB = Math.hypot(b.bx - a.bx, b.bz - a.bz);
        const jumpP = Math.hypot(b.px - a.px, b.pz - a.pz);
        if (jumpB > TELEPORT_SNAP || jumpP > TELEPORT_SNAP) {
          copySnap(p.out, b);
        } else {
          p.out.t = renderT;
          p.out.flags = u > 0.5 ? b.flags : a.flags;
          p.out.gate = b.gate;
          p.out.colorIdx = b.colorIdx;
          p.out.raceFinish = b.raceFinish;
          p.out.bx = lerp(a.bx, b.bx, u);
          p.out.bz = lerp(a.bz, b.bz, u);
          p.out.bh = lerpAng(a.bh, b.bh, u);
          p.out.bvx = lerp(a.bvx, b.bvx, u);
          p.out.bvz = lerp(a.bvz, b.bvz, u);
          p.out.bAlt = lerp(a.bAlt, b.bAlt, u);
          p.out.bp = lerp(a.bp, b.bp, u);
          p.out.px = lerp(a.px, b.px, u);
          p.out.py = lerp(a.py, b.py, u);
          p.out.pz = lerp(a.pz, b.pz, u);
          p.out.pyaw = lerpAng(a.pyaw, b.pyaw, u);
          p.out.pspd = lerp(a.pspd, b.pspd, u);
        }
      }
      p.validOut = true;
    }
  }

  return {
    join,
    leave,
    tick,
    sendWorld,
    sendBump,
    startRace,
    setName,
    getSummary,
    getPeers: () => peers,
    isActive: () => active,
    isHost: () => isHost,
    getCode: () => code,
    getColorIdx: () => myColorIdx,
    getBestRtt: () => {
      let best = 0;
      for (const p of peers.values()) if (p.rtt > 0 && (!best || p.rtt < best)) best = p.rtt;
      return best;
    },
  };
}
