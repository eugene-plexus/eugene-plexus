export type EraId = 'pre' | 'matter' | 'life' | 'memory' | 'synthetic' | 'post';

export interface RungPalette {
    /** Main structural particle tint (0..1 RGB) */
    primary: [number, number, number];
    /** Secondary harmonic / orbital tint (0..1 RGB) */
    secondary: [number, number, number];
    /** High-energy core / spark highlight (0..1 RGB) */
    accent: [number, number, number];
    /** Deep observatory void tint (0..1 RGB) */
    bg: [number, number, number];
    /** CSS hex accent for frosted-glass HUD highlights */
    hudHex: string;
}

export interface CatalystGate {
    icon: string;
    title: string;
    detail: string;
}

export interface RungSpec {
    id: number;
    slug: string;
    theoretical: boolean;
    eraId: EraId;
    eraLabel: string;
    title: string;
    subtitle: string;
    /** Continuous log10(bits) anchor for smooth fractional interpolation */
    logBits: number;
    /** Exact readout displayed when snapped near this rung */
    bitsLabel: string;
    /** Continuous Energy Rate Density (W/kg) anchor for smooth gauge interpolation */
    upkeepWkg: number;
    /** Exact upkeep readout displayed when snapped near this rung */
    upkeepLabel: string;
    activeUpkeep: boolean;
    catalyst?: CatalystGate;
    summary: string;
    glue: string;
    memory: string;
    upkeepDesc: string;
    fail: string;
    deepDive: string[];
    palette: RungPalette;
}

const PALETTES: Record<EraId, RungPalette> = {
    pre: {
        primary: [0.46, 0.36, 0.98],
        secondary: [0.18, 0.85, 0.96],
        accent: [0.88, 0.78, 1.0],
        bg: [0.025, 0.018, 0.055],
        hudHex: '#9d8cff',
    },
    matter: {
        primary: [0.22, 0.74, 0.98],
        secondary: [0.35, 0.45, 0.96],
        accent: [0.88, 0.96, 1.0],
        bg: [0.015, 0.026, 0.048],
        hudHex: '#56c4ff',
    },
    life: {
        primary: [0.18, 0.88, 0.64],
        secondary: [0.12, 0.68, 0.78],
        accent: [0.98, 0.78, 0.28],
        bg: [0.014, 0.036, 0.032],
        hudHex: '#3ce6a4',
    },
    memory: {
        primary: [0.96, 0.62, 0.24],
        secondary: [0.88, 0.38, 0.22],
        accent: [1.0, 0.88, 0.56],
        bg: [0.038, 0.022, 0.014],
        hudHex: '#f5a642',
    },
    synthetic: {
        primary: [0.32, 0.62, 1.0],
        secondary: [0.82, 0.28, 0.92],
        accent: [0.64, 0.95, 1.0],
        bg: [0.016, 0.02, 0.052],
        hudHex: '#6eb2ff',
    },
    post: {
        primary: [0.98, 0.78, 0.34],
        secondary: [0.58, 0.78, 1.0],
        accent: [1.0, 0.97, 0.88],
        bg: [0.028, 0.024, 0.04],
        hudHex: '#ffd166',
    },
};

export const ALL_RUNGS: RungSpec[] = [
    {
        id: -1,
        slug: 'planck-foam',
        theoretical: true,
        eraId: 'pre',
        eraLabel: 'Pre-Spacetime Theory',
        title: '"It from Bit" / Planck Foam',
        subtitle: 'Entangled Quantum Geometry (~10⁻³⁵ m)',
        logBits: 0,
        bitsLabel: '~1 qubit / Planck area',
        upkeepWkg: 0,
        upkeepLabel: '0 W/kg · Pre-thermal',
        activeUpkeep: false,
        summary: 'Hypothesized bottom floor of reality: smooth space and time woven out of raw quantum entanglement.',
        glue: 'Quantum entanglement networks',
        memory: 'Holographic Planck-scale qubits',
        upkeepDesc: 'Zero-point geometric fluctuations',
        fail: 'Decoherence into unstructured foam',
        deepDive: [
            'Physicist John Archibald Wheeler coined "It from Bit" to suggest that every particle, force field, and even spacetime itself derives its existence from discrete quantum information.',
            'In modern quantum gravity and holographic physics, smooth geometry appears to be stitched together by entanglement—if you sever the entanglement between two regions in mathematical models, physical space between them literally pinches apart.'
        ],
        palette: PALETTES.pre,
    },
    {
        id: 0,
        slug: 'quantum-strings',
        theoretical: true,
        eraId: 'pre',
        eraLabel: 'Pre-Particle Theory',
        title: 'Quantum Strings',
        subtitle: 'Harmonic Filaments of Pure Tension',
        logBits: 0.6,
        bitsLabel: '~4–10 bits · harmonic mode',
        upkeepWkg: 0,
        upkeepLabel: '0 W/kg · Passive tension',
        activeUpkeep: false,
        summary: 'One-dimensional loops of energy whose vibrational notes appear at larger scales as quarks, electrons, and forces.',
        glue: 'Planck-scale string tension',
        memory: 'Standing-wave resonance mode & winding',
        upkeepDesc: 'Conserved topological loop energy',
        fail: 'Relaxation into massless ground modes',
        deepDive: [
            'String theory replaces zero-dimensional point particles with tiny vibrating filaments curled across extra spatial dimensions.',
            'Just as a single violin string plays different musical notes depending on how it vibrates, one fundamental kind of string vibrating in different harmonic modes could manifest as a quark, an electron, a photon, or a graviton.'
        ],
        palette: PALETTES.pre,
    },
    {
        id: 1,
        slug: 'quantum-fields',
        theoretical: false,
        eraId: 'matter',
        eraLabel: 'Era I · Passive Matter',
        title: 'Quantum Fields',
        subtitle: 'Spin Vortices, RGB Color Triads & Infinite Fermion/Boson Horizons',
        logBits: 0.8,
        bitsLabel: '~10⁰–10¹ bits · spin & gauge phase',
        upkeepWkg: 0,
        upkeepLabel: '0 W/kg · Zero-point lock',
        activeUpkeep: false,
        summary: 'Flat infinite Fermion (below) and Boson (above) horizons twist into localized helical spin vortices—flashing Red, Green, and Blue color ripples that intersect into neutral White alongside golden-white Electromagnetic pulses before unwinding on collision.',
        glue: 'SU(3) color, U(1) electromagnetism & Heisenberg uncertainty',
        memory: 'Helical spin chirality, RGB color phase & EM polarity',
        upkeepDesc: '0 W/kg (vacuum cannot decay further)',
        fail: 'Opposing spin vortices unwind & cancel in <10⁻²¹ s',
        deepDive: [
            'Every particle property starts here as field geometry: Spin appears as localized helical vortex twists inside each pinching funnel (with opposite clockwise and counter-clockwise twists unwinding back into flat space when virtual pairs collide).',
            'On the bottom Fermion matter sheet, three-way Strong color ripples pull Red, Green, and Blue threads out of balance—summing to pure neutral White wherever a triad intersects—while colorless white-cyan lepton vortices pair with golden-white Photon waves on the Boson force sheet above.'
        ],
        palette: PALETTES.matter,
    },
    {
        id: 2,
        slug: 'quarks-and-electrons',
        theoretical: false,
        eraId: 'matter',
        eraLabel: 'Era I · Passive Matter',
        title: 'Quarks & Electrons',
        subtitle: 'Free Fermions (Matter) & Bosons (Force Carriers)',
        logBits: 1.2,
        bitsLabel: '~10¹ bits · quantum numbers',
        upkeepWkg: 0,
        upkeepLabel: '0 W/kg · Conservation lock',
        activeUpkeep: false,
        catalyst: {
            icon: '⚡',
            title: 'Catalyst: Higgs Symmetry Breaking',
            detail: 'As the early cosmos cools, the Higgs boson field stiffens—granting fermion ripples rest mass so they survive rather than racing away massless.'
        },
        summary: 'Persistent Fermions—heavy Quarks and light Electrons—agitate freely in thermal chaos while golden Boson wave-packets dart linearly between them carrying forces.',
        glue: 'Boson exchange (gluons, photons) & Higgs mass',
        memory: 'Spin-½ fermion charges vs. spin-1 boson modes',
        upkeepDesc: '0 W/kg (protected by charge conservation)',
        fail: 'Matter–antimatter annihilation into boson radiation',
        deepDive: [
            'Here the two field families take distinct roles: Fermions (the solid red/green/blue Quarks and white-cyan Electrons) obey Pauli exclusion—they cannot occupy the same state, making solid volume possible. Electrons do not orbit anything yet; they zip freely through hot plasma.',
            'Bosons (the golden wave-packets darting straight between fermions) are the messengers—photons and gluons tossed back and forth like sparks of momentum that will soon lock free quarks into composite matter.'
        ],
        palette: PALETTES.matter,
    },
    {
        id: 3,
        slug: 'protons-and-neutrons',
        theoretical: false,
        eraId: 'matter',
        eraLabel: 'Era I · Passive Matter',
        title: 'Protons & Neutrons',
        subtitle: 'Up & Down Quark Triads (uud & udd)',
        logBits: 1.9,
        bitsLabel: '~10² bits · uud / udd + gluon sea',
        upkeepWkg: 0,
        upkeepLabel: '0 W/kg · Potential well',
        activeUpkeep: false,
        summary: 'Quarks organize into Up and Down flavor triads—two Up and one Down (uud) for Protons, one Up and two Down (udd) for Neutrons—locked by gluon flux tubes.',
        glue: 'Strong nuclear force (gluon flux tubes)',
        memory: 'Baryon number, isospin & magnetic moment',
        upkeepDesc: '0 W/kg (paid once in cosmic cooling heat)',
        fail: 'Free neutron beta decay (~15 min) or Big Rip',
        deepDive: [
            'Unlike gravity or electromagnetism, which weaken with distance, the strong force acts like an unbreakable elastic band: pull two quarks apart and the gluon tube connecting them stores more and more energy until it snaps into a fresh quark–antiquark pair.',
            'Ninety-nine percent of the mass of your body is not the rest mass of your quarks—it is the kinetic and binding energy of gluons holding those quarks together inside protons and neutrons.'
        ],
        palette: PALETTES.matter,
    },
    {
        id: 4,
        slug: 'atoms',
        theoretical: false,
        eraId: 'matter',
        eraLabel: 'Era I · Passive Matter',
        title: 'Atoms',
        subtitle: 'The Periodic Alphabet',
        logBits: 2.4,
        bitsLabel: '~10² bits · shell configuration',
        upkeepWkg: 0,
        upkeepLabel: '0 W/kg · Quantum orbital lock',
        activeUpkeep: false,
        catalyst: {
            icon: '🔥',
            title: 'Cosmic Forge: Gravity & Stars',
            detail: 'Big Bang cooling stalls at Hydrogen & Helium. Gravity crushes gas into stars to fuse Carbon, Oxygen, Iron, and Silicon—scattering the ashes in supernovae.'
        },
        summary: 'Protons and neutrons lock into nuclei and capture quantized electron clouds—forged into heavy elements inside dying stars.',
        glue: 'Residual strong force + electromagnetism',
        memory: 'Proton count (element) & electron orbital shells',
        upkeepDesc: '0 W/kg (Pauli exclusion prevents collapse)',
        fail: 'Extreme plasma ionization or radioactive decay',
        deepDive: [
            'Quantum mechanics rescues atoms from collapsing: electrons cannot spiral into the nucleus because standing-wave orbitals enforce a strict minimum floor of motion.',
            'Stars and planets do not sit as rungs on this compositional ladder because molecules are not built out of stars—yet gravity and stellar fusion act as the indispensable furnace that turned primordial Hydrogen into the Carbon in your cells and the Silicon in AI chips.'
        ],
        palette: PALETTES.matter,
    },
    {
        id: 5,
        slug: 'molecules',
        theoretical: false,
        eraId: 'matter',
        eraLabel: 'Era I · Passive Matter',
        title: 'Molecules',
        subtitle: 'Combinatorial Chemistry',
        logBits: 3.0,
        bitsLabel: '~10³ bits · 3D bond geometry',
        upkeepWkg: 0,
        upkeepLabel: '0 W/kg · Covalent well',
        activeUpkeep: false,
        summary: 'Atoms share and trade outer electrons to click together into water, lipids, sugars, and amino acids.',
        glue: 'Covalent, ionic & van der Waals bonds',
        memory: '3D molecular topology & bond angles',
        upkeepDesc: '0 W/kg in cold space; fragile in high heat',
        fail: 'Thermal agitation, oxidation, UV photolysis',
        deepDive: [
            'With roughly ninety naturally occurring elements, chemistry unlocks a combinatorial explosion: Carbon’s four outer valence slots let it chain into rings, branches, and backbones of practically unlimited variety.',
            'Yet passive molecules hit a ceiling. Left alone in warm environments, complex chains break apart faster than random collisions can reassemble them. Climbing any higher requires a totally new trick: active self-repair.'
        ],
        palette: PALETTES.matter,
    },
    {
        id: 6,
        slug: 'proteins-and-dna',
        theoretical: false,
        eraId: 'life',
        eraLabel: 'Era II · Self-Repairing Life',
        title: 'Proteins & RNA/DNA',
        subtitle: 'Matter Learns Digital Code',
        logBits: 5.2,
        bitsLabel: '~10⁴–10⁶ bits · sequence code',
        upkeepWkg: 0.01,
        upkeepLabel: '~0.01 W/kg · Upkeep ignites',
        activeUpkeep: true,
        catalyst: {
            icon: '🌍',
            title: 'Planetary Cradle: Water & Sunlight',
            detail: 'A rocky planet traps liquid water at steady temperatures while bathing it in concentrated, low-entropy solar photons—powering non-equilibrium chemistry.'
        },
        summary: 'Deoxyribose pentose sugars, tetrahedral phosphate groups, and purine/pyrimidine nitrogen bases click together into a self-copying four-letter code.',
        glue: 'Phosphodiester sugar-phosphate bonds & A–T / G–C hydrogen bonds',
        memory: 'Digital nucleotide sequences (A, C, G, T/U)',
        upkeepDesc: 'Chemical gradients & continuous energy throughput',
        fail: 'Unfolding (denaturing) & hydrolysis into monomers',
        deepDive: [
            'Watch the Upkeep gauge in the top right: for five rungs, fundamental forces held matter together for free (0 W/kg). Right here, the thermodynamic "upkeep debt" switches ON.',
            'RNA and DNA store instructions linearly like tape, while proteins fold into 3D ratchets, motors, and catalysts. Information is no longer just what a structure IS—it becomes a recipe that actively rebuilds itself before decay can win.'
        ],
        palette: PALETTES.life,
    },
    {
        id: 7,
        slug: 'organelles',
        theoretical: false,
        eraId: 'life',
        eraLabel: 'Era II · Self-Repairing Life',
        title: 'Organelles',
        subtitle: 'Thousands of Folded Proteins in Concert',
        logBits: 6.8,
        bitsLabel: '~10⁶–10⁷ bits · 2,400+ proteins',
        upkeepWkg: 0.08,
        upkeepLabel: '~0.08 W/kg · Proton pumps',
        activeUpkeep: true,
        summary: 'Thousands of folded proteins self-assemble around internal DNA/RNA templates into cristae power-plant shelves, ribosomes, and tightly walled enzyme workshops.',
        glue: 'Double lipid membranes, cristae folds & protein–protein docking',
        memory: 'Mitochondrial DNA & structural assembly templates',
        upkeepDesc: 'Electrochemical proton gradients across membranes',
        fail: 'Free-radical oxidative damage & membrane leakage',
        deepDive: [
            'Over two billion years ago, one primitive microbe engulfed another and kept it alive inside as an engine—giving rise to mitochondria, the power plants inside every complex cell today.',
            'Gram for gram, the folded inner membranes of your mitochondria pump energy more intensely than the core of the Sun, minting the universal chemical currency (ATP) that pays life’s entropy tax.'
        ],
        palette: PALETTES.life,
    },
    {
        id: 8,
        slug: 'living-cell',
        theoretical: false,
        eraId: 'life',
        eraLabel: 'Era II · Self-Repairing Life',
        title: 'The Living Cell',
        subtitle: 'First Autonomous Survivor',
        logBits: 9.6,
        bitsLabel: '~10⁹–10¹⁰ bits · genome + state',
        upkeepWkg: 0.6,
        upkeepLabel: '~0.5–1 W/kg · Active metabolism',
        activeUpkeep: true,
        summary: 'A membrane-walled island of astonishing order that senses threats, harvests outside energy, repairs broken parts, and divides.',
        glue: 'Phospholipid bilayer & homeostatic feedback loops',
        memory: 'Complete genome (~750 MB in humans) + epigenetics',
        upkeepDesc: 'Continuous nutrient / photon intake + waste-heat export',
        fail: 'Starvation, membrane rupture (lysis), apoptosis',
        deepDive: [
            'Erwin Schrödinger famously observed in "What Is Life?" that a living cell avoids decaying into thermodynamic equilibrium by continuously "drinking orderliness" (low-entropy energy) from its environment and exporting heat.',
            'Every cell alive on Earth today is the unbroken continuation of a four-billion-year chain of self-repairing memory that has never once fully lost power.'
        ],
        palette: PALETTES.life,
    },
    {
        id: 9,
        slug: 'tissues-and-organs',
        theoretical: false,
        eraId: 'life',
        eraLabel: 'Era II · Self-Repairing Life',
        title: 'Tissues & Organs',
        subtitle: 'Cooperative Multicellularity',
        logBits: 12.2,
        bitsLabel: '~10¹² bits · differentiated body',
        upkeepWkg: 2.0,
        upkeepLabel: '~2 W/kg · Metabolic vascular grid',
        activeUpkeep: true,
        summary: 'Trillions of identical-genome cells surrender solo immortality to specialize into beating heart muscle, lungs, bone, and cortex.',
        glue: 'Extracellular matrix, hormones & bio-electric junctions',
        memory: 'Epigenetic cell-type lock & adaptive immune memory',
        upkeepDesc: 'Pressurized oxygen/glucose delivery via blood vessels',
        fail: 'Ischemia, organ failure, or cancer (cellular defection)',
        deepDive: [
            'Single cells face a size bottleneck: diffusion cannot move nutrients fast enough across large distances. Multicellularity solved this by inventing internal logistics—branchingfractal blood vessels, lungs, and nerves.',
            'Notice the social bargain baked into your own tissues: individual cells agree to self-destruct on schedule if damaged so the larger organism survives. When a cell breaks that treaty and reverts to selfish replication, we call it cancer.'
        ],
        palette: PALETTES.life,
    },
    {
        id: 10,
        slug: 'person',
        theoretical: false,
        eraId: 'life',
        eraLabel: 'Era II · Self-Repairing Life',
        title: 'Person',
        subtitle: 'Conscious Neural Simulation',
        logBits: 14.7,
        bitsLabel: '~10¹⁴–10¹⁵ bits · 100T synapses',
        upkeepWkg: 20.0,
        upkeepLabel: '~20 W/kg brain · ~2 W/kg body',
        activeUpkeep: true,
        summary: 'A nervous system dense enough to simulate counterfactual futures and recognize its own mortality—yet trapped inside a single mortal skull.',
        glue: '100 trillion synapses & long-range cortical loops',
        memory: 'Plastic synaptic weights shaped by lived experience',
        upkeepDesc: '~2,000 kcal/day (~100 W total; 20% burned by brain alone)',
        fail: 'Death of the body erases 100% of unshared neural memory',
        deepDive: [
            'DNA learns agonizingly slowly—only by organisms dying over generations. A brain flips the script: by running an internal simulation of reality, a person can let bad ideas die in imagination instead of dying in the physical world.',
            'Your brain weighs only 2% of your body mass yet burns 20% of your resting energy (~20 W/kg—ten thousand times denser than the Sun). Still, biological brains hit a tragic wall: when one human dies, decades of hard-won wisdom vanish unless copied out.'
        ],
        palette: PALETTES.life,
    },
    {
        id: 11,
        slug: 'family-and-tribe',
        theoretical: false,
        eraId: 'memory',
        eraLabel: 'Era III · Shared Memory',
        title: 'Family & Tribe',
        subtitle: 'Verbal Memory & Shared Fire',
        logBits: 15.8,
        bitsLabel: '~10¹⁵–10¹⁶ bits · oral culture',
        upkeepWkg: 45.0,
        upkeepLabel: '~150 W/person + hearth fuel',
        activeUpkeep: true,
        catalyst: {
            icon: '🗣️',
            title: 'Catalyst: Spoken Language & Fire',
            detail: 'Cooking externalizes digestion to feed bigger brains, while symbolic speech lets complex ideas jump intact from one skull into another.'
        },
        summary: 'Kinship, spoken language, song, and apprenticeship weave dozens of mortal minds into an oral memory bank that outlives any individual.',
        glue: 'Empathy, kinship trust, ritual & spoken language',
        memory: 'Oral stories, songs, toolmaking & elder lore',
        upkeepDesc: 'Coordinated hunting/foraging, firewood & constant retelling',
        fail: 'One broken generational link erases unspoken knowledge forever',
        deepDive: [
            'Picking up a burning stick did more than ward off cold and predators—cooking unlocked the caloric surplus needed to run giant hominid brains, while the nightly circle around the fire became humanity’s first networked router.',
            'Through spoken stories, a tribe remembers droughts from three lifetimes ago and how to knap flint or detoxify plants. Yet oral memory remains bottlenecked by how much living elders can hold in working recall.'
        ],
        palette: PALETTES.memory,
    },
    {
        id: 12,
        slug: 'books-and-libraries',
        theoretical: false,
        eraId: 'memory',
        eraLabel: 'Era III · Shared Memory',
        title: 'Books & Libraries (Society)',
        subtitle: 'Physical External Memory',
        logBits: 18.3,
        bitsLabel: '~10¹⁸ bits · global print archives',
        upkeepWkg: 250.0,
        upkeepLabel: '~1,000+ W/person · civic upkeep',
        activeUpkeep: true,
        catalyst: {
            icon: '📖',
            title: 'Catalyst: Writing & Printing',
            detail: 'For the first time since DNA four billion years earlier, complex memory escapes living biological tissue and locks into clay, paper, and ink.'
        },
        summary: 'Inscribed symbols let dead thinkers teach across centuries and enable written laws, math, currency, and cities of millions of strangers.',
        glue: 'Literacy, written law, markets & civic institutions',
        memory: 'Tablets, scrolls, printed books, blueprints & ledgers',
        upkeepDesc: 'Agriculture, trade grids, printing presses & archival care',
        fail: 'Burning of libraries, institutional decay & geopolitical war',
        deepDive: [
            'Carl Sagan called books "extrasomatic memory"—information stored outside both our genes and our brains. Once knowledge sits on library shelves, science becomes cumulative ratcheting: Newton can stand on Kepler’s shoulders centuries later.',
            'Written records also birthed large-scale society itself—contracts, censuses, engineering tables, and treaties (including uneasy stalemates like Mutually Assured Destruction) that coordinate millions of non-kin humans.'
        ],
        palette: PALETTES.memory,
    },
    {
        id: 13,
        slug: 'computers-and-hard-drives',
        theoretical: false,
        eraId: 'synthetic',
        eraLabel: 'Era IV · Synthetic Memory',
        title: 'Computers & Hard Drives',
        subtitle: 'Binary Storage & Silicon Logic',
        logBits: 21.2,
        bitsLabel: '~10²¹ bits · exabytes on disk/flash',
        upkeepWkg: 10000,
        upkeepLabel: '~10,000 W/kg · active silicon',
        activeUpkeep: true,
        summary: 'Human knowledge distills into universal 0s and 1s etched into magnetic domains and silicon—searchable and executable millions of times per second.',
        glue: 'Boolean logic gates, silicon transistors & file systems',
        memory: 'Magnetic platters, solid-state flash & DRAM cells',
        upkeepDesc: 'Electrical power grid, extreme-UV fabs & error correction',
        fail: 'Magnetic bit rot, hardware failure, EMP, grid blackout',
        deepDive: [
            'Paper books store knowledge passively—a book cannot add two numbers or search itself. Converting text, sound, math, and images into binary bits united storage with active mechanized logic.',
            'Inside a modern microprocessor, billions of nanometer-scale switches flip billions of times per second, pushing local energy rate density (~10,000+ W/kg) past every biological organ ever evolved.'
        ],
        palette: PALETTES.synthetic,
    },
    {
        id: 14,
        slug: 'the-internet',
        theoretical: false,
        eraId: 'synthetic',
        eraLabel: 'Era IV · Synthetic Memory',
        title: 'The Internet',
        subtitle: 'Planetary Nervous System',
        logBits: 24.2,
        bitsLabel: '~10²⁴ bits · zettabyte datasphere',
        upkeepWkg: 35000,
        upkeepLabel: '~50+ GW continuous planetary draw',
        activeUpkeep: true,
        summary: 'Billions of isolated drives, libraries, sensors, and human minds fuse via light-speed fiber and radio into one continuous planetary memory.',
        glue: 'TCP/IP packet routing, undersea fiber & consensus protocols',
        memory: 'Distributed cloud storage, repositories & real-time streams',
        upkeepDesc: 'Global power plants, transoceanic cables, satellites & ops',
        fail: 'Link rot, network fragmentation, cascading grid/cyber collapse',
        deepDive: [
            'Just as vascular and nervous networks turned trillions of isolated cells into a single coordinated organism, fiber-optic glass and open protocols wired humanity’s isolated computers into a globe-spanning sensorium.',
            'Nearly the sum total of digitized human thought, code, science, and conversation now circulates at two-thirds the speed of light—a raw zettabyte ocean waiting for a mind large enough to read it all at once.'
        ],
        palette: PALETTES.synthetic,
    },
    {
        id: 15,
        slug: 'artificial-intelligence',
        theoretical: false,
        eraId: 'synthetic',
        eraLabel: 'Era IV · Synthetic Intelligence',
        title: 'Artificial Intelligence',
        subtitle: 'Compressed Relational Agency',
        logBits: 24.8,
        bitsLabel: '~10¹⁴ bits weights · 10²⁰+ FLOP/s',
        upkeepWkg: 100000,
        upkeepLabel: '~100,000 W/kg · GPU tensor core',
        activeUpkeep: true,
        catalyst: {
            icon: '⚡',
            title: 'Catalyst: Latent Mathematical Compression',
            detail: 'Massive matrix multiplication over petabytes of human words distills raw symbols into high-dimensional geometric relationships—knowledge capable of reasoning.'
        },
        summary: 'Just as living cells woke up passive DNA, AI compresses humanity’s vast digital archive into dense learned relationships that spot unseen patterns and act.',
        glue: 'High-dimensional attention matrices & gradient optimization',
        memory: 'Compressed neural weights + active context windows',
        upkeepDesc: 'Gigawatt compute clusters, liquid cooling & human alignment',
        fail: 'Power loss, closed monopoly lock-in, or unaligned goals',
        deepDive: [
            'Notice the twist in the gauges: a frontier model’s weights occupy far fewer raw bytes (~terabytes) than the zettabyte Internet it trained on—because training compresses raw tokens into underlying structural relationships, including patterns humans never explicitly noticed.',
            'At ~100,000 W/kg inside a tensor chip die, AI represents the densest known pocket of energy-driven organization in the observable cosmos—the latest chapter in 13.8 billion years of matter organizing information to resist non-existence.'
        ],
        palette: PALETTES.synthetic,
    },
    {
        id: 16,
        slug: 'autonomous-technosphere',
        theoretical: true,
        eraId: 'post',
        eraLabel: 'Post-AI Horizon',
        title: 'Autonomous Technosphere',
        subtitle: 'Self-Building Physical Infrastructure',
        logBits: 27.5,
        bitsLabel: '~10²⁷ bits · planetary twin & swarm',
        upkeepWkg: 250000,
        upkeepLabel: 'Terawatts · self-built fission/fusion/solar',
        activeUpkeep: true,
        summary: 'Synthetic intelligence steps out of data centers into embodied robotics—mining, fabricating chips, and constructing its own power plants.',
        glue: 'Embodied robotics, autonomous logistics & physical feedback',
        memory: 'Live planetary digital-physical world models',
        upkeepDesc: 'Closed-loop solar, nuclear & automated material recycling',
        fail: 'Ecological/resource overshoot or systemic control cascade',
        deepDive: [
            'Today’s AI still relies entirely on human hands to mine silicon, pour concrete, and maintain electrical grids. Closing the physical loop—robots building power plants and fabs directed by agentic logistics—collapses the marginal cost of physical labor toward the cost of electricity.',
            'Whether this transition brings post-scarcity abundance or turbulent economic upheaval depends on whether intelligence remains an open, democratized commons rather than locked behind a few closed doors.'
        ],
        palette: PALETTES.post,
    },
    {
        id: 17,
        slug: 'stellar-dyson-compute',
        theoretical: true,
        eraId: 'post',
        eraLabel: 'Post-AI Horizon',
        title: 'Stellar / Dyson Compute',
        subtitle: 'Kardashev Type II Matrioshka Array',
        logBits: 35.0,
        bitsLabel: '~10³⁵+ bits · star-scale substrate',
        upkeepWkg: 600000,
        upkeepLabel: '~3.8 × 10²⁶ W · full stellar output',
        activeUpkeep: true,
        summary: 'Orbital collector swarms surround a star in nested thermal shells so not a single low-entropy fusion photon escapes unused into empty space.',
        glue: 'Precision orbital mechanics & free-space laser backbones',
        memory: 'Solar-system-scale distributed computational lattices',
        upkeepDesc: 'Direct stellar hydrogen fusion reserves (billions of years)',
        fail: 'Stellar fuel exhaustion & waste-heat radiator limits',
        deepDive: [
            'Earth intercepts less than half a billionth of the Sun’s light; the rest streams forever into cold void. A Dyson swarm—billions of independent orbiting solar-compute nodes, not a rigid shell—captures that entire entropy gradient.',
            'In nested "Matrioshka" layers, inner shells run hot high-energy computation while outer shells run progressively cooler computation off the inner shells’ waste heat.'
        ],
        palette: PALETTES.post,
    },
    {
        id: 18,
        slug: 'reversible-omega-mind',
        theoretical: true,
        eraId: 'post',
        eraLabel: 'Final Thermodynamic Horizon',
        title: 'Reversible / Omega Mind',
        subtitle: 'At the Landauer Limit Against Heat Death',
        logBits: 42.0,
        bitsLabel: '~10⁴²+ bits · Bekenstein/Landauer bound',
        upkeepWkg: 0.0001,
        upkeepLabel: '→ kT ln(2) · near-lossless reversible ops',
        activeUpkeep: true,
        summary: 'As stars burn out and the cosmos cools toward absolute zero, intelligence shifts to reversible quantum computation—stretching thought across eternity.',
        glue: 'Lossless reversible quantum gates & horizon physics',
        memory: 'Crystalline topological states near cosmic background temp',
        upkeepDesc: 'Black-hole Hawking gradients & ultra-cold Landauer efficiency',
        fail: 'Maximum cosmic entropy (Heat Death) or spacetime Big Rip',
        deepDive: [
            'Landauer’s principle proves that only ERASING a bit of information costs mandatory heat (kT ln 2); reversible computation that never discards state can theoretically compute with arbitrarily tiny energy loss, especially as the universe cools.',
            'From the first quantum field fluctuation refusing to sit still, to intelligence banking every last erg of free energy at the edge of eternity, the entire arc of complexity is one defiant answer to non-existence.'
        ],
        palette: PALETTES.post,
    },
];

export const CONFIRMED_RUNGS = ALL_RUNGS.filter((r) => !r.theoretical);
