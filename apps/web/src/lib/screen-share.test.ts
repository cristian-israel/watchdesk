import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ScreenShareSession } from '@/lib/screen-share'
import type { SignalOutbound, SlotInfo } from '@/lib/signal'

class FakeMediaStream {
  private tracks: MediaStreamTrack[] = []
  constructor(initial?: MediaStreamTrack[]) {
    if (initial) this.tracks = [...initial]
  }
  getTracks() {
    return [...this.tracks]
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video')
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio')
  }
  addTrack(t: MediaStreamTrack) {
    if (!this.tracks.includes(t)) this.tracks.push(t)
  }
}

class FakePC {
  static instances: FakePC[] = []
  remoteDescription: RTCSessionDescriptionInit | null = null
  currentRemoteDescription: RTCSessionDescriptionInit | null = null
  connectionState: RTCPeerConnectionState = 'new'
  iceAdded: RTCIceCandidateInit[] = []
  ontrack: ((ev: { streams: MediaStream[]; track: MediaStreamTrack }) => void) | null = null
  onicecandidate: ((ev: { candidate: RTCIceCandidate | null }) => void) | null = null
  onconnectionstatechange: (() => void) | null = null

  constructor() {
    FakePC.instances.push(this)
  }
  addTrack() {}
  getSenders() {
    return []
  }
  async createOffer() {
    return { type: 'offer' as const, sdp: 'v=0-offer' }
  }
  async createAnswer() {
    return { type: 'answer' as const, sdp: 'v=0-answer' }
  }
  async setLocalDescription() {}
  async setRemoteDescription(desc: RTCSessionDescriptionInit) {
    this.remoteDescription = desc
    this.currentRemoteDescription = desc
  }
  async addIceCandidate(c: RTCIceCandidateInit) {
    if (!this.remoteDescription) throw new Error('no remote desc')
    this.iceAdded.push(c)
  }
  close() {
    this.connectionState = 'closed'
  }
}

describe('ScreenShareSession', () => {
  const origPC = globalThis.RTCPeerConnection
  const origMS = globalThis.MediaStream

  beforeEach(() => {
    FakePC.instances = []
    ;(globalThis as unknown as { RTCPeerConnection: unknown }).RTCPeerConnection = FakePC
    ;(globalThis as unknown as { MediaStream: unknown }).MediaStream = FakeMediaStream
  })

  afterEach(() => {
    globalThis.RTCPeerConnection = origPC
    globalThis.MediaStream = origMS
    vi.restoreAllMocks()
  })

  it('preserva vídeo e áudio no mesmo stream quando ontrack dispara separadamente', async () => {
    const sent: SignalOutbound[] = []
    let latestStream: MediaStream | null = null
    const session = new ScreenShareSession({
      send: (m) => sent.push(m),
      iceServers: () => [],
      selfPeerId: () => 'viewer-1',
      memberIds: () => ['host-1'],
      onRemoteStream: (_slot: SlotInfo, stream: MediaStream) => {
        latestStream = stream
      },
      onRemoteSlotRemoved: () => {},
    })

    await session.handleOffer('host-1', 0, 'v=0-offer')
    const pc = FakePC.instances[0]!
    const videoTrack = { kind: 'video', id: 'v1' } as unknown as MediaStreamTrack
    const audioTrack = { kind: 'audio', id: 'a1' } as unknown as MediaStreamTrack

    pc.ontrack?.({ streams: [], track: videoTrack })
    pc.ontrack?.({ streams: [], track: audioTrack })

    expect(latestStream).not.toBeNull()
    expect(latestStream!.getVideoTracks()).toHaveLength(1)
    expect(latestStream!.getAudioTracks()).toHaveLength(1)
    expect(sent.some((m) => m.type === 'answer')).toBe(true)
  })

  it('enfileira ICE recebido antes da offer e aplica após setRemoteDescription', async () => {
    const session = new ScreenShareSession({
      send: () => {},
      iceServers: () => [],
      selfPeerId: () => 'viewer-1',
      memberIds: () => ['host-1'],
      onRemoteStream: () => {},
      onRemoteSlotRemoved: () => {},
    })

    await session.handleIce('host-1', 0, { candidate: 'cand-1', sdpMid: '0' })
    await session.handleOffer('host-1', 0, 'v=0-offer')

    const pc = FakePC.instances[0]!
    expect(pc.iceAdded).toHaveLength(1)
    expect(pc.iceAdded[0]!.candidate).toBe('cand-1')
  })
})

