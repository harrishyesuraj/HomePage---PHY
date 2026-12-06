import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const OUT_DIR = path.resolve(process.cwd(), 'public/wallpapers/presets');
const WIDTHS = [1280, 1920, 2560];

function seededStars(seed, count, w = 2560, h = 1440) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = (rand() * w).toFixed(1);
    const y = (rand() * h * 0.78).toFixed(1);
    const r = (0.7 + rand() * 2.1).toFixed(2);
    const o = (0.18 + rand() * 0.72).toFixed(2);
    out += `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffffff" opacity="${o}"/>`;
  }
  return out;
}

function skylineBuildings(seed, baseY, color, opacity, count, maxH) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  let out = '';
  const step = 2560 / count;
  for (let i = 0; i < count; i++) {
    const bw = step * (0.65 + rand() * 0.65);
    const bh = maxH * (0.28 + rand() * 0.72);
    const x = i * step - bw * 0.1;
    const y = baseY - bh;
    out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${(bh + 240).toFixed(1)}" fill="${color}" opacity="${opacity}"/>`;
  }
  return out;
}

const PRESETS = [
  {
    id: 'obsidian-ridge',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#050811"/>
          <stop offset="52%" stop-color="#0d1629"/>
          <stop offset="100%" stop-color="#172542"/>
        </linearGradient>
        <radialGradient id="glow" cx="50%" cy="46%" r="48%">
          <stop offset="0%" stop-color="#6366f1" stop-opacity="0.34"/>
          <stop offset="55%" stop-color="#38bdf8" stop-opacity="0.1"/>
          <stop offset="100%" stop-color="#050811" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#sky)"/>
      <rect width="2560" height="1440" fill="url(#glow)"/>
      ${seededStars(101, 90)}
      <path d="M0 980 Q320 820 680 910 T1420 840 T2080 920 T2560 850 L2560 1440 L0 1440 Z" fill="#0d1526" opacity="0.88"/>
      <path d="M0 1080 Q440 930 880 1030 T1720 960 T2560 1040 L2560 1440 L0 1440 Z" fill="#090f1d" opacity="0.95"/>
      <path d="M0 1200 Q520 1070 1140 1180 T2200 1120 L2560 1170 L2560 1440 L0 1440 Z" fill="#050810"/>
    </svg>`,
  },
  {
    id: 'velvet-eclipse',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <radialGradient id="bg" cx="50%" cy="45%" r="72%">
          <stop offset="0%" stop-color="#1d1330"/>
          <stop offset="55%" stop-color="#0d0a16"/>
          <stop offset="100%" stop-color="#050409"/>
        </radialGradient>
        <radialGradient id="corona" cx="50%" cy="44%" r="28%">
          <stop offset="52%" stop-color="#a78bfa" stop-opacity="0.58"/>
          <stop offset="64%" stop-color="#c084fc" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#050409" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#bg)"/>
      ${seededStars(202, 70)}
      <circle cx="1280" cy="630" r="460" fill="url(#corona)"/>
      <circle cx="1280" cy="630" r="245" fill="none" stroke="#e9d5ff" stroke-width="5" opacity="0.55"/>
      <circle cx="1280" cy="630" r="242" fill="#07050c"/>
      <ellipse cx="1280" cy="1380" rx="1400" ry="260" fill="#120c20" opacity="0.65"/>
    </svg>`,
  },
  {
    id: 'alpine-twilight',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#041217"/>
          <stop offset="48%" stop-color="#0b2c32"/>
          <stop offset="78%" stop-color="#195252"/>
          <stop offset="100%" stop-color="#061417"/>
        </linearGradient>
        <radialGradient id="mist" cx="62%" cy="54%" r="48%">
          <stop offset="0%" stop-color="#34d399" stop-opacity="0.28"/>
          <stop offset="65%" stop-color="#0d9488" stop-opacity="0.08"/>
          <stop offset="100%" stop-color="#041217" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#sky)"/>
      <rect width="2560" height="1440" fill="url(#mist)"/>
      ${seededStars(303, 55)}
      <path d="M0 870 L280 710 L560 830 L940 620 L1320 790 L1690 590 L2120 780 L2560 660 L2560 1440 L0 1440 Z" fill="#0e3336" opacity="0.72"/>
      <path d="M0 990 L380 860 L740 960 L1180 780 L1580 940 L1990 810 L2560 950 L2560 1440 L0 1440 Z" fill="#092427" opacity="0.88"/>
      <path d="M0 1130 Q520 1010 1040 1120 T2020 1070 L2560 1130 L2560 1440 L0 1440 Z" fill="#051619"/>
      <ellipse cx="1280" cy="1080" rx="1400" ry="70" fill="#a7f3d0" opacity="0.07"/>
    </svg>`,
  },
  {
    id: 'coastal-mist',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#d9e7e8"/>
          <stop offset="48%" stop-color="#e9f0ef"/>
          <stop offset="76%" stop-color="#c9dbdd"/>
          <stop offset="100%" stop-color="#8eabaf"/>
        </linearGradient>
        <radialGradient id="sun" cx="68%" cy="28%" r="36%">
          <stop offset="0%" stop-color="#fffbeb" stop-opacity="0.95"/>
          <stop offset="55%" stop-color="#e0f2fe" stop-opacity="0.4"/>
          <stop offset="100%" stop-color="#d9e7e8" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#sky)"/>
      <rect width="2560" height="1440" fill="url(#sun)"/>
      <path d="M0 900 Q540 780 1080 870 T2160 820 L2560 860 L2560 1440 L0 1440 Z" fill="#b4cbce" opacity="0.72"/>
      <path d="M0 1030 Q620 960 1280 1020 T2560 980 L2560 1440 L0 1440 Z" fill="#99b6ba" opacity="0.82"/>
      <path d="M0 1180 Q740 1130 1480 1190 T2560 1150 L2560 1440 L0 1440 Z" fill="#7c9ea3"/>
    </svg>`,
  },
  {
    id: 'nebula-drift',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <radialGradient id="n1" cx="28%" cy="34%" r="55%">
          <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.48"/>
          <stop offset="55%" stop-color="#1d4ed8" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#03050c" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="n2" cx="74%" cy="58%" r="52%">
          <stop offset="0%" stop-color="#9333ea" stop-opacity="0.46"/>
          <stop offset="52%" stop-color="#ec4899" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#03050c" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="n3" cx="52%" cy="46%" r="36%">
          <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#03050c" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="#03050c"/>
      <rect width="2560" height="1440" fill="url(#n1)"/>
      <rect width="2560" height="1440" fill="url(#n2)"/>
      <rect width="2560" height="1440" fill="url(#n3)"/>
      ${seededStars(505, 190, 2560, 1440)}
    </svg>`,
  },
  {
    id: 'solar-horizon',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <radialGradient id="sun" cx="50%" cy="108%" r="72%">
          <stop offset="32%" stop-color="#fbbf24" stop-opacity="0.88"/>
          <stop offset="44%" stop-color="#f97316" stop-opacity="0.48"/>
          <stop offset="60%" stop-color="#7c2d12" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#040509" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="#040509"/>
      ${seededStars(606, 130)}
      <rect width="2560" height="1440" fill="url(#sun)"/>
      <ellipse cx="1280" cy="2120" rx="2200" ry="1050" fill="#07080d" stroke="#fde68a" stroke-width="4" stroke-opacity="0.55"/>
    </svg>`,
  },
  {
    id: 'neon-rain',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#060914"/>
          <stop offset="56%" stop-color="#0e1b33"/>
          <stop offset="72%" stop-color="#192e4d"/>
          <stop offset="100%" stop-color="#050810"/>
        </linearGradient>
        <radialGradient id="cyan" cx="26%" cy="66%" r="36%">
          <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#060914" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="rose" cx="76%" cy="62%" r="34%">
          <stop offset="0%" stop-color="#f43f5e" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#060914" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#sky)"/>
      <rect width="2560" height="1440" fill="url(#cyan)"/>
      <rect width="2560" height="1440" fill="url(#rose)"/>
      ${skylineBuildings(707, 1020, '#0a1324', 0.85, 36, 440)}
      ${skylineBuildings(708, 1080, '#050a14', 0.96, 26, 360)}
      <rect y="1060" width="2560" height="380" fill="#060b16" opacity="0.88"/>
      <ellipse cx="660" cy="1180" rx="420" ry="26" fill="#22d3ee" opacity="0.16"/>
      <ellipse cx="1920" cy="1210" rx="380" ry="22" fill="#fb7185" opacity="0.15"/>
      <ellipse cx="1280" cy="1120" rx="900" ry="14" fill="#fbbf24" opacity="0.1"/>
    </svg>`,
  },
  {
    id: 'dusk-towers',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#13122a"/>
          <stop offset="44%" stop-color="#2e234e"/>
          <stop offset="72%" stop-color="#7c3d65"/>
          <stop offset="92%" stop-color="#d97757"/>
          <stop offset="100%" stop-color="#1c1221"/>
        </linearGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#sky)"/>
      ${seededStars(808, 45)}
      ${skylineBuildings(809, 1140, '#1e1633', 0.72, 34, 410)}
      ${skylineBuildings(810, 1220, '#110c1f', 0.96, 24, 340)}
      <rect y="1210" width="2560" height="230" fill="#0d0917"/>
    </svg>`,
  },
  {
    id: 'aurora-silk',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#040c14"/>
          <stop offset="50%" stop-color="#071926"/>
          <stop offset="100%" stop-color="#0b1024"/>
        </linearGradient>
        <linearGradient id="rib1" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stop-color="#10b981" stop-opacity="0"/>
          <stop offset="35%" stop-color="#10b981" stop-opacity="0.46"/>
          <stop offset="68%" stop-color="#38bdf8" stop-opacity="0.42"/>
          <stop offset="100%" stop-color="#818cf8" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="rib2" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stop-color="#6366f1" stop-opacity="0"/>
          <stop offset="45%" stop-color="#8b5cf6" stop-opacity="0.38"/>
          <stop offset="75%" stop-color="#2dd4bf" stop-opacity="0.3"/>
          <stop offset="100%" stop-color="#040c14" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#base)"/>
      <path d="M-100 720 C420 260 1080 960 1660 440 C2060 120 2380 420 2680 280 L2680 860 C2220 1020 1760 660 1240 1020 C760 1320 240 860 -100 1060 Z" fill="url(#rib1)"/>
      <path d="M-100 420 C520 820 1120 220 1760 680 C2140 940 2420 620 2680 780 L2680 1260 C2140 1020 1620 1340 1040 880 C560 520 180 980 -100 840 Z" fill="url(#rib2)"/>
    </svg>`,
  },
  {
    id: 'ember-flow',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <radialGradient id="g1" cx="25%" cy="22%" r="60%">
          <stop offset="0%" stop-color="#e11d48" stop-opacity="0.46"/>
          <stop offset="55%" stop-color="#881337" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#0b0608" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="g2" cx="80%" cy="74%" r="58%">
          <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.42"/>
          <stop offset="50%" stop-color="#b45309" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#0b0608" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="2560" height="1440" fill="#0b0608"/>
      <rect width="2560" height="1440" fill="url(#g1)"/>
      <rect width="2560" height="1440" fill="url(#g2)"/>
      <path d="M0 640 C640 420 1280 980 2560 520 L2560 1440 L0 1440 Z" fill="#180a0e" opacity="0.55"/>
      <path d="M0 960 C780 740 1680 1220 2560 880 L2560 1440 L0 1440 Z" fill="#100709" opacity="0.72"/>
    </svg>`,
  },
  {
    id: 'nordic-dunes',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f5efe6"/>
          <stop offset="60%" stop-color="#ebe1d2"/>
          <stop offset="100%" stop-color="#d7c5ae"/>
        </linearGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#sky)"/>
      <circle cx="1820" cy="360" r="140" fill="#fffaf2" opacity="0.85"/>
      <path d="M0 860 C560 720 1120 960 1760 810 C2160 720 2420 790 2560 840 L2560 1440 L0 1440 Z" fill="#dfd0bc"/>
      <path d="M0 1040 C680 920 1420 1160 2560 960 L2560 1440 L0 1440 Z" fill="#cbb69c"/>
      <path d="M0 1220 C840 1120 1680 1300 2560 1160 L2560 1440 L0 1440 Z" fill="#b79f82"/>
    </svg>`,
  },
  {
    id: 'graphite-glass',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2560 1440">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0b0d12"/>
          <stop offset="50%" stop-color="#141821"/>
          <stop offset="100%" stop-color="#090a0e"/>
        </linearGradient>
        <linearGradient id="beam" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.1"/>
          <stop offset="50%" stop-color="#cbd5e1" stop-opacity="0.03"/>
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect width="2560" height="1440" fill="url(#bg)"/>
      <polygon points="360,0 1320,0 2200,1440 1120,1440" fill="url(#beam)"/>
      <polygon points="1080,0 1620,0 2560,1440 1980,1440" fill="#ffffff" opacity="0.03"/>
      <line x1="360" y1="0" x2="1120" y2="1440" stroke="#ffffff" stroke-opacity="0.06" stroke-width="2"/>
      <line x1="1320" y1="0" x2="2200" y2="1440" stroke="#ffffff" stroke-opacity="0.05" stroke-width="2"/>
    </svg>`,
  },
];

async function run() {
  await fs.mkdir(OUT_DIR, { recursive: true });
  for (const preset of PRESETS) {
    const dir = path.join(OUT_DIR, preset.id);
    await fs.mkdir(dir, { recursive: true });
    const buf = Buffer.from(preset.svg, 'utf8');

    for (const width of WIDTHS) {
      const height = Math.round((width * 9) / 16);
      await sharp(buf)
        .resize(width, height, { fit: 'cover' })
        .blur(width === 2560 ? 0.6 : 0.4)
        .webp({ quality: 82, effort: 4 })
        .toFile(path.join(dir, `${width}.webp`));
    }

    // Crisp 480px preview for Customize drawer thumbnails
    await sharp(buf)
      .resize(480, 270, { fit: 'cover' })
      .webp({ quality: 78, effort: 4 })
      .toFile(path.join(dir, 'preview.webp'));

    // Tiny 32px blur-up placeholder
    await sharp(buf)
      .resize(32, 18, { fit: 'cover' })
      .webp({ quality: 55 })
      .toFile(path.join(dir, 'thumb.webp'));
  }
  console.log(`Generated ${PRESETS.length} preset wallpapers in ${OUT_DIR}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
