// Generates the Lumen app icon (PNG + multi-size ICO), tray icon, and built-in demo album covers.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const buildDir = path.join(root, 'build');
const demoDir = path.join(root, 'assets', 'demo');
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(demoDir, { recursive: true });

function renderPng(svg, width) {
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: width }, background: 'rgba(0,0,0,0)' });
  return r.render().asPng();
}

// ---------- app icon ----------
const droplet = 'M256 108 C256 108 358 228 358 304 A102 102 0 0 1 154 304 C154 228 256 108 256 108 Z';
function iconSvg(size, simple) {
  const s = 512;
  const drop = `<g${simple ? ' transform="translate(256 256) scale(1.12) translate(-256 -256)"' : ''}>
    <path d="${droplet}" fill="url(#drop)"/>
    <g clip-path="url(#dropClip)">
      <ellipse cx="230" cy="338" rx="112" ry="100" fill="url(#core)"/>
      <path d="${droplet}" fill="url(#inner)"/>
      <path d="M318 236 C 348 268 356 306 344 338" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="10" stroke-linecap="round" filter="url(#blurS)"/>
      <ellipse cx="256" cy="392" rx="74" ry="26" fill="#6ff2ff" opacity="0.42" filter="url(#blurM)"/>
    </g>
    <path d="${droplet}" fill="none" stroke="#ffffff" stroke-opacity="0.62" stroke-width="6"/>
    <path d="M196 304 C 204 264 230 226 252 196" fill="none" stroke="#ffffff" stroke-opacity="0.72" stroke-width="18" stroke-linecap="round" filter="url(#blurS)"/>
    <ellipse cx="222" cy="266" rx="16" ry="28" transform="rotate(30 222 266)" fill="#ffffff" opacity="0.9"/>
    <circle cx="292" cy="344" r="9" fill="#ffffff" opacity="0.4"/>
    <circle cx="330" cy="250" r="5" fill="#ffffff" opacity="0.55"/>
  </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#1a1f5c"/><stop offset="0.52" stop-color="#0d1134"/><stop offset="1" stop-color="#050716"/>
    </linearGradient>
    <linearGradient id="drop" x1="0.12" y1="0.06" x2="0.88" y2="0.96">
      <stop offset="0" stop-color="#e4dcff"/><stop offset="0.3" stop-color="#a99bff"/><stop offset="0.62" stop-color="#6a8dff"/><stop offset="0.86" stop-color="#3fc4ff"/><stop offset="1" stop-color="#5cf0ff"/>
    </linearGradient>
    <linearGradient id="inner" x1="0.82" y1="0.08" x2="0.2" y2="0.96">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0"/><stop offset="0.56" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#b7f4ff" stop-opacity="0.5"/>
    </linearGradient>
    <radialGradient id="core" cx="0.36" cy="0.72" r="0.6">
      <stop offset="0" stop-color="#2b1bb8" stop-opacity="0.42"/><stop offset="1" stop-color="#2b1bb8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#cfc4ff" stop-opacity="0.95"/><stop offset="0.45" stop-color="#8b7cff" stop-opacity="0.3"/><stop offset="1" stop-color="#3fe0ff" stop-opacity="0.85"/>
    </linearGradient>
    <linearGradient id="slab" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.26"/><stop offset="0.35" stop-color="#ffffff" stop-opacity="0.05"/><stop offset="0.62" stop-color="#ffffff" stop-opacity="0"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.08"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#8b7cff" stop-opacity="0.8"/><stop offset="1" stop-color="#8b7cff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="caust" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#5ce8ff" stop-opacity="0.62"/><stop offset="1" stop-color="#5ce8ff" stop-opacity="0"/>
    </radialGradient>
    <filter id="blur" x="-45%" y="-45%" width="190%" height="190%"><feGaussianBlur stdDeviation="36"/></filter>
    <filter id="blurM" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="18"/></filter>
    <filter id="blurS" x="-70%" y="-70%" width="240%" height="240%"><feGaussianBlur stdDeviation="9"/></filter>
    <clipPath id="slabClip"><rect x="14" y="14" width="484" height="484" rx="118"/></clipPath>
    <clipPath id="dropClip"><path d="${droplet}"/></clipPath>
  </defs>
  <g clip-path="url(#slabClip)">
    ${simple ? '' : `<rect x="14" y="14" width="484" height="484" fill="url(#bg)"/>
    <g filter="url(#blur)">
      <ellipse cx="160" cy="170" rx="170" ry="150" fill="#6c5cff" opacity="0.85"/>
      <ellipse cx="370" cy="300" rx="150" ry="140" fill="#2fd2ff" opacity="0.66"/>
      <ellipse cx="270" cy="430" rx="150" ry="100" fill="#ff5cf5" opacity="0.42"/>
      <ellipse cx="430" cy="120" rx="90" ry="80" fill="#3fe0ff" opacity="0.4"/>
    </g>`}
    <ellipse cx="256" cy="436" rx="150" ry="34" fill="url(#caust)" opacity="${simple ? '0.5' : '0.9'}"/>
    <circle cx="256" cy="298" r="176" fill="url(#glow)" opacity="${simple ? '0.45' : '0.95'}"/>
    ${simple ? '' : `<rect x="14" y="14" width="484" height="484" fill="url(#slab)"/>
    <path d="M78 172 C 112 82 206 42 300 42" fill="none" stroke="#ffffff" stroke-opacity="0.34" stroke-width="14" stroke-linecap="round" filter="url(#blurS)"/>`}
    ${drop}
    <path d="M142 400 A 128 122 0 0 0 370 400" fill="none" stroke="#3fe0ff" stroke-opacity="0.6" stroke-width="11" stroke-linecap="round" filter="url(#blurS)"/>
    <path d="M142 400 A 128 122 0 0 0 370 400" fill="none" stroke="#9ff4ff" stroke-opacity="0.78" stroke-width="5" stroke-linecap="round"/>
  </g>
  ${simple ? '' : `<rect x="17" y="17" width="478" height="478" rx="115" fill="none" stroke="url(#rim)" stroke-width="6"/>
  <rect x="30" y="30" width="452" height="452" rx="103" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/>`}
</svg>`;
}

const iconSvgFull = iconSvg(512, false);
const traySvg = iconSvg(32, true);
fs.writeFileSync(path.join(buildDir, 'icon.png'), renderPng(iconSvgFull, 512));
fs.writeFileSync(path.join(buildDir, 'tray.png'), renderPng(traySvg, 64));

// multi-size ICO with PNG-compressed entries
const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoImages = icoSizes.map((s) => renderPng(s === 256 ? iconSvgFull : iconSvg(s, false), s));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(icoSizes.length, 4);
const entries = [];
let offset = 6 + 16 * icoSizes.length;
icoSizes.forEach((s, i) => {
  const png = icoImages[i];
  const e = Buffer.alloc(16);
  e.writeUInt8(s >= 256 ? 0 : s, 0);
  e.writeUInt8(s >= 256 ? 0 : s, 1);
  e.writeUInt8(0, 2); e.writeUInt8(0, 3);
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
  e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12);
  offset += png.length;
  entries.push(e);
});
fs.writeFileSync(path.join(buildDir, 'icon.ico'), Buffer.concat([header, ...entries, ...icoImages]));

// ---------- demo album covers ----------
const covers = [];
covers.push([1, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0c1030"/><stop offset="0.55" stop-color="#171048"/><stop offset="1" stop-color="#061522"/></linearGradient>
    <linearGradient id="orb" x1="0.15" y1="0.1" x2="0.9" y2="0.95"><stop offset="0" stop-color="#c9bcff"/><stop offset="0.4" stop-color="#8b7cff"/><stop offset="0.75" stop-color="#4f8dff"/><stop offset="1" stop-color="#3fe0ff"/></linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.85"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.08"/><stop offset="1" stop-color="#3fe0ff" stop-opacity="0.6"/></linearGradient>
    <radialGradient id="vig" cx="0.5" cy="0.45" r="0.75"><stop offset="0.55" stop-color="#000000" stop-opacity="0"/><stop offset="1" stop-color="#000000" stop-opacity="0.55"/></radialGradient>
    <filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="46"/></filter>
    <filter id="bs" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="16"/></filter>
  </defs>
  <rect width="640" height="640" fill="url(#bg)"/>
  <g filter="url(#b)">
    <ellipse cx="170" cy="180" rx="190" ry="150" fill="#6c5cff" opacity="0.8"/>
    <ellipse cx="500" cy="420" rx="200" ry="170" fill="#2fd2ff" opacity="0.6"/>
    <ellipse cx="330" cy="560" rx="180" ry="110" fill="#ff5cf5" opacity="0.34"/>
  </g>
  <circle cx="320" cy="300" r="168" fill="none" stroke="url(#ring)" stroke-width="2.5" opacity="0.8"/>
  <circle cx="320" cy="300" r="206" fill="none" stroke="url(#ring)" stroke-width="1.5" opacity="0.5"/>
  <circle cx="320" cy="300" r="128" fill="url(#orb)"/>
  <circle cx="320" cy="300" r="128" fill="none" stroke="#ffffff" stroke-opacity="0.45" stroke-width="3"/>
  <path d="M222 286 C 232 236 262 196 300 172" fill="none" stroke="#ffffff" stroke-opacity="0.7" stroke-width="16" stroke-linecap="round" filter="url(#bs)"/>
  <circle cx="404" cy="256" r="22" fill="#0a0d24" opacity="0.35"/>
  <circle cx="404" cy="256" r="8" fill="#ffffff" opacity="0.75"/>
  <rect width="640" height="640" fill="url(#vig)"/>
</svg>`]);
covers.push([2, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="#190a35"/><stop offset="0.55" stop-color="#0d0b2c"/><stop offset="1" stop-color="#02131f"/></linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe3a6"/><stop offset="0.45" stop-color="#ff5fa2"/><stop offset="1" stop-color="#8b5cff"/></linearGradient>
    <linearGradient id="w1" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff3df2"/><stop offset="0.5" stop-color="#8b5cff"/><stop offset="1" stop-color="#3df2ff"/></linearGradient>
    <linearGradient id="w2" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3df2ff"/><stop offset="0.5" stop-color="#6c8cff"/><stop offset="1" stop-color="#ff3df2"/></linearGradient>
    <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1b3f"/><stop offset="1" stop-color="#03060f"/></linearGradient>
    <radialGradient id="vig" cx="0.5" cy="0.42" r="0.8"><stop offset="0.5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.5"/></radialGradient>
    <filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="30"/></filter>
    <clipPath id="cp"><rect width="640" height="640"/></clipPath>
  </defs>
  <rect width="640" height="640" fill="url(#bg)"/>
  <g clip-path="url(#cp)">
    <circle cx="320" cy="250" r="118" fill="url(#sun)" opacity="0.95"/>
    <g filter="url(#b)" opacity="0.7"><circle cx="320" cy="250" r="150" fill="#ff5fa2"/></g>
    <g fill="#0d0b2c">
      <rect x="170" y="232" width="300" height="7" rx="3"/><rect x="170" y="256" width="300" height="10" rx="5"/><rect x="170" y="282" width="300" height="13" rx="6"/><rect x="170" y="310" width="300" height="16" rx="8"/><rect x="170" y="340" width="300" height="18" rx="9"/>
    </g>
    <path d="M0 360 C 100 320 180 330 260 362 C 360 400 440 400 520 356 C 570 330 610 325 640 335 L640 640 L0 640 Z" fill="url(#sea)" opacity="0.92"/>
    <path d="M0 356 C 100 318 180 328 260 360 C 360 398 440 398 520 354 C 570 328 610 323 640 333" fill="none" stroke="url(#w1)" stroke-width="5" opacity="0.95"/>
    <path d="M0 398 C 120 360 210 378 300 406 C 400 436 480 428 560 392 C 590 378 620 374 640 378" fill="none" stroke="url(#w2)" stroke-width="4" opacity="0.8"/>
    <path d="M0 446 C 130 414 220 432 310 456 C 410 482 500 470 580 438 C 605 428 625 426 640 430" fill="none" stroke="url(#w1)" stroke-width="3.4" opacity="0.55"/>
    <path d="M0 498 C 140 474 240 488 330 506 C 430 526 520 516 600 492 C 618 486 632 486 640 488" fill="none" stroke="url(#w2)" stroke-width="2.6" opacity="0.4"/>
    <g fill="#ffffff" opacity="0.55">
      <circle cx="110" cy="90" r="2"/><circle cx="520" cy="70" r="1.6"/><circle cx="580" cy="150" r="2.2"/><circle cx="70" cy="190" r="1.5"/><circle cx="470" cy="130" r="1.4"/><circle cx="150" cy="140" r="1.2"/><circle cx="545" cy="230" r="1.3"/>
    </g>
  </g>
  <rect width="640" height="640" fill="url(#vig)"/>
</svg>`]);
covers.push([3, `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#141a26"/><stop offset="0.5" stop-color="#0d1018"/><stop offset="1" stop-color="#1b2030"/></linearGradient>
    <linearGradient id="chrome" x1="0.1" y1="0" x2="0.9" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset="0.22" stop-color="#dfe6f5"/><stop offset="0.42" stop-color="#8fa1c7"/><stop offset="0.55" stop-color="#f7f9ff"/><stop offset="0.72" stop-color="#6f80ab"/><stop offset="0.88" stop-color="#c7d2ea"/><stop offset="1" stop-color="#5d6c92"/>
    </linearGradient>
    <linearGradient id="chrome2" x1="0" y1="1" x2="1" y2="0">
      <stop offset="0" stop-color="#3c4763"/><stop offset="0.3" stop-color="#b9c6e6"/><stop offset="0.5" stop-color="#ffffff"/><stop offset="0.7" stop-color="#8fa1c7"/><stop offset="1" stop-color="#4a5878"/>
    </linearGradient>
    <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#9fb6ff" stop-opacity="0.35"/><stop offset="1" stop-color="#9fb6ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="vig" cx="0.5" cy="0.46" r="0.78"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.55"/></radialGradient>
    <filter id="b" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="26"/></filter>
  </defs>
  <rect width="640" height="640" fill="url(#bg)"/>
  <circle cx="320" cy="300" r="270" fill="url(#halo)"/>
  <g fill="none">
    <circle cx="320" cy="300" r="218" stroke="url(#chrome2)" stroke-width="10" opacity="0.6"/>
    <circle cx="320" cy="300" r="186" stroke="url(#chrome)" stroke-width="3" opacity="0.55"/>
    <circle cx="320" cy="300" r="248" stroke="url(#chrome)" stroke-width="2" opacity="0.35"/>
  </g>
  <g transform="translate(320 306)">
    <path d="M0 128 C -30 96 -152 24 -152 -56 C -152 -108 -112 -142 -68 -142 C -34 -142 -10 -122 0 -94 C 10 -122 34 -142 68 -142 C 112 -142 152 -108 152 -56 C 152 24 30 96 0 128 Z" fill="#0a0d18" opacity="0.5" transform="translate(0 10)"/>
    <path d="M0 128 C -30 96 -152 24 -152 -56 C -152 -108 -112 -142 -68 -142 C -34 -142 -10 -122 0 -94 C 10 -122 34 -142 68 -142 C 112 -142 152 -108 152 -56 C 152 24 30 96 0 128 Z" fill="url(#chrome)"/>
    <path d="M0 128 C -30 96 -152 24 -152 -56 C -152 -108 -112 -142 -68 -142 C -34 -142 -10 -122 0 -94 C 10 -122 34 -142 68 -142 C 112 -142 152 -108 152 -56 C 152 24 30 96 0 128 Z" fill="none" stroke="#ffffff" stroke-opacity="0.65" stroke-width="4"/>
    <path d="M-104 -64 C -100 -96 -78 -116 -52 -116" fill="none" stroke="#ffffff" stroke-opacity="0.95" stroke-width="14" stroke-linecap="round" filter="url(#b)"/>
    <path d="M-46 -36 C -32 -70 -10 -86 10 -86" fill="none" stroke="#ffffff" stroke-opacity="0.5" stroke-width="8" stroke-linecap="round"/>
  </g>
  <rect width="640" height="640" fill="url(#vig)"/>
</svg>`]);
for (const [n, svg] of covers) fs.writeFileSync(path.join(demoDir, `cover-${n}.png`), renderPng(svg, 640));

console.log('assets written:', ['build/icon.png', 'build/icon.ico', 'build/tray.png', ...covers.map((c) => `assets/demo/cover-${c[0]}.png`)].join(', '));
