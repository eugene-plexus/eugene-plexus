import { HarmonicAudioEngine } from './audio';
import { ObservatoryEngine } from './engine';
import { isBrownianEnabled, setBrownianEnabled } from './materials';
import { ALL_RUNGS, CONFIRMED_RUNGS, type RungSpec } from './rungs';

function formatSuperscript(exp: number): string {
    const map: Record<string, string> = {
        '-': '⁻', '.': '·', '0': '⁰', '1': '¹', '2': '²',
        '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
    };
    const rounded = Math.abs(exp - Math.round(exp)) < 0.08
        ? String(Math.round(exp))
        : exp.toFixed(1);
    return rounded.split('').map((ch) => map[ch] ?? ch).join('');
}

export function initObservatoryApp() {
    const canvas = document.getElementById('observatory-canvas') as HTMLCanvasElement | null;
    if (!canvas) return;

    const rootEl = document.documentElement;
    const slider = document.getElementById('z-slider') as HTMLInputElement;
    const trackNodes = document.getElementById('track-nodes') as HTMLElement;
    const theoryBtn = document.getElementById('btn-theory') as HTMLButtonElement;
    const journeyBtn = document.getElementById('btn-journey') as HTMLButtonElement;
    const journeyLabel = document.getElementById('lbl-journey') as HTMLElement;
    const brownianBtn = document.getElementById('btn-brownian') as HTMLButtonElement;
    const soundBtn = document.getElementById('btn-sound') as HTMLButtonElement;
    const soundLabel = document.getElementById('lbl-sound') as HTMLElement;
    const cinemaBtn = document.getElementById('btn-cinema') as HTMLButtonElement;
    const dockToggleBtn = document.getElementById('btn-toggle-dock') as HTMLButtonElement;
    const dockToggleLbl = document.getElementById('lbl-toggle-dock') as HTMLElement;
    const zoomInBtn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
    const zoomOutBtn = document.getElementById('btn-zoom-out') as HTMLButtonElement;
    const resetCamBtn = document.getElementById('btn-reset-cam') as HTMLButtonElement;

    const eraLabelEl = document.getElementById('hud-era') as HTMLElement;
    const stepCountEl = document.getElementById('hud-step') as HTMLElement;
    const bitsValueEl = document.getElementById('hud-bits') as HTMLElement;
    const bitsBarEl = document.getElementById('bar-bits') as HTMLElement;
    const upkeepValueEl = document.getElementById('hud-upkeep') as HTMLElement;
    const upkeepBarEl = document.getElementById('bar-upkeep') as HTMLElement;

    const catalystBanner = document.getElementById('catalyst-banner') as HTMLElement;
    const catalystIcon = document.getElementById('catalyst-icon') as HTMLElement;
    const catalystTitle = document.getElementById('catalyst-title') as HTMLElement;
    const catalystDetail = document.getElementById('catalyst-detail') as HTMLElement;

    const bottomDock = document.getElementById('bottom-dock') as HTMLElement;
    const prevBtn = document.getElementById('btn-prev') as HTMLButtonElement;
    const nextBtn = document.getElementById('btn-next') as HTMLButtonElement;
    const prevLabel = document.getElementById('lbl-prev') as HTMLElement;
    const nextLabel = document.getElementById('lbl-next') as HTMLElement;

    const rungTitleEl = document.getElementById('rung-title') as HTMLElement;
    const rungSubtitleEl = document.getElementById('rung-subtitle') as HTMLElement;
    const morphStatusEl = document.getElementById('morph-status') as HTMLElement;
    const theoryBadgeEl = document.getElementById('badge-theoretical') as HTMLElement;
    const rungSummaryEl = document.getElementById('rung-summary') as HTMLElement;

    const lensGlueEl = document.getElementById('lens-glue') as HTMLElement;
    const lensMemoryEl = document.getElementById('lens-memory') as HTMLElement;
    const lensUpkeepEl = document.getElementById('lens-upkeep') as HTMLElement;
    const lensFailEl = document.getElementById('lens-fail') as HTMLElement;

    const deepDiveBtn = document.getElementById('btn-deep-dive') as HTMLButtonElement;
    const deepDiveDrawer = document.getElementById('deep-dive-drawer') as HTMLElement;
    const deepDiveClose = document.getElementById('btn-close-dive') as HTMLButtonElement;
    const deepDiveTitle = document.getElementById('dive-title') as HTMLElement;
    const deepDiveBody = document.getElementById('dive-body') as HTMLElement;
    const copyLinkBtn = document.getElementById('btn-copy-link') as HTMLButtonElement;

    let showTheoretical = false;
    let activeList: RungSpec[] = CONFIRMED_RUNGS;
    let isScrubbing = false;
    let isAutoJourney = false;
    let isCinemaMode = false;
    let isDeepDiveOpen = false;
    let lastNearestRungId: number | null = null;
    let lastCatalystRungId: number | null = null;

    const audio = new HarmonicAudioEngine();

    // Parse initial URL hash (#z=4.5 or #rung=living-cell or #theory=1)
    function parseInitialHash(): { theory: boolean; startRungId: number; fracOffset: number } {
        const hash = window.location.hash.replace(/^#/, '');
        const params = new URLSearchParams(hash);
        let theory = params.get('theory') === '1';
        let startRungId = 1;
        let fracOffset = 0;

        const slugParam = params.get('rung');
        const zParam = params.get('z');
        if (slugParam) {
            const found = ALL_RUNGS.find((r) => r.slug === slugParam || String(r.id) === slugParam);
            if (found) {
                startRungId = found.id;
                if (found.theoretical) theory = true;
            }
        } else if (zParam !== null) {
            const parsed = Number.parseFloat(zParam);
            if (!Number.isNaN(parsed)) {
                startRungId = Math.floor(parsed);
                fracOffset = parsed - startRungId;
                if (parsed < 1 || parsed > 15) theory = true;
            }
        }
        return { theory, startRungId, fracOffset };
    }

    const initHash = parseInitialHash();
    showTheoretical = initHash.theory;
    activeList = showTheoretical ? ALL_RUNGS : CONFIRMED_RUNGS;

    const engine = new ObservatoryEngine(canvas, activeList, (z) => {
        if (!isScrubbing) {
            slider.value = z.toFixed(3);
        }
        if (isAutoJourney) {
            const maxIdx = activeList.length - 1;
            const nextZ = engine.getCurrentZ() + 0.0042;
            if (nextZ >= maxIdx) {
                engine.setTargetZ(maxIdx);
                setAutoJourney(false);
            } else {
                engine.setTargetZ(nextZ);
            }
        }
        renderHUDForZ(z);
    });

    function buildTrackPips() {
        slider.min = '0';
        slider.max = String(activeList.length - 1);
        trackNodes.innerHTML = '';

        activeList.forEach((rung, idx) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'track-pip';
            if (rung.theoretical) btn.classList.add('is-theoretical');
            btn.dataset.idx = String(idx);
            btn.setAttribute('aria-label', `Jump to ${rung.title}`);
            btn.title = rung.catalyst ? `${rung.title} (${rung.catalyst.icon} ${rung.catalyst.title})` : rung.title;

            const dot = document.createElement('span');
            dot.className = 'pip-dot';
            btn.appendChild(dot);

            if (rung.catalyst) {
                const cat = document.createElement('span');
                cat.className = 'pip-catalyst';
                cat.textContent = rung.catalyst.icon;
                cat.setAttribute('aria-hidden', 'true');
                btn.appendChild(cat);
            }

            btn.addEventListener('click', () => {
                setAutoJourney(false);
                engine.setTargetZ(idx, false);
            });
            trackNodes.appendChild(btn);
        });
    }

    function setAutoJourney(active: boolean) {
        isAutoJourney = active;
        journeyBtn.setAttribute('aria-pressed', String(active));
        journeyBtn.classList.toggle('is-active', active);
        journeyLabel.textContent = active ? 'Pause' : 'Journey';
    }

    function renderDeepDive(rung: RungSpec) {
        deepDiveTitle.textContent = `${rung.title} — ${rung.subtitle}`;
        deepDiveBody.innerHTML = '';
        for (const para of rung.deepDive) {
            const p = document.createElement('p');
            p.textContent = para;
            deepDiveBody.appendChild(p);
        }
    }

    function renderHUDForZ(z: number) {
        const maxIdx = Math.max(0, activeList.length - 1);
        const clamped = Math.max(0, Math.min(maxIdx, z));
        const idxA = Math.min(maxIdx, Math.floor(clamped));
        const idxB = Math.min(maxIdx, idxA + 1);
        const mix = clamped - idxA;

        const rA = activeList[idxA];
        const rB = activeList[idxB];
        if (!rA || !rB) return;

        const nearestIdx = Math.round(clamped);
        const nearest = activeList[nearestIdx];
        const distFromSnap = Math.abs(clamped - nearestIdx);
        const isMidMorph = distFromSnap > 0.06 && idxA !== idxB;

        // Real-time equal-power stage music crossfade between Stage A and Stage B
        audio.updateBlend(rA.id, rB.id, mix);

        // Live interpolated Metrics (Log10 Bits & Watts/kg)
        const interpLogBits = rA.logBits + (rB.logBits - rA.logBits) * mix;
        const bitsPct = Math.max(2, Math.min(100, (interpLogBits / 42) * 100));
        bitsBarEl.style.width = `${bitsPct.toFixed(1)}%`;

        if (!isMidMorph) {
            bitsValueEl.textContent = nearest.bitsLabel;
        } else {
            bitsValueEl.textContent = `~10${formatSuperscript(interpLogBits)} bits (assembling…)`;
        }

        // Upkeep burn interpolation (log-scaled above 0.005 W/kg so 0.01 -> 100,000 W/kg fills smoothly)
        const anyActive = rA.activeUpkeep || (rB.activeUpkeep && mix > 0.15);
        let upkeepPct = 0;
        if (anyActive) {
            const logA = rA.upkeepWkg > 0 ? Math.log10(rA.upkeepWkg) : -3;
            const logB = rB.upkeepWkg > 0 ? Math.log10(rB.upkeepWkg) : -3;
            const interpLogW = logA + (logB - logA) * mix;
            // Map [-3 .. +5.8] -> [6% .. 100%]
            upkeepPct = Math.max(6, Math.min(100, ((interpLogW + 3) / 8.8) * 100));
            if (!isMidMorph) {
                upkeepValueEl.textContent = nearest.upkeepLabel;
            } else {
                const wVal = Math.pow(10, interpLogW);
                const formatted = wVal >= 100 ? `${Math.round(wVal).toLocaleString()} W/kg` : `${wVal.toFixed(2)} W/kg`;
                upkeepValueEl.textContent = `~${formatted} · Active burn`;
            }
        } else {
            upkeepPct = 0;
            upkeepValueEl.textContent = nearest.upkeepLabel;
        }
        upkeepBarEl.style.width = `${upkeepPct.toFixed(1)}%`;
        upkeepValueEl.classList.toggle('is-ignited', anyActive);
        upkeepBarEl.classList.toggle('is-ignited', anyActive);

        // Mid-Assembly status pill (great for pausing mid-transition at e.g. z = 2.50!)
        if (isMidMorph) {
            const pct = Math.round(mix * 100);
            morphStatusEl.textContent = `Mid-Assembly (${pct}%): ${rA.title} → ${rB.title}`;
            morphStatusEl.hidden = false;
        } else {
            morphStatusEl.hidden = true;
        }

        // Update active pip highlight along track
        const pips = trackNodes.querySelectorAll<HTMLElement>('.track-pip');
        pips.forEach((pip, idx) => {
            pip.classList.toggle('is-active', idx === nearestIdx);
        });

        // Only update text cards when nearest rung changes
        if (lastNearestRungId !== nearest.id) {
            lastNearestRungId = nearest.id;
            rootEl.style.setProperty('--era-accent', nearest.palette.hudHex);

            eraLabelEl.textContent = nearest.eraLabel;
            if (nearest.theoretical) {
                stepCountEl.textContent = nearest.id < 1 ? `Horizon ${nearest.id}` : `Horizon +${nearest.id - 15}`;
            } else {
                stepCountEl.textContent = `Layer ${nearest.id} of 15`;
            }

            rungTitleEl.textContent = nearest.title;
            rungSubtitleEl.textContent = nearest.subtitle;
            theoryBadgeEl.hidden = !nearest.theoretical;
            rungSummaryEl.textContent = nearest.summary;

            lensGlueEl.textContent = nearest.glue;
            lensMemoryEl.textContent = nearest.memory;
            lensUpkeepEl.textContent = nearest.upkeepDesc;
            lensFailEl.textContent = nearest.fail;

            const prevRung = nearestIdx > 0 ? activeList[nearestIdx - 1] : null;
            const nextRung = nearestIdx < maxIdx ? activeList[nearestIdx + 1] : null;

            const prevText = prevRung ? `Made of: ${prevRung.title}` : 'Bottom of Track';
            const nextText = nextRung ? `Builds: ${nextRung.title}` : 'Top of Track';

            prevBtn.disabled = !prevRung;
            prevBtn.setAttribute('aria-label', prevText);
            prevBtn.title = prevText;
            prevLabel.textContent = prevText;

            nextBtn.disabled = !nextRung;
            nextBtn.setAttribute('aria-label', nextText);
            nextBtn.title = nextText;
            nextLabel.textContent = nextText;

            if (nearest.catalyst) {
                catalystIcon.textContent = nearest.catalyst.icon;
                catalystTitle.textContent = nearest.catalyst.title;
                catalystDetail.textContent = nearest.catalyst.detail;
                catalystBanner.hidden = false;
                if (lastCatalystRungId !== nearest.id) {
                    lastCatalystRungId = nearest.id;
                    engine.triggerCatalystPulse(nearest.palette.hudHex);
                    audio.playCatalystChime();
                }
            } else {
                catalystBanner.hidden = true;
                lastCatalystRungId = null;
            }

            if (isDeepDiveOpen) {
                renderDeepDive(nearest);
            }
        }
    }

    // Initialize starting index from URL hash and react to dynamic hash changes
    function applyHashState(immediate: boolean) {
        const parsed = parseInitialHash();
        if (parsed.theory !== showTheoretical) {
            showTheoretical = parsed.theory;
            activeList = showTheoretical ? ALL_RUNGS : CONFIRMED_RUNGS;
            theoryBtn.setAttribute('aria-pressed', String(showTheoretical));
            theoryBtn.classList.toggle('is-active', showTheoretical);
            buildTrackPips();
        }
        const targetIdx = Math.max(
            0,
            activeList.findIndex((r) => r.id === parsed.startRungId),
        );
        const targetZ = targetIdx + parsed.fracOffset;
        lastNearestRungId = null;
        if (immediate) {
            engine.setRungList(activeList, targetZ);
            slider.value = targetZ.toFixed(3);
            renderHUDForZ(targetZ);
        } else {
            engine.setRungList(activeList, targetZ);
            slider.value = targetZ.toFixed(3);
            renderHUDForZ(targetZ);
        }
    }

    buildTrackPips();
    applyHashState(true);
    window.addEventListener('hashchange', () => {
        setAutoJourney(false);
        applyHashState(true);
    });
    engine.start();

    // Slider interactions: continuous 0.01 precision scrubbing!
    slider.addEventListener('pointerdown', () => {
        isScrubbing = true;
        setAutoJourney(false);
    });
    slider.addEventListener('input', () => {
        setAutoJourney(false);
        const val = Number.parseFloat(slider.value);
        engine.setTargetZ(val, true);
    });
    const finishScrub = () => {
        if (!isScrubbing) return;
        isScrubbing = false;
        // Soft magnetic snap ONLY if released very close (±0.08) to an integer rung,
        // allowing intentional mid-morph freeze-frames anywhere else!
        const val = Number.parseFloat(slider.value);
        const nearest = Math.round(val);
        if (Math.abs(val - nearest) <= 0.08) {
            engine.setTargetZ(nearest, false);
        }
    };
    window.addEventListener('pointerup', finishScrub);
    slider.addEventListener('change', finishScrub);

    // Mouse wheel: Ctrl/Shift+Wheel zooms camera distance; plain Wheel scrubs stages
    const WHEEL_SUBSTEPS = 5; // 5 clean sub-steps per stage (0.00, 0.20, 0.40, 0.60, 0.80, 1.00)
    let trackpadSnapTimer = 0;

    window.addEventListener(
        'wheel',
        (e: WheelEvent) => {
            if (isDeepDiveOpen && deepDiveDrawer.contains(e.target as Node)) return;
            e.preventDefault();
            if (e.ctrlKey || e.metaKey || e.shiftKey) {
                engine.adjustZoom(e.deltaY > 0 ? 1.09 : 0.92);
                return;
            }
            if (e.deltaY === 0) return;
            setAutoJourney(false);

            const maxIdx = activeList.length - 1;
            const curTarget = engine.getTargetZ();

            // Discrete mouse wheel detent: step on an exact 1/5-stage (0.20) quantized lattice
            // so every 5th notch lands dead-on each finished stage (0.00, 1.00, 2.00, ..., 14.00)!
            const isDiscreteWheel = e.deltaMode !== 0 || Math.abs(e.deltaY) >= 40;
            if (isDiscreteWheel) {
                if (trackpadSnapTimer) {
                    window.clearTimeout(trackpadSnapTimer);
                    trackpadSnapTimer = 0;
                }
                const ticks = curTarget * WHEEL_SUBSTEPS;
                const nextTick = e.deltaY > 0
                    ? Math.floor(ticks + 0.001) + 1
                    : Math.ceil(ticks - 0.001) - 1;
                const next = Math.max(0, Math.min(maxIdx, nextTick / WHEEL_SUBSTEPS));
                engine.setTargetZ(next, false);
                return;
            }

            // Smooth trackpad gesture: continuous scrubbing + gentle magnetic snap when pausing near a finished stage
            const next = Math.max(0, Math.min(maxIdx, curTarget + e.deltaY * 0.002));
            engine.setTargetZ(next, false);
            if (trackpadSnapTimer) window.clearTimeout(trackpadSnapTimer);
            trackpadSnapTimer = window.setTimeout(() => {
                trackpadSnapTimer = 0;
                const settled = engine.getTargetZ();
                const nearest = Math.round(settled);
                if (Math.abs(settled - nearest) <= 0.09) {
                    engine.setTargetZ(nearest, false);
                }
            }, 140);
        },
        { passive: false },
    );

    prevBtn.addEventListener('click', () => {
        setAutoJourney(false);
        const cur = Math.round(engine.getTargetZ());
        engine.setTargetZ(Math.max(0, cur - 1), false);
    });

    nextBtn.addEventListener('click', () => {
        setAutoJourney(false);
        const cur = Math.round(engine.getTargetZ());
        engine.setTargetZ(Math.min(activeList.length - 1, cur + 1), false);
    });

    theoryBtn.addEventListener('click', () => {
        const curIdx = Math.min(activeList.length - 1, Math.floor(engine.getCurrentZ()));
        const frac = engine.getCurrentZ() - curIdx;
        const curRungId = activeList[curIdx]?.id ?? 1;

        showTheoretical = !showTheoretical;
        activeList = showTheoretical ? ALL_RUNGS : CONFIRMED_RUNGS;
        theoryBtn.setAttribute('aria-pressed', String(showTheoretical));
        theoryBtn.classList.toggle('is-active', showTheoretical);

        let mappedIdx = activeList.findIndex((r) => r.id === curRungId);
        if (mappedIdx < 0) {
            mappedIdx = curRungId < 1 ? 0 : activeList.length - 1;
        }
        lastNearestRungId = null;
        buildTrackPips();
        engine.setRungList(activeList, mappedIdx + (mappedIdx < activeList.length - 1 ? frac : 0));
        renderHUDForZ(engine.getCurrentZ());
    });

    journeyBtn.addEventListener('click', () => {
        if (!isAutoJourney && engine.getCurrentZ() >= activeList.length - 1.05) {
            engine.setTargetZ(0, true);
        }
        setAutoJourney(!isAutoJourney);
    });

    function toggleBrownianMotion() {
        const next = !isBrownianEnabled();
        setBrownianEnabled(next);
        brownianBtn.setAttribute('aria-pressed', String(next));
        brownianBtn.classList.toggle('is-active', next);
        engine.markDirty();
    }

    brownianBtn.addEventListener('click', toggleBrownianMotion);

    function toggleMusic() {
        const on = audio.toggle();
        soundBtn.setAttribute('aria-pressed', String(on));
        soundBtn.classList.toggle('is-active', on);
        soundLabel.textContent = on ? 'Music On' : 'Music';
    }

    soundBtn.addEventListener('click', toggleMusic);

    function toggleCinemaMode() {
        isCinemaMode = !isCinemaMode;
        cinemaBtn.setAttribute('aria-pressed', String(isCinemaMode));
        cinemaBtn.classList.toggle('is-active', isCinemaMode);
        dockToggleBtn.setAttribute('aria-expanded', String(!isCinemaMode));
        dockToggleLbl.textContent = isCinemaMode ? '▴ Show Card' : '▾ Hide Card';
        bottomDock.classList.toggle('is-cinema', isCinemaMode);
        catalystBanner.classList.toggle('is-cinema-hidden', isCinemaMode);
        engine.setCardHidden(isCinemaMode);
    }

    cinemaBtn.addEventListener('click', toggleCinemaMode);
    dockToggleBtn.addEventListener('click', toggleCinemaMode);
    zoomInBtn.addEventListener('click', () => engine.adjustZoom(0.84));
    zoomOutBtn.addEventListener('click', () => engine.adjustZoom(1.19));
    resetCamBtn.addEventListener('click', () => engine.resetView());

    deepDiveBtn.addEventListener('click', () => {
        isDeepDiveOpen = !isDeepDiveOpen;
        deepDiveDrawer.hidden = !isDeepDiveOpen;
        deepDiveBtn.setAttribute('aria-expanded', String(isDeepDiveOpen));
        if (isDeepDiveOpen) {
            const nearest = activeList[Math.round(engine.getCurrentZ())];
            if (nearest) renderDeepDive(nearest);
        }
    });

    deepDiveClose.addEventListener('click', () => {
        isDeepDiveOpen = false;
        deepDiveDrawer.hidden = true;
        deepDiveBtn.setAttribute('aria-expanded', 'false');
    });

    copyLinkBtn.addEventListener('click', () => {
        const z = engine.getCurrentZ();
        const nearest = activeList[Math.round(z)];
        const isExact = Math.abs(z - Math.round(z)) < 0.06;
        const hash = isExact && nearest
            ? `#rung=${nearest.slug}${showTheoretical ? '&theory=1' : ''}`
            : `#z=${( (activeList[Math.floor(z)]?.id ?? 1) + (z - Math.floor(z)) ).toFixed(2)}${showTheoretical ? '&theory=1' : ''}`;
        const url = `${window.location.origin}${window.location.pathname}${hash}`;
        window.history.replaceState(null, '', hash);
        void navigator.clipboard?.writeText(url);
        copyLinkBtn.textContent = 'Copied URL!';
        setTimeout(() => {
            copyLinkBtn.textContent = 'Copy link to this layer';
        }, 1600);
    });

    // Keyboard shortcuts
    window.addEventListener('keydown', (e: KeyboardEvent) => {
        if (e.target === slider && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
            e.preventDefault();
        }
        if (e.key === 'ArrowRight') {
            setAutoJourney(false);
            engine.setTargetZ(Math.min(activeList.length - 1, Math.round(engine.getCurrentZ()) + 1), false);
        } else if (e.key === 'ArrowLeft') {
            setAutoJourney(false);
            engine.setTargetZ(Math.max(0, Math.round(engine.getCurrentZ()) - 1), false);
        } else if (e.key === ' ' && (e.target === document.body || e.target === canvas)) {
            e.preventDefault();
            setAutoJourney(!isAutoJourney);
        } else if (e.key === 'Escape' && isDeepDiveOpen) {
            isDeepDiveOpen = false;
            deepDiveDrawer.hidden = true;
            deepDiveBtn.setAttribute('aria-expanded', 'false');
        } else if ((e.key === 'h' || e.key === 'H') && e.target === document.body) {
            toggleCinemaMode();
        } else if ((e.key === 'b' || e.key === 'B') && e.target === document.body) {
            toggleBrownianMotion();
        } else if ((e.key === 'm' || e.key === 'M') && e.target === document.body) {
            toggleMusic();
        }
    });

    window.addEventListener('resize', () => engine.resize());
}
