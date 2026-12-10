/**
 * Zero-asset procedural Web Audio harmonic synthesizer.
 * Evolves musical intervals, filter warmth, and metabolic pulse continuously
 * along the emergence coordinate `z` — off by default until toggled by the user.
 */
export class HarmonicAudioEngine {
    private ctx: AudioContext | null = null;
    private masterGain: GainNode | null = null;
    private filter: BiquadFilterNode | null = null;
    private oscs: OscillatorNode[] = [];
    private oscGains: GainNode[] = [];
    private enabled = false;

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
            const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (!AudioCtx) return;
            this.ctx = new AudioCtx();
            this.masterGain = this.ctx.createGain();
            this.masterGain.gain.value = 0.0001;

            this.filter = this.ctx.createBiquadFilter();
            this.filter.type = 'lowpass';
            this.filter.frequency.value = 340;
            this.filter.Q.value = 1.4;

            this.filter.connect(this.masterGain);
            this.masterGain.connect(this.ctx.destination);

            const types: OscillatorType[] = ['sine', 'triangle', 'sine', 'sine'];
            const baseFreqs = [55, 82.5, 165, 247.5];
            types.forEach((type, idx) => {
                if (!this.ctx || !this.filter) return;
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = type;
                osc.frequency.value = baseFreqs[idx];
                g.gain.value = idx === 0 ? 0.36 : 0.16;
                osc.connect(g);
                g.connect(this.filter);
                osc.start();
                this.oscs.push(osc);
                this.oscGains.push(g);
            });
        }

        if (this.ctx.state === 'suspended') {
            void this.ctx.resume();
        }
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
            this.masterGain.gain.setTargetAtTime(0.085, this.ctx.currentTime, 0.35);
        }
        this.enabled = true;
    }

    private stop() {
        if (this.masterGain && this.ctx) {
            this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
            this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.2);
        }
        this.enabled = false;
    }

    /** Continuously sculpt harmonic voicing & brightness based on rung id (-1..18) */
    public updateForRungId(continuousRungId: number) {
        if (!this.enabled || !this.ctx || !this.filter || this.oscs.length < 4) return;
        const now = this.ctx.currentTime;
        // Normalize -1..18 -> 0..1
        const u = Math.max(0, Math.min(1, (continuousRungId + 1) / 19));

        // Root climbs gently from deep cosmic A1 (55 Hz) to luminous D2/E2/A2 voicing
        const root = 55 * Math.pow(2, u * 1.0);
        const freqs = [
            root,
            root * 1.5,                    // Perfect fifth (force binding)
            root * (continuousRungId >= 6 ? 2.25 : 2.0), // Major 9th warmth awakens at Life
            root * (continuousRungId >= 13 ? 3.0 : 2.5), // Crystalline harmonic at Synthetic Mind
        ];

        for (let i = 0; i < 4; i++) {
            this.oscs[i].frequency.setTargetAtTime(freqs[i], now, 0.12);
        }
        // Filter opens up as energy rate density & organization climb
        const cutoff = 220 + Math.pow(u, 1.6) * 1650;
        this.filter.frequency.setTargetAtTime(cutoff, now, 0.15);
    }

    /** Gentle crystalline chime when crossing a Catalyst Gate */
    public playCatalystChime() {
        if (!this.enabled || !this.ctx || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.exponentialRampToValueAtTime(880, now + 0.35);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.06, now + 0.04);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.95);
    }
}
