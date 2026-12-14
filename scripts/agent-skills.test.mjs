import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isPublicPathEnabled } from '../src/data/publicFeatures.ts';
import { scoresData } from '../src/data/scoresData.ts';
import { venuesData } from '../src/data/venuesData.ts';
import { EXAM_VENUES } from '../src/data/examVenues.ts';
import { VENUE_REPORTS } from '../src/data/venues.ts';

const SITE_ORIGIN = 'https://bank-interview-advisor.com';
const indexPath = new URL('../public/.well-known/agent-skills/index.json', import.meta.url);
const apiCatalogPath = new URL('../public/.well-known/api-catalog', import.meta.url);
const mcpCardPath = new URL('../public/.well-known/mcp/server-card.json', import.meta.url);
const openapiPath = new URL('../public/openapi.json', import.meta.url);
const llmsPath = new URL('../public/llms.txt', import.meta.url);
const robotsPath = new URL('../public/robots.txt', import.meta.url);
const banksDataPath = new URL('../public/banks-data.json', import.meta.url);

function parseFrontmatter(markdown) {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) return null;
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    if (kv) fields[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return fields;
}

describe('agent-friendly discovery, specs, and lightweight JSON feeds', () => {
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));

  it('publishes a valid v0.2.0 agent-skills index with matching SHA-256 digests', () => {
    expect(index.$schema).toBe('https://schemas.agentskills.io/discovery/0.2.0/schema.json');
    expect(Array.isArray(index.skills)).toBe(true);
    expect(index.skills.length).toBeGreaterThan(0);

    for (const skill of index.skills) {
      expect(skill.name).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(skill.name.length).toBeLessThanOrEqual(64);
      expect(skill.type).toBe('skill-md');
      expect(skill.description.length).toBeGreaterThan(20);
      expect(skill.url).toMatch(/^\/\.well-known\/agent-skills\/[a-z0-9-]+\/SKILL\.md$/);

      const skillFile = new URL(`../public${skill.url}`, import.meta.url);
      const rawBytes = readFileSync(skillFile);
      const actualDigest = `sha256:${createHash('sha256').update(rawBytes).digest('hex')}`;
      expect(skill.digest).toBe(actualDigest);

      const text = rawBytes.toString('utf8');
      expect(text.split(/\r?\n/).length).toBeLessThanOrEqual(500);
      const fm = parseFrontmatter(text);
      expect(fm).not.toBeNull();
      expect(fm.name).toBe(skill.name);
      expect(fm.description).toBe(skill.description);
    }
  });

  it('publishes RFC 9727 api-catalog and OpenAPI 3.1 covering all public read endpoints', () => {
    const catalog = JSON.parse(readFileSync(apiCatalogPath, 'utf8'));
    expect(Array.isArray(catalog.linkset)).toBe(true);
    const anchors = catalog.linkset.map((item) => item.anchor);
    expect(anchors).toEqual(
      expect.arrayContaining([
        `${SITE_ORIGIN}/api/calendar`,
        `${SITE_ORIGIN}/data/scores.v1.json`,
        `${SITE_ORIGIN}/data/interviews.v1.json`,
        `${SITE_ORIGIN}/data/venues.v1.json`,
        `${SITE_ORIGIN}/mcp`,
      ]),
    );
    for (const item of catalog.linkset) {
      if (item.anchor === `${SITE_ORIGIN}/mcp`) {
        expect(item['service-desc']?.[0]?.href).toBe(`${SITE_ORIGIN}/.well-known/mcp/server-card.json`);
        expect(item.status?.[0]?.href).toBe(`${SITE_ORIGIN}/mcp/health`);
      } else {
        expect(item['service-desc']?.[0]?.href).toBe(`${SITE_ORIGIN}/openapi.json`);
      }
      expect(item['service-doc']?.length).toBeGreaterThan(0);
    }

    const mcpCard = JSON.parse(readFileSync(mcpCardPath, 'utf8'));
    expect(mcpCard.endpoint).toBe(`${SITE_ORIGIN}/mcp`);
    expect(mcpCard.transport?.type).toBe('streamable-http');
    expect(mcpCard.authentication?.required).toBe(false);
    expect(mcpCard.tools?.map((t) => t.name)).toEqual(
      expect.arrayContaining([
        'list_recruitments',
        'compare_score',
        'draw_interview_questions',
        'get_venue_info',
        'estimate_salary',
      ]),
    );

    const openapi = JSON.parse(readFileSync(openapiPath, 'utf8'));
    expect(openapi.openapi).toBe('3.1.0');
    expect(openapi.security).toEqual([]);
    for (const path of Object.keys(openapi.paths)) {
      const normalized = path.replace(/\{[^}]+\}/g, '1');
      expect(isPublicPathEnabled(normalized), `OpenAPI references paused path ${path}`).toBe(true);
      expect(Object.keys(openapi.paths[path])).toEqual(['get']);
    }
    expect(Object.keys(openapi.paths)).toEqual(
      expect.arrayContaining([
        '/api/calendar',
        '/api/ratings',
        '/api/comments/{questionId}',
        '/data/scores.v1.json',
        '/data/interviews.v1.json',
        '/data/venues.v1.json',
      ]),
    );
  });

  it('declares Content-Signal in robots.txt and keeps llms.txt / SKILL.md free of paused routes', () => {
    const robots = readFileSync(robotsPath, 'utf8');
    expect(robots).toMatch(/^Content-Signal:\s*search=yes,\s*ai-input=yes,\s*ai-train=(?:yes|no)$/m);
    expect(robots).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);

    const llmsText = readFileSync(llmsPath, 'utf8');
    expect(llmsText).toContain(`${SITE_ORIGIN}/data/scores.v1.json`);
    expect(llmsText).toContain(`${SITE_ORIGIN}/data/venues.v1.json`);
    expect(llmsText).toContain(`${SITE_ORIGIN}/.well-known/agent-skills/index.json`);
    expect(llmsText).toContain(`${SITE_ORIGIN}/.well-known/mcp/server-card.json`);
    expect(llmsText).toContain(`${SITE_ORIGIN}/.well-known/api-catalog`);
    expect(llmsText).toContain(`${SITE_ORIGIN}/openapi.json`);
    expect(llmsText).toContain(`${SITE_ORIGIN}/mcp`);

    const docs = [
      { label: 'public/llms.txt', content: llmsText },
      ...index.skills.map((skill) => ({
        label: `public${skill.url}`,
        content: readFileSync(new URL(`../public${skill.url}`, import.meta.url), 'utf8'),
      })),
    ];

    for (const { label, content } of docs) {
      for (const [, rawUrl] of content.matchAll(/https:\/\/bank-interview-advisor\.com(\/[^\s)`"']*)/g)) {
        const pathname = rawUrl.replace(/[.,;!?]+$/, '');
        expect(isPublicPathEnabled(pathname), `${label} references paused path ${pathname}`).toBe(true);
      }
    }
  });

  it('derives lightweight scores.v1.json without map geometry', () => {
    const rawBanks = JSON.parse(readFileSync(banksDataPath, 'utf8'));
    expect(scoresData).not.toHaveProperty('map');
    expect(scoresData.meta).toEqual(rawBanks.meta);
    expect(scoresData.regionToCounty).toEqual(rawBanks.regionToCounty);
    expect(scoresData.banks).toEqual(rawBanks.banks);
    expect(Buffer.byteLength(JSON.stringify(scoresData))).toBeLessThan(60_000);
  });

  it('derives venues.v1.json with all exam venues and accurate absence totals', () => {
    expect(venuesData.examVenues).toHaveLength(EXAM_VENUES.length);
    expect(venuesData.reports).toHaveLength(VENUE_REPORTS.length);
    for (const [i, src] of VENUE_REPORTS.entries()) {
      const out = venuesData.reports[i];
      expect(out.reportId).toBe(src.id);
      const absents = src.sessions.map((s) => s.absent).filter((n) => typeof n === 'number');
      expect(out.reportedAbsentTotal).toBe(absents.length ? absents.reduce((a, b) => a + b, 0) : null);
      // Interview question text belongs in interviews.v1.json, not duplicated here.
      expect(JSON.stringify(out)).not.toContain('"questions":');
    }
  });
});
