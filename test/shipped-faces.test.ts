/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { DRAWN_FROM_BUNDLE } from '../engine-src/metrics';

/*
 * What the committed engine ships for the fonts dvi2html has no metrics for, pinned so that the
 * fixture notes, the comments and the README stay true of it. A font is drawn when both its metrics
 * and its face are there and engine-src/metrics.ts names it, and refused by name otherwise. A rebuild
 * that changes any of this fails here, and the notes have to change with it.
 */

// Vite's glob, not node:fs, as in preflight.test.ts: only the file NAMES are used.
const names = (paths: Record<string, unknown>, suffix: string): Set<string> =>
	new Set(Object.keys(paths).map((path) => path.slice(path.lastIndexOf('/') + 1, -suffix.length)));

const FACES = names(import.meta.glob('../engine-build/out/dist/fonts/*.woff2'), '.woff2');
const METRICS = names(import.meta.glob('../engine-build/out/dist/tex_files/*.tfm.gz'), '.tfm.gz');

describe('the font faces the engine ships', () => {
	it('has a real font set to test against', () => {
		expect(FACES.size).toBeGreaterThan(100);
		expect(FACES.has('cmr10')).toBe(true);
	});

	// \mathfrak and its bold, the Euler script and its bold, and \mathscr, in the three sizes of each.
	it.each(['eufm', 'eufb', 'eusm', 'eusb', 'rsfs'])(
		'has %s whole: metrics, face and leave to use them',
		(font) => {
			for (const size of ['5', '7', '10']) {
				expect(METRICS.has(`${font}${size}`), `${font}${size}.tfm`).toBe(true);
				expect(FACES.has(`${font}${size}`), `${font}${size}.woff2`).toBe(true);
				expect(DRAWN_FROM_BUNDLE.test(`${font}${size}`), font + size).toBe(true);
			}
		},
	);

	it('lets dvi2html measure no font with bundled metrics that has no face', () => {
		for (const font of METRICS)
			if (DRAWN_FROM_BUNDLE.test(font)) expect(FACES.has(font), font).toBe(true);
	});

	it('ships no TS1 face, which is why the worker draws TS1 symbols from Computer Modern', () => {
		expect(METRICS.has('tcrm1000')).toBe(true);
		expect(DRAWN_FROM_BUNDLE.test('tcrm1000')).toBe(false);
		expect([...FACES].filter((face) => face.startsWith('tc'))).toEqual([]);
		// What engine-src/ts1-shim.ts draws them with, measured on the ts1-symbols fixture, and on
		// ts1-currency the £ of the upright italic and the italic.
		for (const face of ['cmsy10', 'cmsy7', 'cmmi10', 'cmr7', 'cmu10', 'cmti10'])
			expect(FACES.has(face)).toBe(true);
	});
});
