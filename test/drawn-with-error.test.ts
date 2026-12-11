import { describe, expect, it } from 'vitest';
import { drawnWithError } from '../src/cache/drawn-with-error';
import { STRINGS } from '../src/ui/strings';

/*
 * src/cache/drawn-with-error.ts: a cached diagram another engine drew after an error is drawn again,
 * since this engine may have what was missing (internal/DECISIONS.md D46, D47).
 */

/** The warning a diagram that drew with an error is stored with, in the words render-child puts it in. */
const drew = (error: string, engineId = 'before') => ({ warn: STRINGS.warnRecovered(error), engineId });

describe('drawnWithError', () => {
	it.each([
		"LaTeX Error: File `xargs.sty' not found.",
		"I can't find file `tikzlibraryfoo.code.tex'.",
		"Package tikz Error: I did not find the tikz library 'dateplot'. I looked for files named",
		"Package pgfkeys Error: I do not know the key '/tikz/smooth monotone'",
	])('is a diagram another engine drew with: %s', (error) => {
		expect(drawnWithError(drew(error), 'now')).toBe(true);
	});

	it('is one whose error is not the only thing said of it', () => {
		const warn = [STRINGS.warnDegraded('svgo'), STRINGS.warnRecovered('Undefined control sequence.')];
		expect(drawnWithError({ warn: warn.join('; '), engineId: 'before' }, 'now')).toBe(true);
	});

	it('is never a diagram this engine drew, or every mount would compile it again', () => {
		expect(drawnWithError(drew("LaTeX Error: File `xargs.sty' not found.", 'now'), 'now')).toBe(false);
	});

	it('is not a diagram TeX drew without an error, whatever else is said of it', () => {
		expect(drawnWithError({ warn: undefined, engineId: 'before' }, 'now')).toBe(false);
		expect(
			drawnWithError({ warn: STRINGS.warnSanitized('a script', 0), engineId: 'before' }, 'now'),
		).toBe(false);
	});
});
