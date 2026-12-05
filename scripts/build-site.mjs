import { readdir, readFile, mkdir, writeFile, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, '_site');
await mkdir(output, { recursive: true });
const names = (await readdir(root)).filter(name => /\.(html|js|css|json|txt)$/.test(name));
const assets = new Map();
for (const name of names) assets.set(name, await readFile(path.join(root, name)));
for (const [name, data] of assets) {
  if (!name.endsWith('.html')) {
    await writeFile(path.join(output, name), data);
    continue;
  }
  // Use content versions for every first-party style/script on every deployment.
  const html = data.toString('utf8').replace(/((?:src|href)=["'])([^"']+\.(?:js|css))(?:\?[^"']*)?(["'])/g, (original, prefix, asset, suffix) => {
    if (!assets.has(asset)) return original;
    const hash = createHash('sha256').update(assets.get(asset)).digest('hex').slice(0, 16);
    return `${prefix}${asset}?v=${hash}${suffix}`;
  });
  await writeFile(path.join(output, name), html);
}
await cp(path.join(root, 'texts'), path.join(output, 'texts'), { recursive: true });
console.log(`Built ${names.length} files with content-versioned scripts and styles.`);
