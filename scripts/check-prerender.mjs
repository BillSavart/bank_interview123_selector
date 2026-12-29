import { createHash } from 'node:crypto';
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
if (!/^Content-Signal:\s*search=yes,\s*ai-input=yes,/m.test(robots)) {
  throw new Error('check-prerender: missing Content-Signal directive in robots.txt');
}
for (const path of ['/selector', '/calendar', '/scores-map', '/certificates', '/venues', '/experience', '/salary', '/number-trainer', '/check-game']) {
  const enabled = isPublicPathEnabled(path);
  if (sitemapPaths.includes(path) !== enabled || existsSync(join(DIST, path, 'index.html')) !== enabled) {
    throw new Error(`check-prerender: incorrect public visibility for ${path}`);
  }
}

const expectedJsonLdTypes = {
  '/': 'WebSite',
  '/calendar': 'Dataset',
  '/scores-map': 'Dataset',
  '/selector': 'Dataset',
  '/venues': 'Dataset',
};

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
  if (!html.includes('rel="alternate" type="text/markdown" href="/llms.txt"')) {
    throw new Error(`check-prerender: missing llms.txt alternate link for ${path}`);
  }
  if (/<div id="root"><\/div>/.test(html)) throw new Error(`check-prerender: empty root for ${path}`);
  if (!/<h1\b[^>]*>\s*[^<\s]/i.test(main)) throw new Error(`check-prerender: missing h1 for ${path}`);
  if (!/<p class="page-intro">\s*[^<\s]/.test(main)) {
    throw new Error(`check-prerender: missing page description for ${path}`);
  }

  const expectedType = expectedJsonLdTypes[path];
  if (expectedType) {
    const jsonLdBlocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((match) => JSON.parse(match[1]));
    const matchedSchema = jsonLdBlocks.find((block) => block['@type'] === expectedType);
    if (!matchedSchema) {
      throw new Error(`check-prerender: missing ${expectedType} JSON-LD for ${path}`);
    }
    if (expectedType === 'Dataset') {
      const descLen = typeof matchedSchema.description === 'string' ? [...matchedSchema.description.trim()].length : 0;
      if (descLen < 50 || descLen > 5000) {
        throw new Error(`check-prerender: Dataset description length out of range (${descLen}) for ${path}`);
      }
      if (matchedSchema.license !== `${BASE}/terms`) {
        throw new Error(`check-prerender: Dataset license mismatch (${matchedSchema.license}) for ${path}`);
      }
    }
  }

  const mdFile = path === '/' ? join(DIST, 'index.md') : join(DIST, path.slice(1), 'index.md');
  const md = await readFile(mdFile, 'utf8');
  if (!md.startsWith('# ')) throw new Error(`check-prerender: invalid Markdown mirror for ${path}`);
  for (const [, urlPath] of md.matchAll(/https:\/\/bank-interview-advisor\.com(\/[^\s)`"']*)/g)) {
    if (!isPublicPathEnabled(urlPath.replace(/[.,;!?]+$/, ''))) {
      throw new Error(`check-prerender: Markdown mirror ${path} links to paused ${urlPath}`);
    }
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

// Verify lightweight public JSON feeds emitted by Vite.
const scoresRaw = await readFile(join(DIST, 'data/scores.v1.json'), 'utf8');
const scoresJson = JSON.parse(scoresRaw);
if ('map' in scoresJson || scoresJson.banks?.length !== 8 || Buffer.byteLength(scoresRaw) >= 60_000) {
  throw new Error('check-prerender: dist/data/scores.v1.json is missing banks, contains map geometry, or is oversized');
}
const venuesJson = JSON.parse(await readFile(join(DIST, 'data/venues.v1.json'), 'utf8'));
if (!venuesJson.examVenues?.length || !venuesJson.reports?.length) {
  throw new Error('check-prerender: dist/data/venues.v1.json is incomplete');
}

// Verify RFC 9727 API catalog, MCP server card, OpenAPI spec, and Agent Skills discovery artifacts.
const apiCatalog = JSON.parse(await readFile(join(DIST, '.well-known/api-catalog'), 'utf8'));
if (!Array.isArray(apiCatalog.linkset) || apiCatalog.linkset.length < 5) {
  throw new Error('check-prerender: dist/.well-known/api-catalog is invalid');
}
const mcpCard = JSON.parse(await readFile(join(DIST, '.well-known/mcp/server-card.json'), 'utf8'));
if (mcpCard.endpoint !== `${BASE}/mcp` || !Array.isArray(mcpCard.tools) || mcpCard.tools.length < 3) {
  throw new Error('check-prerender: dist/.well-known/mcp/server-card.json is invalid');
}
const openapi = JSON.parse(await readFile(join(DIST, 'openapi.json'), 'utf8'));
if (!openapi.openapi?.startsWith('3.1') || !openapi.paths?.['/api/calendar'] || !openapi.paths?.['/data/scores.v1.json']) {
  throw new Error('check-prerender: dist/openapi.json is invalid');
}

const skillsIndex = JSON.parse(await readFile(join(DIST, '.well-known/agent-skills/index.json'), 'utf8'));
for (const skill of skillsIndex.skills ?? []) {
  const skillBytes = await readFile(join(DIST, skill.url.slice(1)));
  const digest = `sha256:${createHash('sha256').update(skillBytes).digest('hex')}`;
  if (skill.digest !== digest) {
    throw new Error(`check-prerender: digest mismatch for ${skill.url} (expected ${skill.digest}, got ${digest})`);
  }
}
const canonicalSkill = await readFile(join(DIST, '.well-known/agent-skills/bank-interview-advisor/SKILL.md'));
const rootSkill = await readFile(join(DIST, 'skill.md'));
if (!canonicalSkill.equals(rootSkill)) {
  throw new Error('check-prerender: dist/skill.md does not match canonical SKILL.md');
}

console.log(
  `checked prerendered HTML + Markdown + agent feeds — ${sitemapPaths.length} indexable routes plus ${noindexPaths.length} policy routes verified`,
);
