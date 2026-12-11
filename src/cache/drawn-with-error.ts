import type { Artifact } from '../types';
import { STRINGS } from '../ui/strings';

/**
 * Whether another engine drew a cached diagram after an error of TeX's, so that this one, which may not
 * stumble, should draw it again (internal/DECISIONS.md D46, D47).
 *
 * TeX goes on past most errors, and the diagram is drawn as far as it goes, with the error under it, and
 * stored. When a release adds the package that was missing, or brings one that knows the key, it would
 * go on being shown as it was until its block was edited, since the cache key holds what the engine
 * draws for diagrams that drew right (cache/key.ts OUTPUT_REVISION).
 *
 * Until 0.3.0 only a file not found counted, by the two ways TeX and LaTeX say it. TikZ says it in a
 * third, "I did not find the tikz library", and TeX Live 2026 mended errors that are about no file at
 * all. Each of these diagrams is drawn again once, by each engine that differs from the one before, and
 * they are few. Never one this engine drew, or every mount would compile it again.
 */
export function drawnWithError(artifact: Pick<Artifact, 'warn' | 'engineId'>, engineId: string): boolean {
	return artifact.engineId !== engineId && (artifact.warn?.includes(STRINGS.warnRecovered('')) ?? false);
}
