import { describe, expect, it } from 'vitest';
import { drawnWithoutAFile } from '../src/cache/drawn-without';
import { STRINGS } from '../src/ui/strings';

/*
 * src/cache/drawn-without.ts: a cached diagram another engine drew without a file it did not find is
 * drawn again, since this engine may have the file (internal/DECISIONS.md D46).
 */

/** The warning a diagram that drew with an error is stored with, in the words render-child puts it in. */
const drew = (error: string, engineId = 'before') => ({ warn: STRINGS.warnRecovered(error), engineId });

describe('drawnWithoutAFile', () => {
	it('is a diagram another engine drew without a package', () => {
		expect(drawnWithoutAFile(drew("LaTeX Error: File `xargs.sty' not found."), 'now')).toBe(true);
	});

	it('is one whose first missing file hides a second, which the error does not name', () => {
		// Only the first error is stored: this diagram may lack xargs too, which this engine has.
		expect(drawnWithoutAFile(drew("LaTeX Error: File `inputenc.sty' not found."), 'now')).toBe(true);
	});

	it("reads TeX's own words for a file too", () => {
		expect(drawnWithoutAFile(drew("I can't find file `tikzlibraryfoo.code.tex'."), 'now')).toBe(true);
	});

	it('is never a diagram this engine drew, or every mount would compile it again', () => {
		expect(drawnWithoutAFile(drew("LaTeX Error: File `xargs.sty' not found.", 'now'), 'now')).toBe(false);
	});

	it('is not a diagram that drew with another error, or with none', () => {
		expect(drawnWithoutAFile(drew('Undefined control sequence.'), 'now')).toBe(false);
		expect(drawnWithoutAFile({ warn: undefined, engineId: 'before' }, 'now')).toBe(false);
	});
});
