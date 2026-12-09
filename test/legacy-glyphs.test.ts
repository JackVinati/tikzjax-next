/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { BOUNDS_RULE } from '../src/block/mount';
import { legacyGlyphsToCurrent, NOT_SHIPPED, withCurrentGlyphs } from '../src/cache/legacy-glyphs';
import { artifact } from './stubs/processor';

/*
 * src/cache/legacy-glyphs.ts moves the characters of a diagram taken from the previous plugin's
 * cache to the codes this plugin's faces draw them at (internal/DECISIONS.md D44, issues #15 and
 * #16). That every character of every face lands where the patched dvi2html would put it is held in
 * test/dvi2html-patch.test.ts, which runs dvi2html; this holds the markup.
 */

/** A `<text>` as the previous plugin's dvi2html wrote it. */
const text = (face: string, content: string): string =>
	`<text alignment-baseline="baseline" y="1" x="2" font-family="${face}" font-size="10" fill="black">${content}</text>`;

const hex = (s: string): string[] => [...s].map((ch) => (ch.codePointAt(0) ?? 0).toString(16));

/** The characters of every `<text>` in `markup`, as hexadecimal codes. */
const texts = (markup: string): string[][] =>
	[...markup.matchAll(/<text\b[^>]*>([^<]*)<\/text>/g)].map((m) => hex(m[1] ?? ''));

describe('legacyGlyphsToCurrent', () => {
	it('moves θ and ′, which the previous plugin wrote at the codes of µ and 0 (issues #15, #16)', () => {
		const out = legacyGlyphsToCurrent(`<svg>${text('cmmi10', 'bµ')}${text('cmsy7', '0')}</svg>`);
		// b and θ in cmmi10, then ′ in cmsy7: BaKoMa's codes, as dvi2html writes them now.
		expect(texts(out)).toEqual([['f062', 'f0b5'], ['f030']]);
	});

	it('moves every range of the old mapping', () => {
		// minus (0), Ω (10), Ω after the old soft-hyphen remap (172), the bullet of 20, 32, 127.
		const out = legacyGlyphsToCurrent(text('cmsy10', '¡­¬∙ÃÄ'));
		expect(texts(out)).toEqual([['f0a1', 'f0ad', 'f0ad', 'f0b7', 'f0c3', 'f0c4']]);
	});

	it("puts fi and fl where dvi2html's table has them in a text face", () => {
		expect(texts(legacyGlyphsToCurrent(text('cmr10', '¯°')))).toEqual([['fb01', 'fb02']]);
		// And at BaKoMa's codes in a face the table has nothing else for.
		expect(texts(legacyGlyphsToCurrent(text('cmmi10', '¯°')))).toEqual([['f0af', 'f0b0']]);
	});

	it('reads the characters the serializer escaped, and escapes them again', () => {
		const out = legacyGlyphsToCurrent(text('cmr10', 'a&amp;b&lt;&#181;&#xB5;'));
		expect(texts(out)).toEqual([['f061', 'f026', 'f062', 'f03c', 'f0b5', 'f0b5']]);
		expect(out).not.toContain('&lt;');
	});

	it('changes nothing a second time, nor in a diagram this plugin drew', () => {
		const once = legacyGlyphsToCurrent(text('cmmi10', 'xµ'));
		expect(legacyGlyphsToCurrent(once)).toBe(once);
		const current = `<svg><g>${text('cmmi10', '')}</g><path d="M0 0"/></svg>`;
		expect(legacyGlyphsToCurrent(current)).toBe(current);
	});

	it('touches only the characters of <text>', () => {
		const markup = `<svg><g id="a&amp;b" data-x="µ"><path d="M0 0"/>${text('cmr10', 'A')}</g></svg>`;
		const out = legacyGlyphsToCurrent(markup);
		expect(out.replace(/>[^<]*<\/text>/, '></text>')).toBe(markup.replace(/>[^<]*<\/text>/, '></text>'));
		expect(texts(out)).toEqual([['f041']]);
	});
});

describe('withCurrentGlyphs', () => {
	const imported = artifact({ origin: 'legacy-import', template: `<svg>${text('cmmi10', 'µ')}</svg>` });

	it('repairs an artifact taken from the previous plugin’s cache', () => {
		const repaired = withCurrentGlyphs(imported);
		expect(texts(repaired.template)).toEqual([['f0b5']]);
		expect(repaired.bytes).toBe(repaired.template.length);
		expect(repaired).not.toBe(imported);
	});

	it('hands back the same artifact when there is nothing to repair', () => {
		const repaired = withCurrentGlyphs(imported);
		expect(withCurrentGlyphs(repaired)).toBe(repaired);
	});

	it('never touches a diagram this plugin rendered', () => {
		const rendered = artifact({ origin: 'render', template: `<svg>${text('cmmi10', 'µ')}</svg>` });
		expect(withCurrentGlyphs(rendered)).toBe(rendered);
	});
});

describe('what the review before 0.2.5 found', () => {
	it('sends a repaired diagram back to the engine’s frame, measured with the wrong characters', () => {
		const stored = artifact({
			origin: 'legacy-import',
			template: `<svg>${text('cmsy10', '1')}</svg>`,
			viewBox: '0 0 30 10',
			w: 30,
			h: 10,
			bounds: BOUNDS_RULE,
		});
		const repaired = withCurrentGlyphs(stored);
		expect(repaired).toMatchObject({ viewBox: null, w: 0, h: 0, bounds: undefined });
		// Measured again and stored, it is left alone from then on.
		const measured = { ...repaired, viewBox: '0 0 34 10', w: 34, h: 10, bounds: BOUNDS_RULE };
		expect(withCurrentGlyphs(measured)).toBe(measured);
	});

	it('leaves the faces this plugin ships no glyphs of, whose letters still read', () => {
		const cyrillic = text('wncyr10', 'Privet');
		expect(legacyGlyphsToCurrent(cyrillic)).toBe(cyrillic);
		expect(texts(legacyGlyphsToCurrent(`${cyrillic}${text('cmr10', 'P')}`))).toEqual([
			hex('Privet'),
			['f050'],
		]);
	});

	it('names no face that ships as one that does not', () => {
		const shipped = Object.keys(import.meta.glob('../engine-build/out/dist/fonts/*.woff2')).map((path) =>
			path.slice(path.lastIndexOf('/') + 1, -'.woff2'.length),
		);
		expect(shipped.length).toBeGreaterThan(100);
		expect(shipped.filter((face) => NOT_SHIPPED.test(face))).toEqual([]);
	});

	it('leaves a text with a reference to no character as it is, rather than throw', () => {
		const damaged = text('cmr10', '&#1114112;&#x110000;µ');
		expect(() => legacyGlyphsToCurrent(damaged)).not.toThrow();
		expect(legacyGlyphsToCurrent(damaged)).toBe(damaged);
	});
});
