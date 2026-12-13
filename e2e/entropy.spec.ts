import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import process from 'node:process';

test('/entropy stays unlinked from public indexes and renders cleanly at every viewport', async ({ page, request }, testInfo) => {
    const shotDir = process.env.ENTROPY_SHOT_DIR;
    const captureDesktopShot = async (name: string) => {
        if (shotDir && testInfo.project.name === 'desktop') {
            await page.waitForTimeout(120);
            await page.screenshot({ path: `${shotDir}/${name}.png` });
        }
    };
    const failedRequests: string[] = [];
    const pageErrors: string[] = [];
    page.on('requestfailed', (req) => failedRequests.push(req.url()));
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
        if (msg.type() === 'error' && /THREE\.WebGLProgram|Shader Error/i.test(msg.text())) {
            pageErrors.push(msg.text());
        }
    });
    page.on('response', (res) => {
        if (res.status() >= 400) failedRequests.push(`${res.status()} ${res.url()}`);
    });

    // Unlisted from sitemap.xml and llms.txt
    const sitemap = await (await request.get('/sitemap.xml')).text();
    expect(sitemap).not.toContain('/entropy');
    const llms = await (await request.get('/llms.txt')).text();
    expect(llms).not.toContain('/entropy');

    await page.goto('/entropy');
    await page.evaluate(() => document.fonts.ready);

    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Scale of Organization');
    await expect(page.locator('#rung-title')).toHaveText('Quantum Fields');
    await captureDesktopShot('s01-fields');

    // Verify exact horizontal alignment between slider thumb stops and track-pip dots across the entire bar
    const pipAlignmentDelta = await page.evaluate(() => {
        const sliderEl = document.getElementById('z-slider')!;
        const sRect = sliderEl.getBoundingClientRect();
        const dots = Array.from(document.querySelectorAll<HTMLElement>('.track-pip .pip-dot'));
        const thumbRadius = 10; // 20px slider thumb
        return dots.reduce((maxErr, dot, idx) => {
            const dRect = dot.getBoundingClientRect();
            const dotCenterX = dRect.left + dRect.width / 2;
            const expectedThumbCenterX = sRect.left + thumbRadius + (idx / (dots.length - 1)) * (sRect.width - thumbRadius * 2);
            return Math.max(maxErr, Math.abs(dotCenterX - expectedThumbCenterX));
        }, 0);
    });
    expect(pipAlignmentDelta).toBeLessThanOrEqual(1.5);

    // Verify 5 discrete mouse-wheel notches land dead-on finished Stage 2 (z = 1.000, not mid-assembly)
    for (let click = 0; click < 5; click++) {
        await page.mouse.wheel(0, 100);
    }
    await expect.poll(async () => Number.parseFloat(await page.locator('#z-slider').inputValue())).toBeCloseTo(1.0, 2);
    await expect(page.locator('#morph-status')).toBeHidden();
    await expect(page.locator('#rung-title')).toHaveText('Quarks & Electrons');

    // Mid-transition z = 0.50 -> Quantum Fields to Quarks & Electrons (steady fields, no v1 background aura)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '0.50';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await captureDesktopShot('m00-fields-to-quarks');

    // Step 2: Quarks & Electrons (index 1)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '1';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('Quarks & Electrons');
    await captureDesktopShot('s02-quarks');

    // Step 3: Protons & Neutrons (index 2)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '2';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('Protons & Neutrons');
    await captureDesktopShot('s03-protons');
    await expect(page.locator('#hud-upkeep')).toContainText('0 W/kg');
    await expect(page.locator('.track-pip')).toHaveCount(15);

    // Self-hosted assets only (no external CDNs) and no horizontal overflow
    const resources = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).origin));
    expect(resources.every((origin) => origin === new URL(page.url()).origin)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    // Continuous fractional scrubbing (pausing mid-transition at z = 2.55 -> 12 separated quark-filled Protons/Neutrons binding into Atom nucleus)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '2.55';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#morph-status')).toBeVisible();
    await expect(page.locator('#morph-status')).toContainText('Mid-Assembly (55%): Protons & Neutrons → Atoms');
    await captureDesktopShot('m01-proton-into-atom');

    // Mid-transition z = 3.55 -> 15 full Atoms morphing shared covalent electron clouds into Molecule
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '3.55';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await captureDesktopShot('m02-atom-into-molecule');

    // Mid-transition z = 4.55 -> 38 full multi-atom Molecules swarming & docking into DNA Double Helix
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '4.55';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await captureDesktopShot('m02b-molecules-into-dna');

    // Mid-transition z = 5.55 -> DNA helix shrinking into mtDNA nucleoid as 2,400 folded proteins assemble the Organelle
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '5.55';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await captureDesktopShot('m02c-dna-into-organelle');

    // Mid-transition z = 6.62 -> Organelle slotting into Mitochondrion #0 of Living Cell
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '6.62';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await captureDesktopShot('m03-organelle-into-cell');

    // Mid-transition z = 7.62 -> Living Cell slotting into Cell (1, 0) of Organ Tissue
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '7.62';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await captureDesktopShot('m04-cell-into-tissue');

    // Scrub to Atoms (index 3 -> Rung 4) and verify Cosmic Forge catalyst + passive upkeep
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '3';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('Atoms');
    await expect(page.locator('#catalyst-banner')).toBeVisible();
    await expect(page.locator('#catalyst-title')).toContainText('Gravity & Stars');
    await captureDesktopShot('s04-atoms');

    // Step 5: Molecules (index 4)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '4';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('Molecules');
    await captureDesktopShot('s05-molecules');

    // Scrub to Proteins & RNA/DNA (index 5 -> Rung 6) where Upkeep ignites
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '5';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('Proteins & RNA/DNA');
    await expect(page.locator('#hud-upkeep')).toHaveClass(/is-ignited/);
    await captureDesktopShot('s06-dna');

    // Step 7: Organelles (index 6)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '6';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('Organelles');
    await captureDesktopShot('s06b-organelles');

    // Verify Hide Card toggle, Brownian motion toggle, camera zoom buttons, and self-hosted stage music tracks
    await expect(page.locator('#btn-brownian')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#btn-brownian').click();
    await expect(page.locator('#btn-brownian')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#btn-brownian').click();
    await expect(page.locator('#btn-brownian')).toHaveAttribute('aria-pressed', 'true');

    const musicTrackRes = await request.head('/entropy/music/rung-01.mp3');
    expect(musicTrackRes.status()).toBe(200);

    await page.locator('#btn-toggle-dock').click();
    await expect(page.locator('#story-panel')).toBeHidden();
    await page.locator('#btn-zoom-out').click();
    await page.locator('#btn-reset-cam').click();
    await page.locator('#btn-toggle-dock').click();
    await expect(page.locator('#story-panel')).toBeVisible();

    if (shotDir && testInfo.project.name === 'desktop') {
        for (const [idxVal, shotName] of [
            ['9', 's07b-brain'],
            ['10', 's07c-tribe'],
            ['11', 's07d-library'],
            ['12', 's07e-hdd'],
        ] as const) {
            await page.locator('#z-slider').evaluate((el: HTMLInputElement, v: string) => {
                el.value = v;
                el.dispatchEvent(new Event('input', { bubbles: true }));
            }, idxVal);
            await captureDesktopShot(shotName);
        }
    }

    // Step 14: The Internet (index 13)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '13';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('The Internet');
    await captureDesktopShot('s08-earth');

    // Scrub to Artificial Intelligence (index 14 -> Rung 15)
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '14';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toHaveText('Artificial Intelligence');
    await expect(page.locator('#hud-upkeep')).toContainText('100,000 W/kg');
    await captureDesktopShot('s09-ai');

    // Toggle + Theoretical Horizons -> expands track from 15 to 20 layers
    await page.locator('#btn-theory').click();
    await expect(page.locator('.track-pip')).toHaveCount(20);
    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '0';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toContainText('Planck Foam');
    await expect(page.locator('#badge-theoretical')).toBeVisible();

    await page.locator('#z-slider').evaluate((el: HTMLInputElement) => {
        el.value = '19';
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await expect(page.locator('#rung-title')).toContainText('Reversible / Omega Mind');

    // Open and close Deep Dive drawer
    await page.locator('#btn-deep-dive').click();
    await expect(page.locator('#deep-dive-drawer')).toBeVisible();
    await expect(page.locator('#dive-body')).toContainText('Landauer');
    await page.locator('#btn-close-dive').click();
    await expect(page.locator('#deep-dive-drawer')).toBeHidden();

    // Deep-link hash loading (#rung=living-cell)
    await page.goto('/entropy#rung=living-cell');
    await expect(page.locator('#rung-title')).toHaveText('The Living Cell');
    await captureDesktopShot('s07-cell');

    const accessibility = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(accessibility.violations).toEqual([]);
    expect(failedRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
});
