import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'node_modules', 'lucide-static', 'icons');
const names = [
  'house', 'layout-dashboard', 'panel-bottom', 'panel-top', 'image', 'mouse-pointer-2', 'mouse-pointer',
  'music-2', 'music', 'settings', 'play', 'pause', 'skip-back', 'skip-forward', 'clock', 'palette',
  'paintbrush', 'eraser', 'undo-2', 'redo-2', 'pipette', 'paint-bucket', 'grid-3x3', 'check', 'x', 'plus',
  'pin', 'pin-off', 'search', 'power', 'lock', 'rotate-ccw', 'log-out', 'folder', 'globe', 'monitor',
  'sparkles', 'sliders-horizontal', 'volume-2', 'zap', 'trash-2', 'refresh-cw', 'maximize-2', 'minimize-2',
  'chevron-right', 'chevron-left', 'chevron-down', 'droplet', 'wand-sparkles', 'film', 'app-window', 'wallpaper',
  'circle-help', 'move', 'type', 'scan-line', 'sun', 'moon', 'layers', 'download', 'upload', 'eye', 'eye-off',
  'info', 'circle-check', 'triangle-alert', 'arrow-up', 'arrow-down', 'hand', 'square', 'circle-dot', 'grip',
  'audio-lines', 'disc-3', 'radio', 'keyboard', 'pen-line', 'flip-horizontal-2', 'copy', 'external-link', 'heart',
  'list-restart', 'bell', 'wifi', 'battery-medium', 'cpu', 'hard-drive', 'command', 'monitor-up', 'maximize',
  'gallery-vertical-end', 'frame', 'monitor-cog', 'circle', 'badge-check', 'rocket', 'audio-waveform', 'waves',
  'touchpad', 'mouse', 'cloud', 'shield', 'timer', 'history', 'sliders-vertical', 'gauge', 'list-music', 'power-off',
  'panel-right', 'panels-top-left', 'mouse-pointer-click', 'pencil', 'save', 'file-image', 'clipboard', 'user',
  'circle-play', 'list', 'layout-grid', 'arrow-right', 'arrow-left', 'chevrons-right', 'clipboard-list', 'monitor-play',
  'square-pen', 'sparkle', 'orbit', 'blend', 'contrast', 'focus', 'scan', 'import', 'check-check',
  'calculator', 'notebook-pen', 'terminal', 'snowflake', 'cloud-rain', 'flower-2', 'leaf', 'moon-star'
];

const out = {};
for (const name of names) {
  const file = path.join(dir, name + '.svg');
  if (!fs.existsSync(file)) { console.warn('missing icon', name); continue; }
  const svg = fs.readFileSync(file, 'utf8');
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>[\s\S]*$/, '').trim().replace(/\s*\n\s*/g, '');
  out[name] = inner;
}
const banner = `/* Generated from lucide-static (ISC License). Run scripts/gen-icons.mjs to refresh. */\nwindow.LUMEN_ICONS = ${JSON.stringify(out, null, 0)};\nwindow.ic = function (name, cls) {\n  var body = window.LUMEN_ICONS[name] || window.LUMEN_ICONS['circle'] || '';\n  return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';\n};\n`;
fs.writeFileSync(path.join(root, 'src', 'renderer', 'shared', 'icons.js'), banner);
console.log('icons written:', Object.keys(out).length);

// ---------- liquid-glass app icons (builtin pinned apps, dock + start menu) ----------
function glassSvg(glyph, bg, liq, glow) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">` +
    `<defs>` +
    `<linearGradient id="bg" x1="0.05" y1="0" x2="0.95" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="0.52" stop-color="${bg[1]}"/><stop offset="1" stop-color="${bg[2]}"/></linearGradient>` +
    `<linearGradient id="frost" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.34"/><stop offset="0.4" stop-color="#fff" stop-opacity="0.08"/><stop offset="0.64" stop-color="#fff" stop-opacity="0.02"/><stop offset="1" stop-color="#fff" stop-opacity="0.12"/></linearGradient>` +
    `<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.95"/><stop offset="0.4" stop-color="#fff" stop-opacity="0.2"/><stop offset="0.72" stop-color="#fff" stop-opacity="0.12"/><stop offset="1" stop-color="#fff" stop-opacity="0.62"/></linearGradient>` +
    `<linearGradient id="gly" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dfe9ff"/></linearGradient>` +
    `<radialGradient id="spec" cx="0.28" cy="0.14" r="0.6"><stop offset="0" stop-color="#fff" stop-opacity="0.5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>` +
    `<filter id="lb" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6"/></filter>` +
    `<filter id="gs" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="1.3" stdDeviation="1.25" flood-color="#050a1e" flood-opacity="0.55"/></filter>` +
    `<clipPath id="cp"><rect x="3" y="3" width="58" height="58" rx="16"/></clipPath>` +
    `</defs>` +
    `<rect x="3" y="3" width="58" height="58" rx="16" fill="url(#bg)"/>` +
    `<g clip-path="url(#cp)">` +
    `<ellipse cx="32" cy="74" rx="44" ry="30" fill="#fff" opacity="0.16"/>` +
    `<circle cx="15" cy="53" r="22" fill="${liq[0]}" opacity="0.72" filter="url(#lb)"/>` +
    `<circle cx="53" cy="12" r="18" fill="${liq[1]}" opacity="0.58" filter="url(#lb)"/>` +
    `<ellipse cx="32" cy="61" rx="22" ry="5" fill="${glow}" opacity="0.5" filter="url(#lb)"/>` +
    `<rect x="3" y="3" width="58" height="58" fill="url(#spec)"/>` +
    `<ellipse cx="29" cy="7.5" rx="20" ry="5" fill="#fff" opacity="0.3"/>` +
    `<rect x="3" y="3" width="58" height="58" fill="url(#frost)"/>` +
    `<path d="M11.5 9.2 H52.5" stroke="#fff" stroke-opacity="0.55" stroke-width="1.3" stroke-linecap="round"/>` +
    `<g transform="translate(14.4 14.2) scale(1.46)" fill="#fff" fill-opacity="0.26" stroke="url(#gly)" stroke-width="1.95" stroke-linecap="round" stroke-linejoin="round" filter="url(#gs)">${glyph}</g>` +
    `<path d="M9 44 Q9 55 20 55.6 H44 Q55 55 55 44" fill="none" stroke="#fff" stroke-opacity="0.34" stroke-width="1.5" stroke-linecap="round"/>` +
    `<rect x="3.85" y="3.85" width="56.3" height="56.3" rx="15.3" fill="none" stroke="url(#rim)" stroke-width="1.7"/>` +
    `</g></svg>`;
}
const glassDefs = [
  ['explorer', 'folder', ['#ff9d1f', '#ffbf3d', '#ffe08a'], ['#ffd76a', '#ff8a3d'], '#ffb347'],
  ['browser', 'globe', ['#1f55e0', '#2f8dff', '#5fe9ff'], ['#4fe3ff', '#7a6bff'], '#3fe0ff'],
  ['settings', 'settings', ['#4c5a8c', '#7486c4', '#b9c8ff'], ['#9aa8ff', '#4fe3ff'], '#8b7cff'],
  ['notepad', 'notebook-pen', ['#0a9fb5', '#22c5d6', '#8df3ff'], ['#5ce8ff', '#3dffc0'], '#3fe0ff'],
  ['calc', '<rect x="4" y="2" width="16" height="20" rx="3"/><path d="M8 7h8"/><path d="M8 12h2.5M13.5 12h2.5M8 17h2.5M13.5 17h2.5"/>', ['#6a35f0', '#8f5bff', '#cf9dff'], ['#c49bff', '#ff7ad9'], '#a56bff'],
  ['terminal', 'terminal', ['#0b3b46', '#14938c', '#3df0cc'], ['#2fe0c0', '#3fe0ff'], '#12b886'],
  ['paint', 'palette', ['#c42fae', '#f05bc4', '#ffb0a0'], ['#ff8fe0', '#ffb86b'], '#ff5fd2'],
  ['lumen', 'droplet', ['#5b4bff', '#7d7bff', '#3fe0ff'], ['#8b7cff', '#3fe0ff'], '#8b7cff']
];
const glassOut = {};
for (const [id, glyph, bg, liq, glow] of glassDefs) {
  const body = glyph.charAt(0) === '<' ? glyph : out[glyph];
  if (!body) { console.warn('glass icon missing glyph', glyph); continue; }
  glassOut[id] = glassSvg(body, bg, liq, glow);
}
const glassBanner = `/* Generated by scripts/gen-icons.mjs. Liquid-glass app icons (lucide glyphs, ISC License). */\nwindow.LUMEN_GLASS_ICONS = ${JSON.stringify(glassOut)};\nwindow.LumenGlass = {\n  has: function (id) { return Object.prototype.hasOwnProperty.call(window.LUMEN_GLASS_ICONS, id); },\n  svg: function (id) { return window.LUMEN_GLASS_ICONS[id] || ''; },\n  url: function (id) { var s = window.LUMEN_GLASS_ICONS[id]; return s ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s) : ''; }\n};\n`;
fs.writeFileSync(path.join(root, 'src', 'renderer', 'shared', 'glass-icons.js'), glassBanner);
console.log('glass icons written:', Object.keys(glassOut).length);
