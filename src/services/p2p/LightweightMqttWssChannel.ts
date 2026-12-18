// Matrixel P2P Sync — Leichtgewichtiger MQTT-over-WSS Signaling-Kanal
import { P2PRoomCrypto } from './P2PRoomCrypto';

// ============================================================================

function encodeMqttRemainingLength(len: number): number[] {
  const out: number[] = [];
  let x = len >>> 0;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) {
      encodedByte |= 0x80;
    }
    out.push(encodedByte);
  } while (x > 0);
  return out;
}

function encodeMqttUtf8(str: string): Uint8Array {
  const bytes = new TextEncoder().encode(str);
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >>> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function buildMqttConnectPacket(clientId: string): ArrayBuffer {
  const protoName = encodeMqttUtf8('MQTT');
  const varHeader = new Uint8Array(protoName.length + 4);
  varHeader.set(protoName, 0);
  varHeader[protoName.length] = 0x04; // MQTT v3.1.1
  varHeader[protoName.length + 1] = 0x02; // Clean session
  varHeader[protoName.length + 2] = 0x00;
  varHeader[protoName.length + 3] = 0x1e; // Keepalive 30s

  const payload = encodeMqttUtf8(clientId);
  const remLenBytes = encodeMqttRemainingLength(varHeader.length + payload.length);
  const pkt = new Uint8Array(1 + remLenBytes.length + varHeader.length + payload.length);
  pkt[0] = 0x10; // CONNECT
  pkt.set(remLenBytes, 1);
  pkt.set(varHeader, 1 + remLenBytes.length);
  pkt.set(payload, 1 + remLenBytes.length + varHeader.length);
  return pkt.buffer as ArrayBuffer;
}

function buildMqttSubscribePacket(topic: string, packetId = 1): ArrayBuffer {
  const topicBytes = encodeMqttUtf8(topic);
  const bodyLen = 2 + topicBytes.length + 1;
  const remLenBytes = encodeMqttRemainingLength(bodyLen);
  const pkt = new Uint8Array(1 + remLenBytes.length + bodyLen);
  pkt[0] = 0x82; // SUBSCRIBE (QoS 1 header bit required by spec)
  pkt.set(remLenBytes, 1);
  const offset = 1 + remLenBytes.length;
  pkt[offset] = (packetId >>> 8) & 0xff;
  pkt[offset + 1] = packetId & 0xff;
  pkt.set(topicBytes, offset + 2);
  pkt[offset + 2 + topicBytes.length] = 0x00; // Requested QoS 0
  return pkt.buffer as ArrayBuffer;
}

function buildMqttPublishPacket(topic: string, messageUtf8: string): ArrayBuffer {
  const topicBytes = encodeMqttUtf8(topic);
  const msgBytes = new TextEncoder().encode(messageUtf8);
  const bodyLen = topicBytes.length + msgBytes.length;
  const remLenBytes = encodeMqttRemainingLength(bodyLen);
  const pkt = new Uint8Array(1 + remLenBytes.length + bodyLen);
  pkt[0] = 0x30; // PUBLISH QoS 0, retain=0
  pkt.set(remLenBytes, 1);
  const offset = 1 + remLenBytes.length;
  pkt.set(topicBytes, offset);
  pkt.set(msgBytes, offset + topicBytes.length);
  return pkt.buffer as ArrayBuffer;
}

export class LightweightMqttWssChannel {
  private ws: WebSocket | null = null;
  private ready = false;
  private closed = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private rxBuffer: Uint8Array<ArrayBufferLike> = new Uint8Array(0);
  private pendingQueue: string[] = [];

  constructor(
    private readonly brokerUrl: string,
    private readonly topic: string,
    private readonly clientId: string,
    private readonly onPayload: (payloadText: string) => void
  ) {
    this.connect();
  }

  public ensureConnected(): void {
    if (this.closed) return;
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.connect();
  }

  private connect(): void {
    if (this.closed || typeof WebSocket === 'undefined') return;
    try {
      const ws = new WebSocket(this.brokerUrl, 'mqtt');
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        if (this.closed || ws.readyState !== WebSocket.OPEN) return;
        ws.send(buildMqttConnectPacket(this.clientId));
      };

      ws.onmessage = (ev) => {
        if (this.closed) return;
        if (ev.data instanceof ArrayBuffer) {
          this.appendRxBytes(new Uint8Array(ev.data));
        } else if (ev.data instanceof Blob) {
          void ev.data.arrayBuffer().then((buf) => {
            if (!this.closed) this.appendRxBytes(new Uint8Array(buf));
          });
        }
      };

      ws.onerror = () => {
        // Silent: multiple brokers + HTTP/SSE + WS trackers run in parallel
      };

      ws.onclose = () => {
        this.ready = false;
        this.rxBuffer = new Uint8Array(0);
        if (this.pingTimer) {
          clearInterval(this.pingTimer);
          this.pingTimer = null;
        }
        if (!this.closed && !this.reconnectTimer) {
          this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.closed) {
              this.connect();
            }
          }, 2200);
        }
      };
    } catch {
      // Ignore WebSocket creation error
    }
  }

  private appendRxBytes(chunk: Uint8Array<ArrayBufferLike>): void {
    if (this.rxBuffer.length === 0) {
      this.rxBuffer = chunk;
    } else {
      const merged = new Uint8Array(this.rxBuffer.length + chunk.length);
      merged.set(this.rxBuffer, 0);
      merged.set(chunk, this.rxBuffer.length);
      this.rxBuffer = merged;
    }
    this.drainFrames();
  }

  private drainFrames(): void {
    while (this.rxBuffer.length >= 2) {
      const packetType = this.rxBuffer[0]! & 0xf0;
      const flags = this.rxBuffer[0]! & 0x0f;
      let multiplier = 1;
      let remLen = 0;
      let idx = 1;
      let completeLengthHeader = false;

      while (idx < this.rxBuffer.length && idx <= 4) {
        const encodedByte = this.rxBuffer[idx]!;
        remLen += (encodedByte & 0x7f) * multiplier;
        multiplier *= 128;
        idx += 1;
        if ((encodedByte & 0x80) === 0) {
          completeLengthHeader = true;
          break;
        }
      }

      if (!completeLengthHeader) return;
      const totalFrameLen = idx + remLen;
      if (this.rxBuffer.length < totalFrameLen) return;

      const body = this.rxBuffer.subarray(idx, totalFrameLen);
      this.rxBuffer = this.rxBuffer.slice(totalFrameLen);

      if (packetType === 0x20) {
        // CONNACK
        if (body.length >= 2 && body[1] === 0 && this.ws?.readyState === WebSocket.OPEN) {
          this.ws.send(buildMqttSubscribePacket(this.topic, 1));
          this.ready = true;
          this.startKeepAlive();
          const queued = this.pendingQueue.splice(0, this.pendingQueue.length);
          for (const msg of queued) {
            this.publish(msg);
          }
        }
      } else if (packetType === 0x30) {
        // PUBLISH
        if (body.length < 2) continue;
        const topicLen = (body[0]! << 8) | body[1]!;
        let payloadOffset = 2 + topicLen;
        const qos = (flags >>> 1) & 0x03;
        if (qos > 0) {
          payloadOffset += 2; // Packet Identifier
        }
        if (payloadOffset <= body.length) {
          const text = new TextDecoder().decode(body.subarray(payloadOffset));
          this.onPayload(text);
        }
      }
    }
  }

  private startKeepAlive(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      if (!this.closed && this.ready && this.ws?.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
        } catch {
          // Ignore send error
        }
      }
    }, 20_000);
  }

  public publish(messageUtf8: string): void {
    if (this.closed) return;
    if (!this.ready || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (this.pendingQueue.length < 24) {
        this.pendingQueue.push(messageUtf8);
      }
      return;
    }
    try {
      this.ws.send(buildMqttPublishPacket(this.topic, messageUtf8));
    } catch {
      // Ignore transient publish failure
    }
  }

  public close(): void {
    this.closed = true;
    this.ready = false;
    this.pendingQueue = [];
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
        }
        this.ws.close();
      } catch {
        // Ignore close error
      }
      this.ws = null;
    }
  }
}

