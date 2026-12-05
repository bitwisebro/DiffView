import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function collectFiles(dir, extList) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue;
      results.push(...collectFiles(full, extList));
    } else if (extList.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

const jsFiles = [
  ...collectFiles(path.join(ROOT, 'src'), ['.js']),
  ...collectFiles(path.join(ROOT, 'tests'), ['.js', '.mjs']),
  ...collectFiles(path.join(ROOT, 'scripts'), ['.js', '.mjs']),
  path.join(ROOT, 'sw.js'),
];

for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
const licenseFile = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');

if (pkg.license !== 'MIT') {
  throw new Error(`Expected package.json license to be "MIT", got "${pkg.license}"`);
}
if (!lock.packages || !lock.packages[''] || lock.packages[''].license !== 'MIT') {
  throw new Error(
    `Expected package-lock.json root package license to be "MIT", got "${
      lock.packages && lock.packages[''] ? lock.packages[''].license : 'missing'
    }"`
  );
}
if (!licenseFile.includes('MIT License')) {
  throw new Error('LICENSE file must contain "MIT License"');
}

const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const assetMatches = [...swText.matchAll(/'(\.\/[^']+)'/g)].map((m) => m[1]);
for (const rel of assetMatches) {
  const target = rel === './' ? path.join(ROOT, 'index.html') : path.join(ROOT, rel.slice(2));
  if (!fs.existsSync(target)) {
    throw new Error(`sw.js references missing asset: ${rel}`);
  }
}

console.log(`Static checks passed (${jsFiles.length} JS files syntax-checked, license & assets consistent).`);
