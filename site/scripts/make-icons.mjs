// Draws the site icons from the owl in the logo: favicon.svg, favicon.ico
// (32px) and apple-touch-icon.png (180px), into site/public.
// Run after changing the logo: node site/scripts/make-icons.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const site = join(dirname(fileURLToPath(import.meta.url)), '..');
const logo = readFileSync(join(site, 'src/assets/bipwatch-logo.svg'), 'utf8');
const inner = logo.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replaceAll('currentColor', '#F2F2F3');
// The owl's box in the logo's 291×61 drawing, with half a unit to spare.
const OWL = { x: 6.3, y: 4.05, w: 40.4, h: 55.05 };

const icon = ({ size = 72, radius = 16, owl = 58 } = {}) => {
  const k = owl / OWL.h;
  const w = OWL.w * k;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" rx="${radius}" fill="#000"/>` +
    `<svg x="${((size - w) / 2).toFixed(2)}" y="${((size - owl) / 2).toFixed(2)}" width="${w.toFixed(2)}" height="${owl}" viewBox="${OWL.x} ${OWL.y} ${OWL.w} ${OWL.h}">${inner}</svg></svg>`;
};

const pub = join(site, 'public');
writeFileSync(join(pub, 'favicon.svg'), icon());
// iOS rounds the corners itself and wants no transparency.
writeFileSync(join(pub, 'apple-touch-icon.png'), await sharp(Buffer.from(icon({ radius: 0, owl: 52 })), { density: 400 }).resize(180, 180).png().toBuffer());
// An .ico holding one 32px PNG, for browsers and tools that ask for /favicon.ico.
const png = await sharp(Buffer.from(icon()), { density: 400 }).resize(32, 32).png().toBuffer();
const head = Buffer.alloc(22);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(1, 4);
head.writeUInt8(32, 6); head.writeUInt8(32, 7); head.writeUInt8(0, 8); head.writeUInt8(0, 9);
head.writeUInt16LE(1, 10); head.writeUInt16LE(32, 12); head.writeUInt32LE(png.length, 14); head.writeUInt32LE(22, 18);
writeFileSync(join(pub, 'favicon.ico'), Buffer.concat([head, png]));
console.log('icons written');
