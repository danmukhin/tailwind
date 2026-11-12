import { haversineKm } from '@tw/shared';
import type { FastifyPluginAsync } from 'fastify';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import { config } from '../config.ts';

/** A place worth mentioning to someone looking out the window. */
export interface Landmark {
  id: number;
  title: string;
  extract: string;
  lat: number;
  lon: number;
  thumb: string | null;
  /** Article length in bytes; bigger usually means more notable. */
  size: number;
}

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lon: z.coerce.number().min(-180).max(180),
});

/** Results are cached per ~2 km grid cell for a week, so Wikipedia sees few requests. */
const GRID_DEG = 0.02;
const CACHE_S = 7 * 24 * 3600;

/** Titles that are rarely interesting from 30,000 ft. */
const BORING =
  /\b(station|stop|street|road|avenue|boulevard|interstate|highway|route \d|school|elementary|academy|apartments|cemetery|post office|historic district|battle of|festival|precinct|township|census)\b/i;

interface WikiPage {
  pageid: number;
  title: string;
  length?: number;
  extract?: string;
  coordinates?: { lat: number; lon: number }[];
  thumbnail?: { source: string };
}

async function wiki(params: Record<string, string>) {
  const url = new URL('https://en.wikipedia.org/w/api.php');
  Object.entries({ action: 'query', format: 'json', formatversion: '2', ...params }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, { headers: { 'User-Agent': config.WIKI_USER_AGENT }, signal: AbortSignal.timeout(8000) });
  const body = (await res.json()) as { query?: { pages?: WikiPage[] } };
  return body.query?.pages ?? [];
}

/**
 * Two steps: the 100 nearest articles (size and coordinates), then intros and photos for the
 * 15 most notable. Article length is a decent proxy for notability, so the Gateway Arch wins
 * over a light-rail stop next to it.
 */
async function fetchLandmarks(lat: number, lon: number): Promise<Landmark[]> {
  const near = await wiki({
    generator: 'geosearch',
    ggscoord: `${lat}|${lon}`,
    ggsradius: '10000',
    ggslimit: '100',
    prop: 'info|coordinates',
    colimit: '100',
  });
  const top = near
    .filter((p) => p.coordinates?.[0] && !BORING.test(p.title))
    .sort((a, b) => (b.length ?? 0) - (a.length ?? 0))
    .slice(0, 15);
  if (top.length === 0) return [];

  const intros = await wiki({
    pageids: top.map((p) => p.pageid).join('|'),
    prop: 'extracts|pageimages',
    exintro: '1',
    explaintext: '1',
    // Characters, not sentences: Wikipedia's own splitter stops at "St." in "St. Louis".
    exchars: '400',
    exlimit: '20',
    piprop: 'thumbnail',
    pithumbsize: '240',
  });
  const introById = new Map(intros.map((p) => [p.pageid, p.extract ?? '']));
  const thumbById = new Map(intros.map((p) => [p.pageid, p.thumbnail?.source ?? null]));

  return top
    .filter((p) => (introById.get(p.pageid) ?? '').length > 40)
    .map((p) => ({
      id: p.pageid,
      title: p.title,
      extract: firstSentence(introById.get(p.pageid)!),
      lat: p.coordinates![0]!.lat,
      lon: p.coordinates![0]!.lon,
      thumb: thumbById.get(p.pageid) ?? null,
      size: p.length ?? 0,
    }));
}

export const landmarkRoutes: FastifyPluginAsync<{ redis: Redis }> = async (app, { redis }) => {
  /** Notable places within ~10 km of a point, nearest first (Wikipedia geosearch, cached). */
  app.get('/landmarks', async (req, reply) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid query' });
    const lat = Math.round(parsed.data.lat / GRID_DEG) * GRID_DEG;
    const lon = Math.round(parsed.data.lon / GRID_DEG) * GRID_DEG;
    const key = `landmarks:${lat.toFixed(2)},${lon.toFixed(2)}`;

    const cached = await redis.get(key);
    let items: Landmark[];
    if (cached) {
      items = JSON.parse(cached) as Landmark[];
    } else {
      try {
        items = await fetchLandmarks(lat, lon);
      } catch (err) {
        req.log.warn({ err }, 'wikipedia geosearch failed');
        return { items: [] };
      }
      await redis.set(key, JSON.stringify(items), 'EX', CACHE_S);
    }

    // Nearest to the requested point (not the grid cell), places with photos first among ties.
    const here = parsed.data;
    return {
      items: items
        .map((i) => ({ ...i, km: haversineKm(here.lat, here.lon, i.lat, i.lon) }))
        .sort((a, b) => a.km - b.km)
        .slice(0, 12),
    };
  });
};

const ABBREVIATIONS = /(?:^|[\s(])(St|Mt|Ft|Dr|Mr|Mrs|Ms|Jr|Sr|Inc|Co|No|U\.S|D\.C|approx|est)\.$/i;

/** First sentence (not fooled by "St." or "U.S."), capped, so captions stay short. */
function firstSentence(text: string) {
  const s = text.replace(/\s+/g, ' ').trim();
  const re = /[.!?](?=\s+[A-Z"(]|$)/g;
  let end = -1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index < 30 || ABBREVIATIONS.test(s.slice(0, m.index + 1))) continue;
    end = m.index;
    break;
  }
  const one = end > 0 ? s.slice(0, end + 1) : s;
  return one.length > 220 ? `${one.slice(0, 217).trimEnd()}…` : one;
}
