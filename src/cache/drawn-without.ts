import type { Artifact } from '../types';

/** TeX's and LaTeX's words for a file they did not find, as engine-src/worker.ts reads them. */
const NOT_FOUND = /(?:I can't find file|LaTeX Error: File)\s*[`'"]/;

/**
 * Whether another engine drew a cached diagram without a file it could not find, so that this one,
 * which may have the file, should draw it again (internal/DECISIONS.md D46).
 *
 * A diagram whose preamble names a package the engine does not have is drawn without it, with TeX's
 * error under it, and stored: "LaTeX Error: File `xargs.sty' not found." When a release adds the
 * package, it would go on being shown as it was until its block was edited, since the cache key
 * holds what the engine draws for diagrams that drew right (cache/key.ts OUTPUT_REVISION), which a
 * package more does not change.
 *
 * Whatever file the error names, not only one this engine has: TeX stops to say one error at a time
 * and only the first is stored, so a diagram that lacked two packages names the first of them, and
 * the new one may be the second. Each of these diagrams is drawn again once, by each engine that
 * differs from the one before, and they are few: a diagram that drew with no error, or with another
 * one, is not among them. Never one this engine drew, or every mount would compile it again.
 */
export function drawnWithoutAFile(artifact: Pick<Artifact, 'warn' | 'engineId'>, engineId: string): boolean {
	return artifact.warn !== undefined && artifact.engineId !== engineId && NOT_FOUND.test(artifact.warn);
}
