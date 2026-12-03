import { adoptCraft } from '../domain/plus/atelier';
import { createCollectionWork, defaultWorkLayout, latestWorkAssembly } from '../domain/plus/collection';
import { composeCraft, craftPart } from '../domain/plus/craft';
import { insightMaterials, rankInsights, shortlistInsights } from '../domain/plus/insights';
import { indexMap } from '../domain/plus/map';
import { initialStudioPreferences } from '../domain/plus/studio';
import type { PlusGuideDestination, PlusMapPattern } from '../plus/plusGuide';
import { emptyStoreV3 } from './gardenV3Model';
import { GardenV3Writer } from './gardenV3Writer';
import { buildPlusExample, buildStudioExample } from './plusExample';
import { buildPlusMapExample } from './plusMapExample';

export const reviewWorkId = 'example-review-work-revision';
const materialIds = ['example-0', 'example-2'];

export function buildPlusReviewExample(destination: PlusGuideDestination, pattern?: PlusMapPattern) {
  const map = destination === 'map' && pattern ? buildPlusMapExample(pattern) : undefined;
  const { seeds, connections } = map ?? (destination === 'map' || destination === 'stars' ? buildPlusExample() : buildStudioExample());
  const garden = { ...emptyStoreV3(), seeds, connections, studioPreferences: { ...initialStudioPreferences,
    palette: map?.palette ?? initialStudioPreferences.palette,
    layout: destination === 'stars' ? 'constellation' as const : 'radial' as const } };
  if (map) return { garden, craft: undefined };
  const plan = shortlistInsights(indexMap(seeds, connections), garden, materialIds[0]);
  const pair = plan && rankInsights(plan).find(({ to }) => to.id === materialIds[1]);
  const parts = pair ? insightMaterials(pair) : [];
  const craft = { seedIds: parts.map(({ seed }) => seed.id), excerpts: parts.map(({ excerpt }) => excerpt) };
  if (destination !== 'works') return { garden, craft };

  const candidate = composeCraft(parts.map(({ seed, excerpt }) => craftPart(seed, excerpt)), 'experience');
  if (!candidate) return { garden, craft };
  const at = new Date().toISOString();
  const saved = adoptCraft({ id: 'example-review-craft', target: { projectId: 'example-review-project', branchId: 'example-review-branch', expected: 0 },
    create: true, candidate, saveVersion: true, at }).apply(garden);
  if ('rejected' in saved || !saved.atelierRevisions[0]) return { garden, craft };
  const source = saved.atelierRevisions[0];
  const work = createCollectionWork({ itemId: 'example-review-work', revisionId: reviewWorkId, atelierRevisionId: source.id,
    title: candidate.title, text: '書き出しが浮かばない日は、帰り道の写真を一枚だけ開いてみる。',
    at, layout: { ...defaultWorkLayout, includeSources: true }, materialSnapshotIds: [], assembly: latestWorkAssembly(saved, source) }).apply(saved);
  return { garden: 'rejected' in work ? saved : work, craft };
}

export function createPlusReviewWriter(destination: PlusGuideDestination, pattern?: PlusMapPattern) {
  const initial = buildPlusReviewExample(destination, pattern);
  const values = new Map<string, string>();
  const writer = new GardenV3Writer({
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { values.set(key, value); },
    removeItem: async (key) => { values.delete(key); },
    multiRemove: async (keys) => { for (const key of keys) values.delete(key); },
    getAllKeys: async () => [...values.keys()],
  }, initial.garden);
  return { writer, craft: initial.craft };
}
