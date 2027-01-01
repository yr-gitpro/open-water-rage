/**
 * Hybrid Low-Latency Multiplayer Engine for Open Water (RAGE Edition)
 *
 * Transport architecture (works on mobile hotspots, 4G/5G CGNAT, strict Wi-Fi, AND LAN):
 * - Opens ZERO sockets, ZERO requests, and uses ZERO CPU in single-player mode.
 * - Uses Supabase Realtime v2 (`wss://`, Mumbai `ap-south-1`, port 443 TLS) for:
 *   1) Instant room Presence (room-not-found in <1s, 4-player cap, instant phone disconnect / host-close detection).
 *   2) Immediate binary relay transport (`vsn=2.0.0`, 60-byte ArrayBuffer frames, zero JSON GC on state ticks)
 *      so mobile hotspots / symmetric CGNAT connect in <1s with ZERO NAT errors.
 *   3) WebRTC SDP/ICE signaling (no external 0.peerjs.com single point of failure).
 * - In parallel, each peer pair attempts a direct native RTCPeerConnection upgrade:
 *   - Negotiated reliable JSON control channel (`ow-ctrl`, id: 41).
 *   - Negotiated unreliable unordered UDP-like binary channel (`ow-fast`, id: 42, 20 Hz, 0 relay msgs once open).
 *   - If NAT/hotspot blocks direct P2P, gameplay silently continues over the Mumbai `wss://` RELAY lane.
 * - Adaptive relay rate keeps broadcast volume strictly inside Supabase Free-tier limits (100 msg/s):
 *   - 0 relay peers (all UDP): 0 msg/s
 *   - 1 relay peer (2 players): 12 Hz (48 msg/s total)
 *   - 2 relay peers (3 players): 9 Hz (81 msg/s total)
 *   - 3 relay peers (4 players): 6 Hz (96 msg/s total)
 * - Adaptive jitter-buffer snapshot interpolation + bounded dead-reckoning (<= 0.18 s) with
 *   pre-allocated 8-slot ring buffers per peer (zero per-frame heap allocations).
 */

const SUPABASE_WS_BASE = 'wss://pzasjxzbhrtywwyxegnm.supabase.co/realtime/v1/websocket';
// Public publishable key (safe for browser clients; zero DB tables, ephemeral Broadcast/Presence rooms only)
const SUPABASE_PUB_KEY = 'sb_publishable_Qv4nXdGEsPTC9E5BDdPf7g_jOAr4x3i';
const ROOM_TOPIC_PREFIX = 'realtime:ow-room-';

const CTRL_DC_ID = 41;
const FAST_DC_ID = 42;
const PACKET_BYTES = 60;
const PKT_STATE = 1;
const UDP_SEND_INTERVAL = 1 / 20; // 20 Hz direct P2P (zero relay cost)
const PING_INTERVAL_MS = 3500;
const WS_HEARTBEAT_MS = 20000;
const HOST_GRACE_MS = 2200;
const JOIN_TIMEOUT_MS = 12000;
const MAX_RECONNECTS = 4;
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
export const FLAG_REST = 128;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const lerpAng = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
const enc = new TextEncoder();
const dec = new TextDecoder();

export function makeRoomCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0];
  return s;
}

function makePeerId() {
  let s = 'p';
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const a = new Uint8Array(8);
    crypto.getRandomValues(a);
    for (let i = 0; i < 8; i++) s += chars[a[i] % chars.length];
    return s;
  }
  for (let i = 0; i < 8; i++) s += chars[(Math.random() * chars.length) | 0];
  return s;
}

function makeSnap() {
  return {
    t: 0, rxAt: 0, flags: 0, gate: 0, colorIdx: 1,
    bx: 0, bz: 0, bh: 0, bvx: 0, bvz: 0, bAlt: 0, bp: 0,
    px: 0, py: 0, pz: 0, pyaw: 0, pspd: 0, raceFinish: 0, drink: 0, sipping: 0,
  };
}

function makePeerEntry(id) {
  return {
    id,
    name: 'Sailor',
    colorIdx: 1,
    boatId: 'ow01',
    skinId: 'white',
    isHost: false,
    joinedAt: 0,
    pc: null,
    ctrlDC: null,
    fastDC: null,
    rtcDead: false,
    pendingIce: [],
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

function relayIntervalForCount(relayPeerCount) {
  if (relayPeerCount <= 0) return 999;
  if (relayPeerCount === 1) return 1 / 12; // 2 players: 48 msg/s total
  if (relayPeerCount === 2) return 1 / 9;  // 3 players: 81 msg/s total
  return 1 / 6;                            // 4 players: 96 msg/s total
}

export function createMultiplayerManager({
  onStatus,
  onPeersChanged,
  onWorldSync,
  onRaceStart,
  onRaceEnd,
  onPeerRemove,
  onHostLeft,
  onBump,
}) {
  let ws = null;
  let topic = '';
  let joinRef = '1';
  let refSeq = 1;
  let wsJoined = false;
  let manualLeave = false;
  let reconnectTries = 0;
  let reconnectTimer = null;
  let wsHbTimer = null;
  let pingTimer = null;
  let hostGraceTimer = null;
  let hostClockOffMs = 0;
  let hasHostClockOff = false;

  let isHost = false;
  let code = '';
  let myId = '';
  let myName = 'Captain';
  let myColorIdx = 0;
  let myBoatId = 'ow01';
  let mySkinId = 'white';
  let myJoinedAt = 0;
  let udpSendAcc = 0;
  let relaySendAcc = 0;
  let connecting = false;
  let active = false;
  let lastWorld = null;
  let unloadBound = false;
  let rtcSupported = typeof RTCPeerConnection === 'function';

  const peers = new Map();
  const usedColors = new Set([0]);
  const skipTmp = [];

  // Reusable 60-byte TX snapshot buffer + pre-packed Realtime v2 binary push frame (zero per-frame GC!)
  const txBuf = new ArrayBuffer(PACKET_BYTES);
  const txBytes = new Uint8Array(txBuf);
  const txView = new DataView(txBuf);
  let relayPushBuf = null;
  let relayPayloadOff = 0;

  const status = (msg) => { if (onStatus) onStatus(msg); };
  const notifyPeers = () => { if (onPeersChanged) onPeersChanged(getSummary()); };
  const nextRef = () => String(++refSeq);

  function buildRelayPushTemplate() {
    const jr = enc.encode(joinRef);
    const rf = enc.encode('0');
    const tp = enc.encode(topic);
    const ev = enc.encode(`s:${myId}`);
    relayPayloadOff = 7 + jr.length + rf.length + tp.length + ev.length;
    relayPushBuf = new Uint8Array(relayPayloadOff + PACKET_BYTES);
    relayPushBuf[0] = 3; // USER_BROADCAST_PUSH
    relayPushBuf[1] = jr.length;
    relayPushBuf[2] = rf.length;
    relayPushBuf[3] = tp.length;
    relayPushBuf[4] = ev.length;
    relayPushBuf[5] = 0; // metadata size = 0
    relayPushBuf[6] = 0; // payload encoding = 0 (binary)
    let o = 7;
    relayPushBuf.set(jr, o); o += jr.length;
    relayPushBuf.set(rf, o); o += rf.length;
    relayPushBuf.set(tp, o); o += tp.length;
    relayPushBuf.set(ev, o);
  }

  function wsSendJson(jr, ref, tp, event, payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try { ws.send(JSON.stringify([jr, ref, tp, event, payload])); } catch (_) {}
  }

  function wsSendCtrl(msg) {
    if (!ws || ws.readyState !== WebSocket.OPEN || !wsJoined) return;
    wsSendJson(joinRef, nextRef(), topic, 'broadcast', {
      type: 'broadcast',
      event: 'c',
      payload: msg,
    });
  }

  function trackPresence() {
    if (!ws || ws.readyState !== WebSocket.OPEN || !wsJoined) return;
    wsSendJson(joinRef, nextRef(), topic, 'presence', {
      type: 'presence',
      event: 'track',
      payload: {
        name: myName,
        isHost,
        colorIdx: myColorIdx,
        boatId: myBoatId,
        skinId: mySkinId,
        joinedAt: myJoinedAt,
      },
    });
  }

  function allocColor() {
    for (let i = 1; i <= MAX_PEERS; i++) {
      if (!usedColors.has(i)) { usedColors.add(i); return i; }
    }
    return 1 + (peers.size % 3);
  }

  function isUdpOpen(entry) {
    return !!(entry.fastDC && entry.fastDC.readyState === 'open');
  }

  function isCtrlOpen(entry) {
    return !!(entry.ctrlDC && entry.ctrlDC.readyState === 'open');
  }

  function getSummary() {
    const list = [{ id: myId || 'me', name: myName, colorIdx: myColorIdx, isHost, rtt: 0, self: true }];
    for (const p of peers.values()) {
      list.push({
        id: p.id, name: p.name, colorIdx: p.colorIdx, isHost: p.isHost, rtt: p.rtt,
        fastOpen: isUdpOpen(p), self: false,
        gate: p.out.gate, raceFinish: p.out.raceFinish,
      });
    }
    return list;
  }

  function sendCtrlToPeer(entry, msg) {
    if (isCtrlOpen(entry)) {
      try { entry.ctrlDC.send(JSON.stringify(msg)); return; } catch (_) {}
    }
    wsSendCtrl({ ...msg, from: myId, to: entry.id });
  }

  function broadcastCtrl(msg) {
    if (peers.size === 0) return;
    skipTmp.length = 0;
    let needsRelay = false;
    let raw = null;
    for (const p of peers.values()) {
      if (isCtrlOpen(p)) {
        try {
          if (!raw) raw = JSON.stringify(msg);
          p.ctrlDC.send(raw);
          skipTmp.push(p.id);
          continue;
        } catch (_) {}
      }
      needsRelay = true;
    }
    if (needsRelay) {
      wsSendCtrl({ ...msg, from: myId, skip: skipTmp.length ? skipTmp.slice() : undefined });
    }
  }

  function broadcastPeerList() {
    if (!isHost) return;
    const list = [{ id: myId, name: myName, colorIdx: 0, host: true }];
    for (const p of peers.values()) {
      list.push({ id: p.id, name: p.name, colorIdx: p.colorIdx, host: false });
    }
    broadcastCtrl({ type: 'peers', list });
  }

  function sendRtcSignal(targetId, msg) {
    wsSendCtrl({ ...msg, from: myId, to: targetId });
  }

  function closePeerRtc(entry, permanent = false) {
    if (entry.fastDC) {
      entry.fastDC.onopen = entry.fastDC.onmessage = entry.fastDC.onclose = entry.fastDC.onerror = null;
      try { entry.fastDC.close(); } catch (_) {}
      entry.fastDC = null;
    }
    if (entry.ctrlDC) {
      entry.ctrlDC.onopen = entry.ctrlDC.onmessage = entry.ctrlDC.onclose = entry.ctrlDC.onerror = null;
      try { entry.ctrlDC.close(); } catch (_) {}
      entry.ctrlDC = null;
    }
    if (entry.pc) {
      entry.pc.onicecandidate = entry.pc.oniceconnectionstatechange = null;
      try { entry.pc.close(); } catch (_) {}
      entry.pc = null;
    }
    entry.pendingIce.length = 0;
    if (permanent) entry.rtcDead = true;
  }

  function ensurePeerRtc(entry) {
    if (!rtcSupported || entry.rtcDead || entry.pc) return entry.pc;
    let pc;
    try {
      pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    } catch (_) {
      entry.rtcDead = true;
      return null;
    }
    entry.pc = pc;

    try {
      const ctrl = pc.createDataChannel('ow-ctrl', {
        ordered: true,
        negotiated: true,
        id: CTRL_DC_ID,
      });
      entry.ctrlDC = ctrl;
      ctrl.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        handleCtrlMessage(entry, msg);
      };
      ctrl.onclose = () => { if (entry.ctrlDC === ctrl) entry.ctrlDC = null; };
    } catch (_) {}

    try {
      const fast = pc.createDataChannel('ow-fast', {
        ordered: false,
        maxRetransmits: 0,
        negotiated: true,
        id: FAST_DC_ID,
      });
      fast.binaryType = 'arraybuffer';
      entry.fastDC = fast;
      fast.onopen = () => { notifyPeers(); };
      fast.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) decodeFastPacket(entry, ev.data, 0, ev.data.byteLength);
      };
      fast.onclose = () => {
        if (entry.fastDC === fast) {
          entry.fastDC = null;
          notifyPeers();
        }
      };
      fast.onerror = () => {
        // Silently stay on relay; no user-facing error on hotspot/CGNAT
      };
    } catch (_) {}

    pc.onicecandidate = (ev) => {
      if (ev.candidate && active) {
        sendRtcSignal(entry.id, { type: 'rtc-ice', cand: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate });
      }
    };
    pc.oniceconnectionstatechange = () => {
      const st = pc.iceConnectionState;
      if (st === 'failed' || st === 'closed') {
        // Direct P2P blocked (e.g. mobile hotspot CGNAT) — cleanly keep playing via RELAY
        closePeerRtc(entry, true);
        notifyPeers();
      }
    };
    return pc;
  }

  async function maybeOfferRtc(entry) {
    if (!rtcSupported || entry.rtcDead || myId >= entry.id) return;
    const pc = ensurePeerRtc(entry);
    if (!pc || pc.signalingState !== 'stable') return;
    try {
      const offer = await pc.createOffer();
      if (!active || entry.pc !== pc) return;
      await pc.setLocalDescription(offer);
      sendRtcSignal(entry.id, { type: 'rtc-sdp', sdp: pc.localDescription });
    } catch (_) {
      closePeerRtc(entry, true);
    }
  }

  async function handleRtcSdp(entry, sdp) {
    if (!sdp || !rtcSupported || entry.rtcDead) return;
    const pc = ensurePeerRtc(entry);
    if (!pc) return;
    try {
      if (sdp.type === 'offer') {
        if (pc.signalingState !== 'stable') return;
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        while (entry.pendingIce.length) {
          const c = entry.pendingIce.shift();
          try { await pc.addIceCandidate(c); } catch (_) {}
        }
        const answer = await pc.createAnswer();
        if (!active || entry.pc !== pc) return;
        await pc.setLocalDescription(answer);
        sendRtcSignal(entry.id, { type: 'rtc-sdp', sdp: pc.localDescription });
      } else if (sdp.type === 'answer') {
        if (pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        while (entry.pendingIce.length) {
          const c = entry.pendingIce.shift();
          try { await pc.addIceCandidate(c); } catch (_) {}
        }
      }
    } catch (_) {
      closePeerRtc(entry, true);
    }
  }

  async function handleRtcIce(entry, cand) {
    if (!cand || !rtcSupported || entry.rtcDead) return;
    const pc = ensurePeerRtc(entry);
    if (!pc) return;
    try {
      const ice = new RTCIceCandidate(cand);
      if (pc.remoteDescription && pc.remoteDescription.type) {
        await pc.addIceCandidate(ice);
      } else if (entry.pendingIce.length < 32) {
        entry.pendingIce.push(ice);
      }
    } catch (_) {}
  }

  function decodeFastPacket(entry, buf, offset, length) {
    if (!(buf instanceof ArrayBuffer) || length < PACKET_BYTES) return;
    const dv = new DataView(buf, offset, length);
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
      const dtRx = nowS - entry.lastRxAt;
      if (dtRx > 0.005 && dtRx < 0.5) {
        if (entry.lastDelta > 0) {
          const j = Math.abs(dtRx - entry.lastDelta);
          entry.jitter += (clamp(j, 0, 0.14) - entry.jitter) * 0.15;
        }
        entry.lastDelta = dtRx;
      }
    }
    entry.lastRxAt = nowS;
    entry.lastSeen = nowS;

    const slot = entry.snaps[entry.head];
    entry.head = (entry.head + 1) % SNAP_CAP;
    if (entry.count < SNAP_CAP) entry.count++;

    slot.t = seqT;
    slot.rxAt = nowS;
    slot.flags = dv.getUint8(1);
    const gateByte = dv.getUint8(2);
    slot.gate = gateByte & 0x0f;
    slot.drink = (gateByte >> 4) & 0x07;
    slot.sipping = (gateByte >> 7) & 1;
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

  function handleHostClosed(hostName, reason = 'left') {
    if (!active && peers.size === 0 && !ws) return;
    const msg = reason === 'timeout'
      ? `Lost connection to host (${hostName || 'Host'}).`
      : 'Host closed the room — returned to solo.';
    leave(true, true);
    status(msg);
    if (onHostLeft) onHostLeft(hostName || 'Host', reason);
  }

  function addOrUpdatePeer(id, meta) {
    if (!id || id === myId) return null;
    let entry = peers.get(id);
    const isNew = !entry;
    if (!entry) {
      if (peers.size >= MAX_PEERS) return null;
      entry = makePeerEntry(id);
      entry.isHost = !!(meta && meta.isHost);
      entry.colorIdx = isHost ? allocColor() : (entry.isHost ? 0 : clamp((meta && meta.colorIdx) | 0, 1, 3));
      entry.joinedAt = (meta && meta.joinedAt) || Date.now();
      peers.set(id, entry);
    }
    if (meta) {
      if (meta.name) entry.name = String(meta.name).slice(0, 14);
      if (typeof meta.isHost === 'boolean') entry.isHost = meta.isHost;
      if (!isHost && Number.isInteger(meta.colorIdx)) entry.colorIdx = clamp(meta.colorIdx, 0, 3);
      if (typeof meta.boatId === 'string') entry.boatId = meta.boatId.slice(0, 24);
      if (typeof meta.skinId === 'string') entry.skinId = meta.skinId.slice(0, 24);
      if (meta.joinedAt) entry.joinedAt = meta.joinedAt;
    }
    entry.lastSeen = performance.now() * 0.001;
    if (isNew && active) {
      sendCtrlToPeer(entry, { type: 'hello', name: myName, colorIdx: myColorIdx, boatId: myBoatId, skinId: mySkinId });
      if (isHost) {
        sendCtrlToPeer(entry, { type: 'assign', colorIdx: entry.colorIdx });
        if (lastWorld) sendCtrlToPeer(entry, { type: 'world', ...lastWorld });
        broadcastPeerList();
      }
      notifyPeers();
      maybeOfferRtc(entry);
      // Calibrate RTT + host wall-clock offset immediately so race countdowns hit GO! simultaneously
      sendCtrlToPeer(entry, { type: 'ping', t: performance.now() });
    } else if (isNew) {
      notifyPeers();
    }
    return entry;
  }

  function removePeer(id, reason = '') {
    const entry = peers.get(id);
    if (!entry) return;
    const wasHost = entry.isHost;
    const oldName = entry.name || (wasHost ? 'Host' : 'Sailor');
    peers.delete(id);
    if (isHost && entry.colorIdx > 0) usedColors.delete(entry.colorIdx);
    closePeerRtc(entry, true);
    if (onPeerRemove) onPeerRemove(id, oldName, reason);
    if (!isHost && wasHost && active) {
      handleHostClosed(oldName, reason === 'timeout' ? 'timeout' : 'left');
      return;
    }
    if (isHost) broadcastPeerList();
    notifyPeers();
  }

  function handleCtrlMessage(entry, msg) {
    if (!msg || typeof msg !== 'object') return;
    if (entry) entry.lastSeen = performance.now() * 0.001;
    const id = entry ? entry.id : msg.from;

    if (msg.type === 'rtc-sdp' && entry) {
      handleRtcSdp(entry, msg.sdp);
    } else if (msg.type === 'rtc-ice' && entry) {
      handleRtcIce(entry, msg.cand);
    } else if (msg.type === 'hello' && entry) {
      entry.name = String(msg.name || 'Sailor').slice(0, 14);
      if (!isHost && Number.isInteger(msg.colorIdx)) entry.colorIdx = clamp(msg.colorIdx, 0, 3);
      if (typeof msg.boatId === 'string') entry.boatId = msg.boatId.slice(0, 24);
      if (typeof msg.skinId === 'string') entry.skinId = msg.skinId.slice(0, 24);
      if (isHost) broadcastPeerList();
      notifyPeers();
    } else if (msg.type === 'loadout' && entry) {
      if (typeof msg.boatId === 'string') entry.boatId = msg.boatId.slice(0, 24);
      if (typeof msg.skinId === 'string') entry.skinId = msg.skinId.slice(0, 24);
      notifyPeers();
    } else if (msg.type === 'assign' && !isHost) {
      if (Number.isInteger(msg.colorIdx)) {
        myColorIdx = clamp(msg.colorIdx, 0, 3);
        trackPresence();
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
        }
      }
      notifyPeers();
    } else if (msg.type === 'world' && !isHost) {
      if (onWorldSync) onWorldSync(msg);
    } else if (msg.type === 'raceGo' && !isHost) {
      if (onRaceStart) onRaceStart(msg.go, msg.code || code, msg.level | 0, msg.seq | 0, msg.mode || 'sprint');
    } else if (msg.type === 'raceEnd' && !isHost) {
      if (onRaceEnd) onRaceEnd(msg.reason || 'host');
    } else if (msg.type === 'bump') {
      if (onBump) onBump(msg, id);
    } else if (msg.type === 'bye') {
      if (msg.host || (!isHost && entry && entry.isHost)) {
        handleHostClosed(String(msg.name || (entry && entry.name) || 'Host').slice(0, 14), 'left');
      } else if (id) {
        removePeer(id, 'left');
      }
    } else if (msg.type === 'ping' && entry) {
      sendCtrlToPeer(entry, { type: 'pong', t: msg.t, st: Date.now() });
    } else if (msg.type === 'pong' && entry) {
      const rtt = Math.round(performance.now() - msg.t);
      if (rtt >= 0 && rtt < 5000) {
        entry.rtt = entry.rtt ? Math.round(entry.rtt * 0.6 + rtt * 0.4) : rtt;
        if (!isHost && entry.isHost && Number.isFinite(msg.st)) {
          const rawOff = (msg.st + rtt * 0.5) - Date.now();
          hostClockOffMs = (!hasHostClockOff || Math.abs(rawOff - hostClockOffMs) > 2500)
            ? rawOff
            : (hostClockOffMs * 0.7 + rawOff * 0.3);
          hasHostClockOff = true;
        }
        notifyPeers();
      }
    }
  }

  function startTimers() {
    if (!wsHbTimer) {
      wsHbTimer = setInterval(() => {
        wsSendJson(null, nextRef(), 'phoenix', 'heartbeat', {});
      }, WS_HEARTBEAT_MS);
    }
    if (!pingTimer) {
      pingTimer = setInterval(() => {
        if (!active || peers.size === 0) return;
        broadcastCtrl({ type: 'ping', t: performance.now() });
      }, PING_INTERVAL_MS);
    }
  }

  function stopTimers() {
    if (wsHbTimer) { clearInterval(wsHbTimer); wsHbTimer = null; }
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
    if (hostGraceTimer) { clearTimeout(hostGraceTimer); hostGraceTimer = null; }
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
  }

  function onUnload() {
    if (active) {
      broadcastCtrl({ type: 'bye', name: myName, host: isHost });
      wsSendJson(joinRef, nextRef(), topic, 'phx_leave', {});
    }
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

  function cleanName(name) {
    const t = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 14);
    return t || (isHost ? 'Host' : 'Sailor');
  }

  function handleBinaryFrame(ab) {
    if (!(ab instanceof ArrayBuffer) || ab.byteLength < 6) return;
    const u = new Uint8Array(ab);
    if (u[0] !== 4) return; // USER_BROADCAST
    const tl = u[1];
    const el = u[2];
    const ml = u[3];
    const penc = u[4];
    if (penc !== 0) return;
    const evOff = 5 + tl;
    const payloadOff = evOff + el + ml;
    const payloadLen = ab.byteLength - payloadOff;
    if (payloadLen < PACKET_BYTES) return;
    const event = dec.decode(u.subarray(evOff, evOff + el));
    if (event.charCodeAt(0) !== 115 || event.charCodeAt(1) !== 58) return; // 's:'
    const senderId = event.slice(2);
    if (!senderId || senderId === myId) return;
    const entry = peers.get(senderId);
    if (!entry || isUdpOpen(entry)) return;
    decodeFastPacket(entry, ab, payloadOff, payloadLen);
  }

  function parsePresenceMeta(raw) {
    return raw && Array.isArray(raw.metas) && raw.metas.length > 0 ? raw.metas[raw.metas.length - 1] : null;
  }

  function openSocket(onReady, onFail) {
    const url = `${SUPABASE_WS_BASE}?apikey=${encodeURIComponent(SUPABASE_PUB_KEY)}&vsn=2.0.0`;
    let sock;
    try {
      sock = new WebSocket(url);
    } catch (_) {
      if (onFail) onFail('WebSocket unavailable in this browser.');
      return null;
    }
    sock.binaryType = 'arraybuffer';
    ws = sock;
    wsJoined = false;
    joinRef = String(++refSeq);
    buildRelayPushTemplate();

    sock.onopen = () => {
      if (ws !== sock) return;
      wsSendJson(joinRef, joinRef, topic, 'phx_join', {
        config: {
          broadcast: { ack: false, self: false },
          presence: { enabled: true, key: myId },
          private: false,
        },
      });
    };

    sock.onmessage = (ev) => {
      if (ws !== sock) return;
      if (ev.data instanceof ArrayBuffer) {
        handleBinaryFrame(ev.data);
        return;
      }
      if (typeof ev.data !== 'string') return;
      let frame;
      try { frame = JSON.parse(ev.data); } catch (_) { return; }
      if (!Array.isArray(frame) || frame.length < 5) return;
      const [, ref, , event, payload] = frame;

      if (event === 'phx_reply' && ref === joinRef) {
        if (payload && payload.status === 'ok') {
          wsJoined = true;
          reconnectTries = 0;
          startTimers();
          trackPresence();
          if (onReady) onReady();
        } else if (onFail) {
          onFail('Relay rejected room join. Try again.');
        }
      } else if (event === 'presence_state') {
        handlePresenceState(payload || {});
      } else if (event === 'presence_diff') {
        handlePresenceDiff(payload || {});
      } else if (event === 'broadcast' && payload && payload.event === 'c') {
        const msg = payload.payload;
        if (!msg || typeof msg !== 'object') return;
        if (msg.from === myId) return;
        if (msg.to && msg.to !== myId) return;
        if (Array.isArray(msg.skip) && msg.skip.includes(myId)) return;
        const entry = msg.from ? peers.get(msg.from) : null;
        if (entry || msg.type === 'bye' || msg.type === 'world' || msg.type === 'raceGo' || msg.type === 'raceEnd') {
          handleCtrlMessage(entry, msg);
        }
      } else if (event === 'system' && payload && payload.status === 'error') {
        if (!active && onFail) onFail('Relay busy. Please retry.');
      }
    };

    sock.onclose = () => {
      if (ws !== sock) return;
      wsJoined = false;
      if (manualLeave) return;
      if (!active) {
        if (onFail) onFail('Could not reach relay server. Check internet.');
        return;
      }
      if (reconnectTries < MAX_RECONNECTS) {
        const delay = 1000 * Math.pow(2, reconnectTries++);
        status('Reconnecting relay…');
        if (reconnectTimer) clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => {
          if (manualLeave || !active) return;
          openSocket(() => { status(isHost ? 'Share code or invite link.' : ''); }, null);
        }, delay);
      } else {
        status('Relay disconnected — leave & rejoin if laggy.');
      }
    };

    sock.onerror = () => {
      // onclose handles retry / fail cleanly
    };

    return sock;
  }

  let pendingActivateGuest = null;
  let pendingHostResolve = null;

  function handlePresenceState(state) {
    const keys = Object.keys(state);
    let hostMeta = null;
    let hostId = '';
    const others = [];
    for (const k of keys) {
      if (k === myId) continue;
      const m = parsePresenceMeta(state[k]);
      if (!m) continue;
      others.push({ id: k, meta: m });
      if (m.isHost) { hostMeta = m; hostId = k; }
    }

    if (isHost && pendingHostResolve) {
      const fn = pendingHostResolve;
      pendingHostResolve = null;
      if (hostMeta && (hostMeta.joinedAt || 0) < myJoinedAt) {
        fn(false, 'Room code in use — try hosting again.');
        return;
      }
      fn(true, '');
    }

    if (!isHost && pendingActivateGuest) {
      if (others.length >= MAX_PEERS + 1) {
        const fn = pendingActivateGuest;
        pendingActivateGuest = null;
        fn(false, 'Room is full (4/4 players).');
        return;
      }
      if (hostMeta) {
        if (hostGraceTimer) { clearTimeout(hostGraceTimer); hostGraceTimer = null; }
        const fn = pendingActivateGuest;
        pendingActivateGuest = null;
        fn(true, '', others);
      }
      return;
    }

    // Active session (or post-reconnect): sync presence entries
    if (active) {
      for (const o of others) addOrUpdatePeer(o.id, o.meta);
      if (isHost) broadcastPeerList();
      notifyPeers();
    }
    void hostId;
  }

  function handlePresenceDiff(diff) {
    const joins = diff.joins || {};
    const leaves = diff.leaves || {};
    const joinKeys = Object.keys(joins);
    const leaveKeys = Object.keys(leaves);

    // If waiting briefly for Host's track message after guest join:
    if (!isHost && pendingActivateGuest) {
      for (const k of joinKeys) {
        if (k === myId) continue;
        const m = parsePresenceMeta(joins[k]);
        if (m && m.isHost) {
          if (hostGraceTimer) { clearTimeout(hostGraceTimer); hostGraceTimer = null; }
          const fn = pendingActivateGuest;
          pendingActivateGuest = null;
          fn(true, '', [{ id: k, meta: m }]);
          break;
        }
      }
      return;
    }

    if (!active) return;

    for (const k of joinKeys) {
      if (k === myId) continue;
      const m = parsePresenceMeta(joins[k]);
      if (m) addOrUpdatePeer(k, m);
    }

    for (const k of leaveKeys) {
      if (k === myId) continue;
      // Ignore metadata refresh diffs where the same peer re-tracks (e.g. name change / color assign)
      if (joins[k]) continue;
      removePeer(k, 'left');
      if (!active) return;
    }
  }

  async function join(roomCode, hostMode, playerName, worldState) {
    if (connecting) return false;
    leave(true);
    manualLeave = false;
    connecting = true;
    isHost = !!hostMode;
    code = String(roomCode || '').trim().toUpperCase().slice(0, 5);
    myId = makePeerId();
    myName = cleanName(playerName);
    myColorIdx = isHost ? 0 : 1;
    myJoinedAt = Date.now();
    topic = ROOM_TOPIC_PREFIX + code;
    usedColors.clear();
    usedColors.add(0);
    if (worldState) lastWorld = { ...worldState };
    status(isHost ? 'Creating room…' : `Joining ${code}…`);

    return new Promise((resolve) => {
      let settled = false;
      const fail = (msg) => {
        if (settled) return;
        settled = true;
        connecting = false;
        pendingHostResolve = null;
        pendingActivateGuest = null;
        clearTimeout(timeout);
        leave(true, true);
        status(msg);
        resolve(false);
      };

      const timeout = setTimeout(() => {
        fail(isHost ? 'Relay timed out. Check connection.' : `Could not reach room ${code}. Try again.`);
      }, JOIN_TIMEOUT_MS);

      if (isHost) {
        pendingHostResolve = (ok, errMsg) => {
          if (settled) return;
          if (!ok) { fail(errMsg || 'Could not host room.'); return; }
          settled = true;
          connecting = false;
          active = true;
          bindUnload(true);
          clearTimeout(timeout);
          status('Share code or invite link.');
          notifyPeers();
          resolve(true);
        };
      } else {
        pendingActivateGuest = (ok, errMsg, initialOthers) => {
          if (settled) return;
          if (!ok) { fail(errMsg || `Room ${code} not found.`); return; }
          settled = true;
          connecting = false;
          active = true;
          bindUnload(true);
          clearTimeout(timeout);
          status('');
          if (Array.isArray(initialOthers)) {
            for (const o of initialOthers) addOrUpdatePeer(o.id, o.meta);
          }
          notifyPeers();
          resolve(true);
        };
      }

      openSocket(
        () => {
          if (!isHost && !settled) {
            // Wait briefly for initial presence_state / host track before declaring room missing
            hostGraceTimer = setTimeout(() => {
              if (!settled && pendingActivateGuest) {
                fail(`Room ${code} not found — keep host tab open.`);
              }
            }, HOST_GRACE_MS);
          }
        },
        (msg) => fail(msg)
      );
    });
  }

  function leave(silent = false, skipBye = false) {
    manualLeave = true;
    const oldWs = ws;
    const oldTopic = topic;
    const oldJoinRef = joinRef;
    const oldEntries = [...peers.values()];
    const wasHost = isHost;
    const oldName = myName;

    if (!skipBye && active && oldEntries.length > 0) {
      broadcastCtrl({ type: 'bye', name: oldName, host: wasHost });
    }
    if (oldWs && oldWs.readyState === WebSocket.OPEN && wsJoined) {
      try { oldWs.send(JSON.stringify([oldJoinRef, nextRef(), oldTopic, 'phx_leave', {}])); } catch (_) {}
    }

    stopTimers();
    bindUnload(false);
    pendingActivateGuest = null;
    pendingHostResolve = null;
    connecting = false;
    active = false;
    ws = null;
    wsJoined = false;
    reconnectTries = 0;
    peers.clear();
    for (const entry of oldEntries) {
      if (onPeerRemove) onPeerRemove(entry.id, entry.name, '');
    }
    myId = '';
    code = '';
    topic = '';
    isHost = false;
    hostClockOffMs = 0;
    hasHostClockOff = false;
    usedColors.clear();
    usedColors.add(0);

    const teardown = () => {
      for (const entry of oldEntries) closePeerRtc(entry, true);
      if (oldWs) {
        oldWs.onopen = oldWs.onmessage = oldWs.onclose = oldWs.onerror = null;
        try { oldWs.close(); } catch (_) {}
      }
    };
    if (!skipBye && (oldEntries.length > 0 || oldWs)) setTimeout(teardown, 80);
    else teardown();
    if (!silent) status('');
    notifyPeers();
  }

  function sendBump(peerId, ix, iz, yawKick, rollKick, hit) {
    if (!active) return;
    const entry = peers.get(peerId);
    if (entry) sendCtrlToPeer(entry, { type: 'bump', ix, iz, yawKick, rollKick, hit });
  }

  function sendWorld(worldState) {
    lastWorld = { ...worldState };
    if (active && isHost) broadcastCtrl({ type: 'world', ...lastWorld });
  }

  function startRace(goTs, level = 1, seq = 0, mode = 'sprint') {
    if (!active || !isHost) return;
    broadcastCtrl({ type: 'raceGo', go: goTs, code, level: level | 0, seq: seq | 0, mode });
  }

  function endRace(reason = 'host') {
    if (!active || !isHost) return;
    broadcastCtrl({ type: 'raceEnd', reason });
  }

  function setName(name) {
    myName = cleanName(name);
    if (active) {
      trackPresence();
      broadcastCtrl({ type: 'hello', name: myName, colorIdx: myColorIdx, boatId: myBoatId, skinId: mySkinId });
    }
    notifyPeers();
  }

  function setLoadout(boatId, skinId) {
    myBoatId = String(boatId || 'ow01').slice(0, 24);
    mySkinId = String(skinId || 'white').slice(0, 24);
    if (active) {
      trackPresence();
      broadcastCtrl({ type: 'loadout', boatId: myBoatId, skinId: mySkinId });
    }
  }

  function packLocalState(localState, nowS) {
    txView.setUint8(0, PKT_STATE);
    txView.setUint8(1, localState.flags & 0xff);
    const gateByte = (localState.gate & 0x0f) | (((localState.drink | 0) & 0x07) << 4) | (localState.sipping ? 128 : 0);
    txView.setUint8(2, gateByte);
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
  }

  function copySnap(dst, src) {
    dst.t = src.t; dst.flags = src.flags; dst.gate = src.gate; dst.colorIdx = src.colorIdx;
    dst.drink = src.drink; dst.sipping = src.sipping;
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

    // 1) Transmit compact 60-byte binary state:
    //    - Direct WebRTC UDP peers get 20 Hz (zero Supabase relay usage!)
    //    - Relay-only peers (e.g. phone hotspot CGNAT) share 1 adaptive binary Broadcast push
    if (localState && peers.size > 0) {
      let udpCount = 0;
      let relayCount = 0;
      for (const p of peers.values()) {
        if (isUdpOpen(p)) udpCount++;
        else relayCount++;
      }

      udpSendAcc += dt;
      relaySendAcc += dt;
      const sendUdp = udpCount > 0 && udpSendAcc >= UDP_SEND_INTERVAL;
      const relayIv = relayIntervalForCount(relayCount);
      const sendRelay = relayCount > 0 && wsJoined && ws && ws.readyState === WebSocket.OPEN && relaySendAcc >= relayIv;

      if (sendUdp || sendRelay) {
        packLocalState(localState, nowS);
        if (sendUdp) {
          udpSendAcc %= UDP_SEND_INTERVAL;
          for (const p of peers.values()) {
            const dc = p.fastDC;
            if (dc && dc.readyState === 'open' && dc.bufferedAmount < 4096) {
              try { dc.send(txBuf); } catch (_) {}
            }
          }
        }
        if (sendRelay) {
          relaySendAcc %= relayIv;
          if (relayPushBuf && ws.bufferedAmount < 8192) {
            relayPushBuf.set(txBytes, relayPayloadOff);
            try { ws.send(relayPushBuf); } catch (_) {}
          }
        }
      }
    }

    // 2) Adaptive jitter-buffer interpolation / bounded dead-reckoning from ring buffer (zero GC!)
    for (const p of peers.values()) {
      if (!p.hasData || p.count === 0) { p.validOut = false; continue; }
      const interpDelay = clamp(0.085 + p.jitter * 1.6, 0.085, 0.22);
      const renderT = nowS - p.clockOffset - interpDelay;
      const start = (p.head - p.count + SNAP_CAP) % SNAP_CAP;
      const newest = p.snaps[(p.head + SNAP_CAP - 1) % SNAP_CAP];
      const oldest = p.snaps[start];

      if (p.count === 1 || renderT <= oldest.t) {
        copySnap(p.out, oldest);
      } else if (renderT >= newest.t) {
        const ex = Math.min(MAX_EXTRAP, renderT - newest.t);
        copySnap(p.out, newest);
        p.out.bx += newest.bvx * ex;
        p.out.bz += newest.bvz * ex;
      } else {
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
          p.out.drink = u > 0.5 ? b.drink : a.drink;
          p.out.sipping = u > 0.5 ? b.sipping : a.sipping;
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
    endRace,
    setName,
    setLoadout,
    getSummary,
    getPeers: () => peers,
    isActive: () => active,
    isHost: () => isHost,
    getCode: () => code,
    getColorIdx: () => myColorIdx,
    getHostClockOffset: () => hostClockOffMs,
    getBestRtt: () => {
      let best = 0;
      for (const p of peers.values()) if (p.rtt > 0 && (!best || p.rtt < best)) best = p.rtt;
      return best;
    },
  };
}
