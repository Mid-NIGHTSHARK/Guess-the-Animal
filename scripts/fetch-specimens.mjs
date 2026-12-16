#!/usr/bin/env node
/**
 * SPECIMEN — Bulletproof Local Specimen Image Pipeline
 *
 * Fetches verified high-resolution CC-licensed wildlife photography via
 * official Wikipedia REST & Wikimedia Commons APIs, resizes/optimizes
 * to WebP in `public/specimens/{id}.webp`, verifies >= 700px longest edge,
 * and writes dimensions + Wikimedia attribution into `src/data/specimenCredits.json`.
 */

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SPECIMENS_TS_PATH = path.join(ROOT, 'src', 'data', 'specimens.ts');
const PUBLIC_DIR = path.join(ROOT, 'public', 'specimens');
const CREDITS_PATH = path.join(ROOT, 'src', 'data', 'specimenCredits.json');

const USER_AGENT =
  'SPECIMEN-Bot/1.0 (https://github.com/Mid-NIGHTSHARK/Guess-the-Animal; archival-naturalist-game)';

const FORCE = process.argv.includes('--force');

let sharpModule = null;
try {
  const imported = await import('sharp');
  sharpModule = imported.default || imported;
} catch {
  sharpModule = null;
}

function stripHtml(input = '') {
  return String(input)
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function parseSpecimensFromTs(source) {
  const entries = [];
  const blockRegex =
    /\{[\s\S]*?specimenNumber:\s*(\d+),[\s\S]*?animalId:\s*'([^']+)',[\s\S]*?wikipediaTitle:\s*'([^']+)'(?:,[\s\S]*?commonsFallback:\s*'([^']+)')?[\s\S]*?\}/g;
  let match;
  while ((match = blockRegex.exec(source)) !== null) {
    entries.push({
      specimenNumber: Number(match[1]),
      animalId: match[2],
      wikipediaTitle: match[3],
      commonsFallback: match[4] || null,
    });
  }
  return entries;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.json();
}

async function fetchBuffer(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'image/webp,image/jpeg,image/png,image/*,*/*;q=0.8',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    throw new Error(`Image HTTP ${res.status} for ${url}`);
  }
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('svg') || contentType.includes('html')) {
    throw new Error(`Unexpected content-type ${contentType} for ${url}`);
  }
  const arrayBuf = await res.arrayBuffer();
  return Buffer.from(arrayBuf);
}

function extractCommonsFilename(url) {
  try {
    const u = new URL(url);
    const parts = u.pathname.split('/');
    const thumbIdx = parts.indexOf('thumb');
    if (thumbIdx !== -1 && parts.length > thumbIdx + 3) {
      return decodeURIComponent(parts[thumbIdx + 3]);
    }
    const last = parts[parts.length - 1];
    return decodeURIComponent(last);
  } catch {
    return null;
  }
}

async function queryCommonsMetadata(filename) {
  if (!filename) return null;
  const title = filename.startsWith('File:') ? filename : `File:${filename}`;
  const url =
    `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}` +
    `&prop=imageinfo&iiprop=extmetadata|url|size|mime&iiurlwidth=1280&format=json`;
  try {
    const data = await fetchJson(url);
    const pages = data?.query?.pages || {};
    const first = Object.values(pages)[0];
    const info = first?.imageinfo?.[0];
    if (!info) return null;
    const ext = info.extmetadata || {};
    const author =
      stripHtml(ext.Artist?.value) ||
      stripHtml(ext.Credit?.value) ||
      'Wikimedia Commons Contributor';
    const license =
      stripHtml(ext.LicenseShortName?.value) ||
      stripHtml(ext.UsageTerms?.value) ||
      'Creative Commons';
    const preferredUrl =
      info.width > 1280 && info.thumburl ? info.thumburl : info.url;
    return {
      url: preferredUrl,
      width: info.width || 0,
      height: info.height || 0,
      mime: info.mime || '',
      author: author.slice(0, 120),
      license: license.slice(0, 80),
      sourceUrl:
        info.descriptionurl ||
        `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
      sourceFile: title,
    };
  } catch {
    return null;
  }
}

async function findWikipediaImage(spec) {
  const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
    spec.wikipediaTitle
  )}`;
  const summary = await fetchJson(summaryUrl);
  const candidates = [];

  if (summary?.originalimage?.source) {
    const src = summary.originalimage.source;
    const w = summary.originalimage.width || 0;
    const h = summary.originalimage.height || 0;
    if (!src.toLowerCase().endsWith('.svg') && !src.toLowerCase().endsWith('.gif')) {
      candidates.push({
        url: src,
        width: w,
        height: h,
        sourceUrl:
          summary.content_urls?.desktop?.page ||
          `https://en.wikipedia.org/wiki/${spec.wikipediaTitle}`,
      });
    }
  }

  if (candidates.length === 0 || Math.max(candidates[0].width, candidates[0].height) < 700) {
    try {
      const mediaUrl = `https://en.wikipedia.org/api/rest_v1/page/media-list/${encodeURIComponent(
        spec.wikipediaTitle
      )}`;
      const media = await fetchJson(mediaUrl);
      const items = media?.items || [];
      for (const item of items) {
        if (item.type !== 'image') continue;
        const title = item.title || '';
        const lower = title.toLowerCase();
        if (
          lower.endsWith('.svg') ||
          lower.endsWith('.gif') ||
          lower.includes('map') ||
          lower.includes('range') ||
          lower.includes('distribution') ||
          lower.includes('icon') ||
          lower.includes('cladogram')
        ) {
          continue;
        }
        const srcSet = item.srcset || [];
        const largest = srcSet[srcSet.length - 1];
        const rawSrc = largest?.src
          ? largest.src.startsWith('//')
            ? `https:${largest.src}`
            : largest.src
          : null;
        const origMeta = await queryCommonsMetadata(title);
        if (
          origMeta &&
          Math.max(origMeta.width, origMeta.height) >= 700 &&
          !origMeta.mime.includes('svg')
        ) {
          candidates.push({
            url: origMeta.url,
            width: origMeta.width,
            height: origMeta.height,
            sourceUrl: origMeta.sourceUrl,
            meta: origMeta,
          });
          break;
        } else if (rawSrc) {
          candidates.push({
            url: rawSrc,
            width: 1000,
            height: 800,
            sourceUrl: summary?.content_urls?.desktop?.page,
          });
          break;
        }
      }
    } catch {
      // Ignore media-list failure if we already have a candidate
    }
  }

  for (const cand of candidates) {
    const filename = extractCommonsFilename(cand.url);
    const meta = cand.meta || (await queryCommonsMetadata(filename));
    const downloadUrl =
      meta?.url && Math.max(meta.width, meta.height) >= 700 && !meta.mime.includes('svg')
        ? meta.url
        : cand.url;
    return {
      downloadUrl,
      author: meta?.author || 'Wikimedia Commons Contributor',
      license: meta?.license || 'CC BY-SA',
      sourceUrl: meta?.sourceUrl || cand.sourceUrl,
      sourceFile: meta?.sourceFile || filename || spec.wikipediaTitle,
    };
  }

  throw new Error(`No suitable high-res photographic candidate found for ${spec.wikipediaTitle}`);
}

async function getImageDimensions(filePath) {
  if (sharpModule) {
    const meta = await sharpModule(filePath).metadata();
    return { width: meta.width || 0, height: meta.height || 0 };
  }
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height',
      '-of',
      'json',
      filePath,
    ]);
    const parsed = JSON.parse(stdout);
    const stream = parsed?.streams?.[0];
    return { width: Number(stream?.width || 0), height: Number(stream?.height || 0) };
  } catch {
    const { stdout } = await execFileAsync('identify', ['-format', '%w %h', filePath]);
    const [w, h] = stdout.trim().split(/\s+/).map(Number);
    return { width: w || 0, height: h || 0 };
  }
}

async function transcodeToWebp(buffer, outPath) {
  if (sharpModule) {
    await sharpModule(buffer)
      .rotate()
      .resize({
        width: 1200,
        height: 1200,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 86, effort: 4 })
      .toFile(outPath);
    return getImageDimensions(outPath);
  }

  const tmpFile = path.join(os.tmpdir(), `specimen-${Date.now()}-${Math.random().toString(36).slice(2)}.img`);
  await fs.writeFile(tmpFile, buffer);
  try {
    // Use ImageMagick `convert` if available (handles EXIF auto-orient + resize cleanly), else ffmpeg
    try {
      await execFileAsync('convert', [
        tmpFile,
        '-auto-orient',
        '-resize',
        '1200x1200>',
        '-quality',
        '86',
        outPath,
      ]);
    } catch {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        tmpFile,
        '-vf',
        "scale='if(gt(iw,ih),min(1200,iw),-2)':'if(gt(iw,ih),-2,min(1200,ih))'",
        '-c:v',
        'libwebp',
        '-q:v',
        '84',
        outPath,
      ]);
    }
    return getImageDimensions(outPath);
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

async function processSpecimen(spec, existingCredits) {
  const outPath = path.join(PUBLIC_DIR, `${spec.animalId}.webp`);
  const existing = existingCredits[spec.animalId];

  if (!FORCE && existing) {
    try {
      await fs.access(outPath);
      const dims = await getImageDimensions(outPath);
      const longest = Math.max(dims.width, dims.height);
      if (longest >= 700) {
        return {
          ...existing,
          width: dims.width,
          height: dims.height,
          cached: true,
        };
      }
    } catch {
      // Re-download if file missing or invalid
    }
  }

  const info = await findWikipediaImage(spec);
  let buf;
  try {
    buf = await fetchBuffer(info.downloadUrl);
  } catch (err) {
    const summary = await fetchJson(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(spec.wikipediaTitle)}`
    );
    const thumb = summary?.originalimage?.source || summary?.thumbnail?.source;
    if (!thumb) throw err;
    buf = await fetchBuffer(thumb);
  }

  const dims = await transcodeToWebp(buf, outPath);
  const longest = Math.max(dims.width, dims.height);
  if (longest < 700) {
    throw new Error(
      `Processed image for ${spec.animalId} too small (${dims.width}x${dims.height})`
    );
  }

  return {
    id: spec.animalId,
    width: dims.width,
    height: dims.height,
    imagePath: `/specimens/${spec.animalId}.webp`,
    author: info.author,
    license: info.license,
    sourceUrl: info.sourceUrl,
    sourceFile: info.sourceFile,
  };
}

async function main() {
  await fs.mkdir(PUBLIC_DIR, { recursive: true });
  const tsSource = await fs.readFile(SPECIMENS_TS_PATH, 'utf8');
  const specimens = parseSpecimensFromTs(tsSource);

  if (specimens.length === 0) {
    throw new Error('Could not parse specimens from src/data/specimens.ts');
  }

  let existingCredits = {};
  try {
    existingCredits = JSON.parse(await fs.readFile(CREDITS_PATH, 'utf8'));
  } catch {
    existingCredits = {};
  }

  console.log(
    `SPECIMEN Image Pipeline — verifying ${specimens.length} plates (${
      sharpModule ? 'sharp' : 'ffmpeg/imagemagick'
    })...\n`
  );

  const nextCredits = {};
  const failures = [];

  for (const spec of specimens) {
    try {
      const credit = await processSpecimen(spec, existingCredits);
      const cachedFlag = credit.cached ? ' (cached)' : '';
      delete credit.cached;
      nextCredits[spec.animalId] = credit;
      await fs.writeFile(CREDITS_PATH, JSON.stringify(nextCredits, null, 2) + '\n', 'utf8');
      console.log(
        `[${String(spec.specimenNumber).padStart(2, '0')}/30] OK  ${spec.animalId.padEnd(20)} ${credit.width}x${credit.height}${cachedFlag} · ${credit.license}`
      );
    } catch (err) {
      failures.push({ spec, error: err.message });
      console.error(
        `[${String(spec.specimenNumber).padStart(2, '0')}/30] ERR ${spec.animalId.padEnd(20)} -> ${err.message}`
      );
    }
    await new Promise((r) => setTimeout(r, 120));
  }

  await fs.writeFile(CREDITS_PATH, JSON.stringify(nextCredits, null, 2) + '\n', 'utf8');
  console.log(`\nSaved attribution metadata to ${path.relative(ROOT, CREDITS_PATH)}`);

  if (failures.length > 0) {
    console.error(`\n${failures.length} specimen(s) failed verification.`);
    process.exitCode = 1;
  } else {
    console.log(
      `\nAll ${specimens.length} specimens verified locally in public/specimens/*.webp (>= 700px).`
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
