import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const configs = ['deploy/Caddyfile.docker', 'deploy/Caddyfile'].map((file) => ({
  file,
  text: readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'),
}));

describe.each(configs)('$file crawler & agent routing', ({ text }) => {
  it('routes AdSense and AI retrieval crawler identities with article crawlers', () => {
    const matcher = text.match(/header_regexp User-Agent[^\n]+/i)?.[0] || '';
    expect(matcher).toMatch(/mediapartners-google/i);
    expect(matcher).toMatch(/google-display-ads-bot/i);
    expect(matcher).toMatch(/oai-searchbot/i);
    expect(matcher).toMatch(/chatgpt-user/i);
    expect(matcher).toMatch(/claude-user/i);
    expect(matcher).toMatch(/perplexitybot/i);
  });

  it('keeps unknown public paths out of the SPA homepage fallback', () => {
    expect(text).toContain('# Unknown public paths and files are served without an SPA fallback');
  });

  it('serves the methodology page from generated HTML', () => {
    const publicPages = text.match(/@publicpage path[^\n]+/)?.[0] || '';
    expect(publicPages).toContain('/methodology');
  });

  it('serves the certificates page as both HTML and Markdown', () => {
    const publicPages = text.match(/@publicpage path[^\n]+/)?.[0] || '';
    const markdownPages = text.match(/@markdownpage \{\n\s*path[^\n]+/)?.[0] || '';
    expect(publicPages).toContain(' /certificates /certificates/ ');
    expect(markdownPages).toContain(' /certificates /certificates/ ');
  });

  it('publishes RFC 8288 Link headers and Vary: Accept for agent discovery', () => {
    expect(text).toContain('rel="api-catalog"');
    expect(text).toContain('rel="service-desc"');
    expect(text).toContain('</llms.txt>; rel="describedby"');
    expect(text).toContain('</.well-known/agent-skills/index.json>; rel="describedby"');
    expect(text).toContain('+Vary "Accept"');
  });

  it('supports Accept: text/markdown negotiation and RFC 9727 api-catalog media type', () => {
    expect(text).toContain('header Accept *text/markdown*');
    expect(text).toContain('try_files {path}index.md {path}/index.md');
    expect(text).toContain('application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"');
  });

  it('keeps open CORS limited to public read assets and never on the admin site block', () => {
    const [publicPart, adminPart] = text.split(/ADMIN_YOUR_DOMAIN|\{\$ADMIN_DOMAIN/);
    expect(publicPart).toContain('Access-Control-Allow-Origin "*"');
    expect(adminPart).not.toContain('Access-Control-Allow-Origin');
  });

  it('isolates /api/sync-calendar to the admin host only', () => {
    const [publicPart, adminPart] = text.split(/ADMIN_YOUR_DOMAIN|\{\$ADMIN_DOMAIN/);
    const privatePath = publicPart.match(/@private path[^\n]+/)?.[0] || '';
    const adminApiPath = adminPart.match(/@adminapi path[^\n]+/)?.[0] || '';
    expect(privatePath).toContain('/api/sync-calendar');
    expect(adminApiPath).toContain('/api/sync-calendar');
  });

  it('returns 410 Gone for permanently removed tools and 301-redirects /interview-guide to /selector', () => {
    const [publicPart] = text.split(/ADMIN_YOUR_DOMAIN|\{\$ADMIN_DOMAIN/);
    const removedPath = publicPart.match(/@removedgone path[^\n]+/)?.[0] || '';
    expect(removedPath).toContain('/branch-stats');
    expect(removedPath).toContain('/official-doc-practice');
    expect(removedPath).toContain('/official-doc-practice/*');
    expect(publicPart).toMatch(/handle @removedgone \{\s*respond 410\s*\}/);
    expect(publicPart).toMatch(/@legacyinterviewguide path \/interview-guide \/interview-guide\//);
    expect(publicPart).toMatch(/handle @legacyinterviewguide \{\s*redir \/selector 301\s*\}/);
  });
});
