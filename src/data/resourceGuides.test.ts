import { describe, expect, it } from 'vitest';
import resourceGuidesJson from './resource-guides.json';

const guide = resourceGuidesJson['/methodology'];

describe('methodology resource', () => {
  it('defines the methodology route', () => {
    expect(Object.keys(resourceGuidesJson)).toEqual(['/methodology']);
  });

  it('is substantial, structured and internally linked', () => {
    const text = [
      guide.title,
      guide.intro,
      ...guide.sections.flatMap((section) => [section.heading, ...section.paragraphs, ...(section.bullets || [])]),
    ].join('');

    expect(guide.sections.length).toBeGreaterThanOrEqual(6);
    expect(text.length).toBeGreaterThanOrEqual(1000);
    expect(guide.related.length).toBeGreaterThanOrEqual(3);
    expect(guide.reviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
