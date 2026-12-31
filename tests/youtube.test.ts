import { parseYouTubeUrl } from '@shared/lib/youtube';
import { describe, expect, it } from 'vitest';

const id = 'F1sJW6nTP6E';

describe('parseYouTubeUrl', () => {
  it.each([
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?list=PL123&v=${id}`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}?si=abc`,
    `https://www.youtube.com/live/${id}`,
    `https://www.youtube.com/embed/${id}`,
  ])('reads the video from %s', (url) => {
    expect(parseYouTubeUrl(url)).toEqual({ id, start: 0, isShort: false });
  });

  it('marks shorts', () => {
    expect(parseYouTubeUrl(`https://www.youtube.com/shorts/${id}`)?.isShort).toBe(true);
  });

  it.each([
    ['90', 90],
    ['90s', 90],
    ['1h2m3s', 3723],
    ['2m', 120],
    ['soon', 0],
  ])('reads a start time of %s', (t, start) => {
    expect(parseYouTubeUrl(`https://youtu.be/${id}?t=${t}`)?.start).toBe(start);
  });

  it.each([
    null,
    '',
    'not a url',
    'https://www.youtube.com/@somechannel',
    'https://www.youtube.com/playlist?list=PL123',
    'https://www.youtube.com/watch?v=short',
    `https://notyoutube.com/watch?v=${id}`,
    `https://example.com/?u=https://youtu.be/${id}`,
  ])('ignores %s', (url) => {
    expect(parseYouTubeUrl(url)).toBeNull();
  });
});
