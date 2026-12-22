/**
 * Beat-Locked Multi-Stage Crossfading Soundtrack Engine (ElevenLabs D-Dorian 75-BPM Stems).
 *
 * - Each stage (-1 .. 18) has its own self-hosted instrumental track under `/entropy/music/rung-*.mp3`,
 *   composed in D Dorian at 75 BPM so any adjacent pair harmonizes consonantly during transitions.
 * - At decode time, each 28.0s buffer is baked into a mathematical zero-seam 8-bar (25.600s @ 75 BPM)
 *   seamless loop by equal-power crossfading the 2.4s tail [25.6s..28.0s] into the head [0.0s..2.4s].
 * - All active stage decks lock to a single shared `transportOrigin` phase clock and blend continuously
 *   via equal-power cosine/sine gains (`cos(mix * pi/2)` / `sin(mix * pi/2)`) as the user scrubs between stages.
 * - Zero network audio bytes are fetched until the user toggles `♪ Music` on.
 */

const LOOP_SECONDS = 25.6; // Exact 8 bars in 4/4 time at 75 BPM (3.200s per bar)
const XFADE_TAIL_SECONDS = 2.2;
const ALL_TRACK_IDS = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

function trackUrlForRungId(rungId: number): string {
    const code = rungId < 0 ? `m${Math.abs(rungId)}` : String(rungId).padStart(2, '0');
    return `/entropy/music/rung-${code}.mp3`;
}

/** Bake a 28s decoded buffer into a click-free, zero-seam 25.6s (8-bar @ 75 BPM) loop buffer */
function bakeSeamlessLoopBuffer(ctx: AudioContext, raw: AudioBuffer): AudioBuffer {
    const sr = raw.sampleRate;
    const loopFrames = Math.min(Math.floor(LOOP_SECONDS * sr), raw.length);
    const availableTail = Math.max(0, raw.length - loopFrames);
    const fadeFrames = Math.min(Math.floor(XFADE_TAIL_SECONDS * sr), availableTail, Math.floor(loopFrames * 0.25));

    if (fadeFrames < 128) {
        return raw;
    }

    const out = ctx.createBuffer(raw.numberOfChannels, loopFrames, sr);
    for (let ch = 0; ch < raw.numberOfChannels; ch++) {
        const src = raw.getChannelData(ch);
        const dst = out.getChannelData(ch);
        dst.set(src.subarray(0, loopFrames));

        // Equal-power blend of tail [loopFrames .. loopFrames + fadeFrames] into head [0 .. fadeFrames]
        // At i = 0: sin(0)=0, cos(0)=1 -> dst[0] == src[loopFrames], matching dst[loopFrames - 1] continuously!
        for (let i = 0; i < fadeFrames; i++) {
            const u = i / fadeFrames;
            const headGain = Math.sin(u * Math.PI * 0.5);
            const tailGain = Math.cos(u * Math.PI * 0.5);
            dst[i] = src[i] * headGain + src[loopFrames + i] * tailGain;
        }
    }
    return out;
}

interface ActiveDeck {
    source: AudioBufferSourceNode;
    gain: GainNode;
    targetWeight: number;
    zeroSince: number;
}

export class HarmonicAudioEngine {
    private ctx: AudioContext | null = null;
    private masterGain: GainNode | null = null;
    private enabled = false;
    private transportOrigin = 0;

    private buffers = new Map<number, AudioBuffer>();
    private inflight = new Map<number, Promise<void>>();
    private activeDecks = new Map<number, ActiveDeck>();

    private desiredIdA = 1;
    private desiredIdB = 1;
    private desiredMix = 0;
    private cleanupTimer = 0;

    public isEnabled(): boolean {
        return this.enabled;
    }

    public toggle(): boolean {
        if (!this.enabled) {
            this.start();
        } else {
            this.stop();
        }
        return this.enabled;
    }

    private start() {
        if (!this.ctx) {
            const AudioCtx =
                window.AudioContext ||
                (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (!AudioCtx) return;
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = 0.0001;
            this.masterGain.connect(this.ctx.destination);
            this.transportOrigin = this.ctx.currentTime;
        }

        if (this.ctx.state === 'suspended') {
            void this.ctx.resume();
        }
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
            this.masterGain.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.28);
        }

        this.enabled = true;
        this.ensureLoadedAndNeighbors(this.desiredIdA, this.desiredIdB);
        this.syncDecks();

        if (!this.cleanupTimer) {
            this.cleanupTimer = window.setInterval(() => this.pruneSilentDecks(), 500);
        }
    }

    private stop() {
        this.enabled = false;
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
            this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.18);
        }
    }

    /** Lazy-fetch and decode the active pair first, plus adjacent neighbor stages for zero-latency scrubbing */
    private ensureLoadedAndNeighbors(idA: number, idB: number) {
        if (!this.enabled || !this.ctx) return;
        const priority = [idA, idB, idA - 1, idB + 1, idA - 2, idB + 2];
        for (const id of priority) {
            if (ALL_TRACK_IDS.includes(id)) {
                void this.loadTrack(id);
            }
        }
    }

    private loadTrack(rungId: number): Promise<void> {
        if (this.buffers.has(rungId)) return Promise.resolve();
        const existing = this.inflight.get(rungId);
        if (existing) return existing;
        if (!this.ctx) return Promise.resolve();

        const ctx = this.ctx;
        const p = fetch(trackUrlForRungId(rungId))
            .then((res) => {
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                return res.arrayBuffer();
            })
            .then((arr) => ctx.decodeAudioData(arr))
            .then((decoded) => {
                this.buffers.set(rungId, bakeSeamlessLoopBuffer(ctx, decoded));
                this.inflight.delete(rungId);
                if (this.enabled) {
                    this.syncDecks();
                }
            })
            .catch(() => {
                this.inflight.delete(rungId);
            });

        this.inflight.set(rungId, p);
        return p;
    }

    private getOrCreateDeck(rungId: number): ActiveDeck | null {
        const existing = this.activeDecks.get(rungId);
        if (existing) return existing;
        if (!this.ctx || !this.masterGain) return null;
        const buf = this.buffers.get(rungId);
        if (!buf) return null;

        const now = this.ctx.currentTime;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.connect(this.masterGain);

        const source = this.ctx.createBufferSource();
        source.buffer = buf;
        source.loop = true;
        source.loopStart = 0;
        source.loopEnd = buf.duration;
        source.connect(gain);

        // Lock playback phase to the shared 75-BPM 8-bar master clock so crossfaded tunes align beat-for-beat!
        const loopDur = Math.max(0.1, buf.duration);
        const phaseOffset = (((now - this.transportOrigin) % loopDur) + loopDur) % loopDur;
        source.start(now, phaseOffset);

        const deck: ActiveDeck = { source, gain, targetWeight: 0, zeroSince: 0 };
        this.activeDecks.set(rungId, deck);
        return deck;
    }

    /** Continuously blend Stage A's tune out and Stage B's tune in with equal-power gain curves */
    public updateBlend(idA: number, idB: number, mix: number) {
        const clampedMix = Math.max(0, Math.min(1, mix));
        this.desiredIdA = idA;
        this.desiredIdB = idB;
        this.desiredMix = clampedMix;

        if (!this.enabled || !this.ctx) return;
        this.ensureLoadedAndNeighbors(idA, idB);
        this.syncDecks();
    }

    private syncDecks() {
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const idA = this.desiredIdA;
        const idB = this.desiredIdB;
        const mix = idA === idB ? 0 : this.desiredMix;

        const hasA = this.buffers.has(idA);
        const hasB = this.buffers.has(idB);

        const weights = new Map<number, number>();
        if (idA === idB || mix <= 0.002) {
            if (hasA) weights.set(idA, 1.0);
        } else if (mix >= 0.998) {
            if (hasB) weights.set(idB, 1.0);
        } else if (hasA && hasB) {
            // Equal-power crossfade: cos^2 + sin^2 == 1 -> constant musical loudness across every transition!
            const theta = mix * Math.PI * 0.5;
            weights.set(idA, Math.cos(theta));
            weights.set(idB, Math.sin(theta));
        } else if (hasA) {
            weights.set(idA, 1.0);
        } else if (hasB) {
            weights.set(idB, 1.0);
        }

        // Ensure active decks exist for non-zero weights
        for (const [id, w] of weights.entries()) {
            if (w > 0.001) {
                this.getOrCreateDeck(id);
            }
        }

        const nowMs = performance.now();
        for (const [id, deck] of this.activeDecks.entries()) {
            const w = weights.get(id) ?? 0;
            if (Math.abs(deck.targetWeight - w) > 0.002) {
                deck.targetWeight = w;
                deck.gain.gain.cancelScheduledValues(now);
                deck.gain.gain.setTargetAtTime(Math.max(0.0001, w), now, 0.065);
            }
            if (w <= 0.001) {
                if (deck.zeroSince === 0) deck.zeroSince = nowMs;
            } else {
                deck.zeroSince = 0;
            }
        }
    }

    private pruneSilentDecks() {
        const nowMs = performance.now();
        for (const [id, deck] of this.activeDecks.entries()) {
            if (deck.targetWeight <= 0.001 && deck.zeroSince > 0 && nowMs - deck.zeroSince > 480) {
                try {
                    deck.source.stop();
                    deck.source.disconnect();
                    deck.gain.disconnect();
                } catch {
                    // ignore already-stopped source
                }
                this.activeDecks.delete(id);
            }
        }
    }

    /** Subtle D-Dorian harmonic chime when crossing a cosmic/historical Catalyst Gate */
    public playCatalystChime() {
        if (!this.enabled || !this.ctx || !this.masterGain) return;
        const now = this.ctx.currentTime;
        // D5 -> A5 fifth chime so it always harmonizes with the D-Dorian stage music!
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.32);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.045, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.85);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.9);
    }
}
