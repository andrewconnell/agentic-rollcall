// What every renderer needs to name a source and to count. None of it is
// escaped.
import type { Source, SourceId } from '../types.ts';

/** `parseCatalog` holds a catalog to one entry for each id. */
export function sourceOf(sources: Source[], id: SourceId): Source {
  return sources.find((source) => source.id === id)!;
}

export function count(total: number, noun: string): string {
  return `${total} ${noun}${total === 1 ? '' : 's'}`;
}
