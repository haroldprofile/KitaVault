import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pkgPath = resolve(rootDir, 'package.json');
const gradlePath = resolve(rootDir, 'android/app/build.gradle');

const arg = process.argv[2];
if (!arg) {
  console.error(
    'Usage: node scripts/bump-version.mjs <patch|minor|major|X.Y.Z>'
  );
  process.exit(1);
}

const pkgRaw = readFileSync(pkgPath, 'utf8');
const pkg = JSON.parse(pkgRaw);
const oldVersion = String(pkg.version || '1.0.0');

function computeNextVersion(current, target) {
  if (/^\d+\.\d+\.\d+$/.test(target)) {
    return target;
  }
  const parts = current.split('.').map((n) => Number(n) || 0);
  const [major = 1, minor = 0, patch = 0] = parts;
  if (target === 'patch') return `${major}.${minor}.${patch + 1}`;
  if (target === 'minor') return `${major}.${minor + 1}.0`;
  if (target === 'major') return `${major + 1}.0.0`;
  throw new Error(
    `Invalid version target "${target}". Use patch, minor, major, or X.Y.Z.`
  );
}

const nextVersion = computeNextVersion(oldVersion, arg);

pkg.version = nextVersion;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const gradleRaw = readFileSync(gradlePath, 'utf8');
const codeMatch = gradleRaw.match(/versionCode\s+(\d+)/);
const nameMatch = gradleRaw.match(/versionName\s+"([^"]+)"/);
if (!codeMatch || !nameMatch) {
  throw new Error(
    'Could not locate versionCode and versionName in android/app/build.gradle'
  );
}

const oldCode = Number(codeMatch[1]);
const nextCode = oldCode + 1;
const oldName = nameMatch[1];

const nextGradle = gradleRaw
  .replace(/versionCode\s+\d+/, `versionCode ${nextCode}`)
  .replace(/versionName\s+"[^"]+"/, `versionName "${nextVersion}"`);

writeFileSync(gradlePath, nextGradle, 'utf8');

console.log(
  `Bumped KitaVault: ${oldVersion} -> ${nextVersion} (Android versionCode ${oldCode} -> ${nextCode}, versionName "${oldName}" -> "${nextVersion}")`
);
