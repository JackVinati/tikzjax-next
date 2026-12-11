// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { drawPatternsOut, EXPORT_TILES } from '../src/svg/patterns';
import { parseSvg, serializeSvg } from '../src/svg/serialize';
import { readText } from './support/read-text';

/*
 * Patterns drawn as their own paths, for a PDF and for a saved file (src/svg/patterns.ts). The input is
 * what the engine writes, from the golden corpus. That the result looks the same was seen in Chromium;
 * here is what it is made of.
 */

const golden = (name: string): Element =>
	parseSvg(readText(`test/fixtures/golden/${name}.svg`)).documentElement;

/** The references in an SVG that lead nowhere in it. */
const dangling = (svg: Element): string[] => {
	const text = serializeSvg(svg.ownerDocument as XMLDocument);
	const ids = new Set([...text.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
	return [...text.matchAll(/(?:url\(|href=")#([^")]+)/g)]
		.map((m) => m[1] ?? '')
		.filter((id) => !ids.has(id));
};

/** One square of 10 by 10 with a pattern of a dot in every tile of 4 by 4, as pgf-driver.def writes it. */
const square = (shape = '<path d=" M 0.0 0.0 L 0.0 10.0 L 10.0 10.0 L 10.0 0.0 Z  "/>', code = ''): Element =>
	parseSvg(
		'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><g stroke="#000">' +
			'<pattern id="u1" xlink:href="#p1"><g stroke="#00f" fill="#00f"><use xlink:href="#s1"/></g></pattern>' +
			`<defs><g id="s1" transform="translate(0.0,0.0)" stroke-width="1">${code || '<path d="M 1.0 1.0 h 2.0 v 2.0 h -2.0 Z"/>'}</g>` +
			'<pattern id="p1" patternUnits="userSpaceOnUse" width="4.0" height="4.0" patternTransform="matrix(1.0 0.0 0.0 1.0 0.0 0.0) translate(0.0,0.0)"/></defs>' +
			`<g fill="url(#u1)" fill-opacity="0.5">${shape}</g></g></svg>`,
	).documentElement;

describe('patterns drawn out', () => {
	it('repeats the paths of the tile over the shape, in one path, clipped to the shape', () => {
		const svg = square();
		expect(drawPatternsOut(svg, EXPORT_TILES)).toBe(1);

		const filling = svg.querySelector('g[clip-path]');
		const dots = filling?.querySelector('path');
		// Tiles at 0, 4 and 8 each way reach a square of 10.
		expect(dots?.getAttribute('d')?.match(/M/g)).toHaveLength(9);
		expect(dots?.getAttribute('d')).toContain('M9 9h2v2h-2Z');
		expect(filling?.getAttribute('opacity')).toBe('0.5');
		expect(filling?.firstElementChild?.getAttribute('fill')).toBe('#00f');
		expect(dangling(svg)).toEqual([]);
	});

	it('leaves the outline over it, and no pattern', () => {
		const svg = square();
		drawPatternsOut(svg, EXPORT_TILES);
		const group = svg.querySelector('g[fill-opacity]');
		expect(Array.from(group?.children ?? [], (el) => el.localName)).toEqual(['defs', 'g', 'path']);
		expect(group?.lastElementChild?.getAttribute('fill')).toBe('none');
		expect(svg.querySelector('pattern')).toBeNull();
		expect(svg.querySelector('#s1')).toBeNull();
	});

	it.each([
		['patterns', 1],
		['pattern-tiles', 9],
	])('draws out every pattern of %s', (name, shapes) => {
		const svg = golden(name);
		expect(drawPatternsOut(svg, EXPORT_TILES)).toBe(shapes);
		expect(svg.querySelector('pattern')).toBeNull();
		expect(svg.querySelector('use')).toBeNull();
		expect(svg.outerHTML).not.toContain('NaN');
		expect(dangling(svg)).toEqual([]);
	});

	it('draws no tile between the pieces of a shape, as between the bars of a plot', () => {
		const svg = square('<path d="M 0 0 h 3 v 3 h -3 Z M 800 0 h 3 v 3 h -3 Z"/>');
		expect(drawPatternsOut(svg, 20)).toBe(1);
		expect(svg.querySelector('g[clip-path] path')?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
	});

	it('keeps the pattern of a shape that would take too many tiles', () => {
		const svg = square();
		expect(drawPatternsOut(svg, 8)).toBe(0);
		expect(svg.querySelector('pattern')).not.toBeNull();
		expect(svg.querySelector('path[fill="none"]')).toBeNull();
	});

	it.each([
		['a circle in the tile', undefined, '<circle r="1"/>'],
		['a command pgf does not write', '<path d="M 0 0 A 5 5 0 0 1 10 10 Z"/>', undefined],
		['a path that says nothing', '<path d="  "/>', undefined],
		[
			'a shape with a transform of its own',
			'<path transform="scale(2)" d="M 0 0 L 9 9 L 0 9 Z"/>',
			undefined,
		],
	])('keeps the pattern where it finds %s', (_, shape, code) => {
		const svg = square(shape, code);
		expect(drawPatternsOut(svg, EXPORT_TILES)).toBe(0);
		expect(svg.querySelector('pattern')).not.toBeNull();
	});

	it.each(['basic', 'shading', 'tikz-cd', 'pgfplots-axis'])(
		'does nothing to %s, which has none',
		(name) => {
			const svg = golden(name);
			const before = svg.outerHTML;
			expect(drawPatternsOut(svg, EXPORT_TILES)).toBe(0);
			expect(svg.outerHTML).toBe(before);
		},
	);
});
