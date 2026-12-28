const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const sharp = require('sharp');

const hash = (data) => createHash('sha256').update(data).digest('hex');
async function convert(raw, source, file) {
  const svg = raw.subarray(0, 500).toString().includes('<svg');
  if (svg) {
    let text = raw.toString();
    if (source.color) text = text.replace('<svg ', '<svg fill="#' + source.color + '" ');
    text = text.replace(/<svg\b[^>]*>/, (tag) =>
      tag.replace(/ (width|height)="[^"]*"/g, '').replace('<svg ', '<svg width="512" height="512" '));
    raw = Buffer.from(text);
  } else if (raw.readUInt32LE() === 65536) {
    execFileSync('sips', ['-s', 'format', 'png', file, '--out', file + '.png']);
    raw = fs.readFileSync(file + '.png');
  }
  const size = svg ? 104 : 128;
  const pad = (128 - size) / 2;
  for (const colours of [64, 48, 32, 24, 16]) {
    const png = await sharp(raw)
      .resize(size, size, { fit: 'contain', background: '#fff' })
      .extend({ top: pad, bottom: pad, left: pad, right: pad, background: '#fff' })
      .flatten({ background: '#fff' })
      .png({ palette: true, colours, dither: 0, compressionLevel: 9 })
      .toBuffer();
    if (png.length <= 4096) return png;
  }
  throw Error('PNG exceeds 4 KiB: ' + file);
}

// Only write into a newly created review directory. Never update the app in place.
async function main() {
  const sources = require('./brand-sources.json');
  const [output, ...ids] = process.argv.slice(2);
  if (!output) throw Error('Usage: node scripts/fetch_brand_icons.cjs OUTPUT [ID ...]');
  const selected = ids.length ? ids : Object.keys(sources);
  for (const id of selected) {
    if (!Object.hasOwn(sources, id)) throw Error('Unknown brand: ' + id);
  }
  fs.mkdirSync(output);
  const cache = path.join(output, 'sources');
  fs.mkdirSync(cache);
  for (const id of selected) {
    const source = sources[id];
    try {
      let png;
      if (source.raw) {
        const file = path.join(cache, id);
        const packaged = source.url.match(/^https:\/\/cdn\.jsdelivr\.net\/npm\/(.+)@[^/]+\/icons\/(.+\.svg)$/);
        if (packaged) {
          const root = path.dirname(require.resolve(packaged[1] === 'simple-icons' ? 'simple-icons' : packaged[1] + '/package.json'));
          fs.copyFileSync(path.join(root, 'icons', packaged[2]), file);
        } else {
          execFileSync('curl', ['--fail', '--silent', '--show-error', '--retry', '2',
            '--proto', '=https', '--location', '--max-time', '30', source.url, '-o', file]);
        }
        const raw = fs.readFileSync(file);
        if (hash(raw) !== source.raw) {
          // Store JPEG metadata can change even when every pixel is identical.
          const image = source.rgba && sharp(raw, { limitInputPixels: 512 * 512 });
          const meta = image && await image.metadata();
          if (!meta || meta.width !== 512 || meta.height !== 512 ||
              hash(await image.ensureAlpha().raw().toBuffer()) !== source.rgba) {
            throw Error('Source changed, review before conversion');
          }
        }
        png = await convert(raw, source, file);
      } else {
        png = fs.readFileSync(path.join(__dirname, '../assets/brands', id + '.png'));
      }
      fs.writeFileSync(path.join(output, id + '.png'), png);
      if (hash(png) !== source.png) throw Error('PNG differs from approved version');
      console.log(id, 'OK');
    } catch (error) {
      console.error(id, error.message);
      process.exitCode = 1;
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
