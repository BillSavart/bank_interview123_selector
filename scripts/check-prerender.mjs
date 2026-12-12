import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { isPublicPathEnabled, publicFeatures } from '../src/data/publicFeatures.ts';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const BASE = 'https://bank-interview-advisor.com';
const resourceGuides = JSON.parse(await readFile(join(ROOT, 'src/data/resource-guides.json'), 'utf8'));
const sitemap = await readFile(join(DIST, 'sitemap.xml'), 'utf8');
const sitemapPaths = [...sitemap.matchAll(/<loc>https:\/\/bank-interview-advisor\.com([^<]*)<\/loc>/g)].map((match) => match[1] || '/');
const noindexPaths = ['/privacy', '/terms', '/disclaimer'];
const paths = [...sitemapPaths, ...noindexPaths];

if (!sitemapPaths.length) throw new Error('check-prerender: sitemap contains no public routes');

const robots = await readFile(join(DIST, 'robots.txt'), 'utf8');
if (robots.includes('/api/sitemap-posts.xml') !== publicFeatures.experience) {
  throw new Error('check-prerender: incorrect article sitemap in robots.txt');
}
for (const path of ['/selector', '/calendar', '/scores-map', '/venues', '/experience', '/salary', '/number-trainer', '/check-game']) {
  const enabled = isPublicPathEnabled(path);
  if (sitemapPaths.includes(path) !== enabled || existsSync(join(DIST, path, 'index.html')) !== enabled) {
    throw new Error(`check-prerender: incorrect public visibility for ${path}`);
  }
}

for (const path of paths) {
  const file = path === '/' ? join(DIST, 'index.html') : join(DIST, path.slice(1), 'index.html');
  const html = await readFile(file, 'utf8');
  for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) {
    if (!isPublicPathEnabled(href)) throw new Error(`check-prerender: ${path} links to paused ${href}`);
  }
  const canonical = `${BASE}${path}`;
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || '';

  if (!html.includes(`<link rel="canonical" href="${canonical}"`)) {
    throw new Error(`check-prerender: canonical mismatch for ${path}`);
  }
  if (/<div id="root"><\/div>/.test(html)) throw new Error(`check-prerender: empty root for ${path}`);
  if (!/<h1\b[^>]*>\s*[^<\s]/i.test(main)) throw new Error(`check-prerender: missing h1 for ${path}`);
  if (!/<p class="page-intro">\s*[^<\s]/.test(main)) {
    throw new Error(`check-prerender: missing page description for ${path}`);
  }

  const resourceGuide = resourceGuides[path];
  if (resourceGuide) {
    const sectionCount = [...main.matchAll(/<section class="resource-guide-section">/g)].length;
    if (sectionCount !== resourceGuide.sections.length) {
      throw new Error(`check-prerender: resource sections missing or incomplete for ${path}`);
    }
  }

  if (noindexPaths.includes(path)) {
    if (!html.includes('<meta name="robots" content="noindex, follow"')) {
      throw new Error(`check-prerender: missing noindex directive for ${path}`);
    }
    if (sitemapPaths.includes(path)) throw new Error(`check-prerender: noindex route is present in sitemap: ${path}`);
  }
}

for (const path of Object.keys(resourceGuides)) {
  if (!sitemapPaths.includes(path)) throw new Error(`check-prerender: resource guide missing from sitemap: ${path}`);
}

console.log(
  `checked prerendered HTML — ${sitemapPaths.length} indexable routes plus ${noindexPaths.length} policy routes contain canonical, heading and description`,
);
