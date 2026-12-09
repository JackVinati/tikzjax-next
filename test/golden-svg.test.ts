// @vitest-environment happy-dom
/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { parseSvg } from '../src/svg/serialize';
import { readText } from './support/read-text';

/*
 * Every SVG the golden corpus records is one document the plugin's parser takes.
 *
 * The corpus is what the engine and the patched dvi2html draw for each fixture, and the plugin
 * parses what the worker sends before anything else touches it. Two fixtures came out of dvi2html as
 * something no parser takes, an empty tikz-cd cell and two pictures in one block, and failed in the
 * plugin while the corpus recorded them without complaint (internal/DECISIONS.md D43). A fixture
 * that draws nothing records no SVG, or an empty one, and has nothing to parse.
 */
const SVGS = Object.keys(import.meta.glob('./fixtures/golden/*.svg'))
	.map((path) => ({
		name: path.slice(path.lastIndexOf('/') + 1, -'.svg'.length),
		text: readText(`test${path.slice(1)}`),
	}))
	.filter(({ text }) => text.includes('<svg'));

describe('the golden SVGs', () => {
	it('include the fixtures that did not parse before', () => {
		expect(SVGS.map(({ name }) => name)).toEqual(
			expect.arrayContaining(['basic', 'tikz-cd', 'tikz-cd-empty-cell', 'two-pictures']),
		);
	});

	it.each(SVGS)('$name parses as one SVG document', ({ text }) => {
		expect(parseSvg(text).documentElement.localName).toBe('svg');
	});
});
