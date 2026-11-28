import type { CraftIdea } from './craft';

export type AtelierAIPlace = 'workbench' | 'draft';
export type IdeaDrawPrompt = { aim: string; excerpts: string[]; previous: string; avoidTitles: string[] };
type DrawResult = { status: 'ready'; idea: CraftIdea } | { status: 'blocked' | 'busy' | 'duplicate' | 'unavailable' };

const directions = ['変化するのは試し方', '変化するのは人の関わり方', '変化するのは出来事の順番'];

export function ideaExcerpt(text: string, limit = 600): string {
  return Array.from(text.trim()).slice(0, limit).join('');
}

export function readDrawnIdea(result: unknown): CraftIdea | undefined {
  if (!result || typeof result !== 'object' || !('title' in result) || !('body' in result) ||
      typeof result.title !== 'string' || typeof result.body !== 'string') return undefined;
  const title = result.title.trim();
  const body = result.body.trim();
  return title && body && title.length <= 160 && body.length <= 2400 ? { title, body } : undefined;
}

function ideaKey(text: string) { return text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu, ''); }

/** One native request at a time, even when the user closes the card during generation. */
export function createIdeaDraw(generate: (prompt: IdeaDrawPrompt) => Promise<unknown>) {
  let running = false;
  return async function draw({ aim, excerpts, previous, seen, allowed }: {
    aim: string; excerpts: string[]; previous: CraftIdea; seen: readonly CraftIdea[]; allowed: () => boolean;
  }): Promise<DrawResult> {
    if (!allowed()) return { status: 'blocked' };
    if (running) return { status: 'busy' };
    const before = ideaExcerpt(previous.body);
    if (!before) return { status: 'unavailable' };
    const prior = [...seen, previous];
    const direction = directions[seen.length % directions.length];
    running = true;
    try {
      const result = await generate({ aim: ideaExcerpt(`${aim}。${direction}。`, 120),
        excerpts: excerpts.slice(0, 3).map((quote) => ideaExcerpt(quote, 120)).filter(Boolean), previous: before,
        avoidTitles: [...new Set(prior.map(({ title }) => ideaExcerpt(title, 80)).filter(Boolean))].slice(-4) });
      if (!allowed()) return { status: 'blocked' };
      const idea = readDrawnIdea(result);
      if (!idea || !ideaKey(idea.title) || !ideaKey(idea.body)) return { status: 'unavailable' };
      if (prior.some((entry) => ideaKey(entry.title) === ideaKey(idea.title) || ideaKey(entry.body) === ideaKey(idea.body))) {
        return { status: 'duplicate' };
      }
      return { status: 'ready', idea };
    } catch {
      return { status: allowed() ? 'unavailable' : 'blocked' };
    } finally {
      running = false;
    }
  };
}
