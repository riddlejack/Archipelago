#!/usr/bin/env node
// Downloads and verifies the baked terrain, geometry, and CC0 PBR texture pack
// required to run all 6 finished Archipelago islands locally in full WebGPU detail.
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const REPO = 'riddlejack/Archipelago';
const TAG = 'islands-v1';
const ASSET = 'archipelago-islands-v1.tar.gz';
const EXPECTED_SHA256 = '46ef690bbfa171ed8a068a035a3b1a5ff5fb2d7aad957ae36d8b3a4ead486e98';
const RELEASE_URL = `https://github.com/${REPO}/releases/download/${TAG}/${ASSET}`;

const siteDir = resolve(import.meta.dirname, '..');
const publicDir = join(siteDir, 'public');
const stampFile = join(publicDir, '_islands', '.restored-islands-v1');

if (existsSync(stampFile) && !process.argv.includes('--force')) {
  console.log(`Islands asset pack (${TAG}) is already restored. Pass --force to re-download.`);
  process.exit(0);
}

const tmpDir = join(tmpdir(), `archipelago-restore-${Date.now()}`);
mkdirSync(tmpDir, { recursive: true });
const archivePath = join(tmpDir, ASSET);

async function downloadDirect() {
  console.log(`Downloading ${RELEASE_URL} ...`);
  const res = await fetch(RELEASE_URL, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  await pipeline(res.body, createWriteStream(archivePath));
}

function downloadViaGh() {
  console.log(`Direct download unavailable; falling back to gh release download (${REPO} ${TAG}) ...`);
  execFileSync('gh', ['release', 'download', TAG, '--repo', REPO, '--pattern', ASSET, '--dir', tmpDir], {
    stdio: 'inherit',
  });
}

try {
  try {
    await downloadDirect();
  } catch (err) {
    downloadViaGh();
  }

  console.log('Verifying SHA-256 checksum...');
  const digest = createHash('sha256').update(readFileSync(archivePath)).digest('hex');
  if (digest !== EXPECTED_SHA256) {
    throw new Error(`Checksum mismatch!\n  expected: ${EXPECTED_SHA256}\n  actual:   ${digest}`);
  }

  console.log(`Unpacking into ${publicDir} ...`);
  mkdirSync(publicDir, { recursive: true });
  execFileSync('tar', ['-xzf', archivePath, '-C', publicDir], { stdio: 'inherit' });
  createWriteStream(stampFile).end(`${EXPECTED_SHA256}\n`);
  console.log('Done! All 6 finished islands are ready. Run: npm run islands');
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
