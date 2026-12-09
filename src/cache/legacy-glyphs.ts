import type { Artifact } from '../types';

/**
 * The previous plugin's characters, moved to the codes TikZJax Next's faces draw them at
 * (internal/DECISIONS.md D44).
 *
 * The previous plugin's dvi2html wrote character c of a TeX font as one code in Latin-1: c itself
 * for 33 to 126, and for the rest 161 + c below 10, 173 + c - 10 up to 19, U+2219 for 20,
 * 184 + c - 21 up to 32, and 196 for 127. Its fonts had their glyphs there. This plugin's dvi2html
 * writes the same character at BaKoMa's private-use code, U+F000 above those (scripts/dvi2html-patch.mjs),
 * and its faces have their glyphs there, and under Unicode for the glyph's name besides. So a diagram
 * taken from the previous plugin's cache (cache/index.ts, the L3 read-through) drew its letters and
 * digits right, by that second mapping, and nearly everything else wrong: θ in cmmi10 is 18, which
 * the previous plugin wrote at 181, MICRO SIGN, and so it showed µ; ′ in cmsy7 is 48, written at
 * the code of the digit 0, which cmsy7 has no glyph for, so it showed 0; Ω, at 173 and moved to 172
 * by the previous plugin's own soft-hyphen remap before it stored a diagram, showed ¬; and the minus
 * sign at 161 showed ¡ (issues #15 and #16).
 *
 * So the characters of every `<text>` of an imported diagram are taken back to TeX's character and
 * written as this plugin's dvi2html writes it: at BaKoMa's code, or, for the few characters where
 * dvi2html's own table says otherwise, where the table says (EXCEPTIONS, which test/legacy-glyphs
 * holds to the table). 172 is taken for 173: the previous plugin stored 173 there, from its fix for
 * \Omega, and this pipeline's `entities` stage, which carries that fix over, moves any 173 left
 * there too. The old mapping writes no character at 172 itself.
 *
 * Not in the faces this plugin does not ship (NOT_SHIPPED): the previous plugin's dvi2html had
 * metrics for the Washington Cyrillic faces, which have no glyphs here at any code. Their letters
 * showed in the platform's font, transliterated but readable, and moved they would show as nothing.
 *
 * It is done to the template string, both to a record read from the old cache and to one already
 * imported and stored, and it is idempotent: every code it writes is outside what it reads, so a
 * second pass finds nothing to change. Only artifacts whose origin is `legacy-import` are touched;
 * those were made by the previous plugin's engine, and nothing else in them is a TeX character.
 */

/** BaKoMa's code for character c of every face: dvi2html's fallback in scripts/dvi2html-patch.mjs. */
const bakoma = (c: number): number =>
	c < 10 ? 0xf0a1 + c : c < 33 ? 0xf0a3 + c : c < 127 ? 0xf000 + c : 0xf0c4;

/**
 * Where dvi2html's glyph table puts a character of 0 to 127 somewhere other than BaKoMa's code, as
 * groups of faces with the characters they share: fi and fl in the text faces, and a few in cmtex,
 * cmvtt and msbm. Read from the table, and held to it by test/legacy-glyphs.test.ts.
 */
const EXCEPTION_GROUPS: readonly (readonly [string, readonly (readonly [number, number])[]])[] = [
	[
		'cmb10 cmbx10 cmbx12 cmbx5 cmbx6 cmbx7 cmbx8 cmbx9 cmbxsl10 cmbxti10 cmdunh10 cmff10 cmfi10 cmfib8 ' +
			'cmr10 cmr12 cmr17 cmr6 cmr7 cmr8 cmr9 cmsl10 cmsl12 cmsl8 cmsl9 cmss10 cmss12 cmss17 cmss8 cmss9 ' +
			'cmssbx10 cmssdc10 cmssi10 cmssi12 cmssi17 cmssi8 cmssi9 cmssq8 cmssqi8 cmti10 cmti12 cmti7 cmti8 ' +
			'cmti9 cmu10 lcmss8 lcmssb8 lcmssi8',
		[
			[12, 0xfb01],
			[13, 0xfb02],
		],
	],
	[
		'cmtex8 cmtex9 cmtex10',
		[
			[1, 0xf0af],
			[32, 0xf020],
		],
	],
	[
		'cmvtt10',
		[
			[60, 0xf0b1],
			[62, 0xf0b2],
		],
	],
	['msbm5 msbm6 msbm7 msbm8 msbm9 msbm10', [[95, 0xf0ac]]],
];

/** EXCEPTION_GROUPS by face. */
export const EXCEPTIONS: ReadonlyMap<string, ReadonlyMap<number, number>> = new Map(
	EXCEPTION_GROUPS.flatMap(([faces, codes]) =>
		faces.split(' ').map((face) => [face, new Map(codes)] as const),
	),
);

/** TeX's character for a code the previous plugin wrote, or undefined for one it never writes. */
export function legacyCharacter(code: number): number | undefined {
	if (code >= 33 && code <= 126) return code;
	if (code >= 161 && code <= 170) return code - 161;
	if (code === 172) return 10;
	if (code >= 173 && code <= 182) return code - 163;
	if (code === 0x2219) return 20;
	if (code >= 184 && code <= 195) return code - 163;
	if (code === 196) return 127;
	return undefined;
}

/** The code this plugin's dvi2html writes character `c` of `face` at. */
export function currentCode(face: string, c: number): number {
	return EXCEPTIONS.get(face)?.get(c) ?? bakoma(c);
}

/**
 * The faces the previous plugin's dvi2html had metrics for and this plugin ships no glyphs of: the
 * Washington Cyrillic faces, and the table's `dummy`. test/legacy-glyphs.test.ts holds that no
 * shipped face matches.
 */
export const NOT_SHIPPED = /^(?:wncy|dummy$)/;

const TEXT = /(<text\b[^>]*>)([^<]*)(<\/text>)/g;
const FACE = /\sfont-family\s*=\s*(["'])([^"']*)\1/;
const ENTITY = /&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/**
 * Text with its references read, or undefined when one refers to no character at all, which only a
 * damaged store holds: that text is left as it is, rather than throw or be taken for characters.
 */
const decode = (text: string): string | undefined => {
	let damaged = false;
	const read = text.replace(ENTITY, (whole: string, dec?: string, hex?: string, name?: string) => {
		if (name !== undefined) return NAMED[name] ?? whole;
		const code = dec !== undefined ? Number(dec) : parseInt(hex ?? '', 16);
		if (Number.isInteger(code) && code >= 0 && code <= 0x10ffff) return String.fromCodePoint(code);
		damaged = true;
		return whole;
	});
	return damaged ? undefined : read;
};

const encode = (text: string): string =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** `markup` with the characters of every `<text>` moved from the previous plugin's codes to this one's. */
export function legacyGlyphsToCurrent(markup: string): string {
	return markup.replace(TEXT, (whole, open: string, content: string, close: string) => {
		const face = FACE.exec(open)?.[2]?.trim().toLowerCase() ?? '';
		const read = NOT_SHIPPED.test(face) ? undefined : decode(content);
		if (read === undefined) return whole;
		let changed = false;
		let out = '';
		for (const ch of read) {
			const c = legacyCharacter(ch.codePointAt(0) ?? 0);
			if (c === undefined) {
				out += ch;
				continue;
			}
			out += String.fromCodePoint(currentCode(face, c));
			changed = true;
		}
		return changed ? `${open}${encode(out)}${close}` : whole;
	});
}

/**
 * An artifact as it is to be shown: one taken from the previous plugin's cache, with its characters
 * moved. A repaired one goes back to the engine's frame, as block/mount.ts withCurrentBounds does
 * for a stale box: its box was measured with the wrong characters on screen, in fallback fonts of
 * other widths and depths (∞ was a '1', a large sum a 'P' that did not reach below the baseline), so
 * the next mount measures it again and stores the new one.
 */
export function withCurrentGlyphs(artifact: Artifact): Artifact {
	if (artifact.origin !== 'legacy-import') return artifact;
	const template = legacyGlyphsToCurrent(artifact.template);
	if (template === artifact.template) return artifact;
	return { ...artifact, template, bytes: template.length, viewBox: null, w: 0, h: 0, bounds: undefined };
}
