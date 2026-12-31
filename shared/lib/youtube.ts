export interface YouTubeVideo {
  id: string;
  /** Where the link says to start, in seconds. */
  start: number;
  /** Shorts are portrait. */
  isShort: boolean;
}

const VIDEO_ID = /^[\w-]{11}$/;
const HOSTS = new Set(['youtube.com', 'youtube-nocookie.com']);
const PATH_KINDS = new Set(['shorts', 'embed', 'live', 'v']);

/** Reads `90`, `90s` or `1h2m3s`; anything else is 0. */
function parseStart(value: string | null): number {
  const match = value?.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  if (!match) return 0;
  const [, hours = '0', minutes = '0', seconds = '0'] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/** The video a YouTube link points at, or null for any other link (channels and playlists too). */
export function parseYouTubeUrl(value: string | null | undefined): YouTubeVideo | null {
  if (!value) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;

  const host = url.hostname.replace(/^(www|m|music)\./, '');
  const [first = '', second = ''] = url.pathname.split('/').filter(Boolean);

  let id: string | null = null;
  if (host === 'youtu.be') id = first;
  else if (HOSTS.has(host)) {
    if (first === 'watch') id = url.searchParams.get('v');
    else if (PATH_KINDS.has(first)) id = second;
  }
  if (!id || !VIDEO_ID.test(id)) return null;

  return {
    id,
    start: parseStart(url.searchParams.get('t') ?? url.searchParams.get('start')),
    isShort: host !== 'youtu.be' && first === 'shorts',
  };
}
