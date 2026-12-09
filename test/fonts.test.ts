// @vitest-environment happy-dom
/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import { documentFontCss } from '../src/platform/fonts';
import { freezeSvg } from '../src/svg/freeze';
import { readText } from './support/read-text';

/*
 * Every TeX face ships in styles.css since 0.2.6, and an exported diagram takes its faces from the
 * document's stylesheets (src/platform/fonts.ts, internal/DECISIONS.md D45).
 */

const FACE = (family: string) =>
	`@font-face { font-family: ${family}; src: url("data:font/woff2;base64,AAAA") format("woff2"); font-display: block; }`;

/** A rule as the CSSOM has it: a @font-face is a CSSFontFaceRule, anything else another kind. */
class CSSFontFaceRule {
	readonly cssText: string;
	constructor(cssText: string) {
		this.cssText = cssText;
	}
}
class CSSStyleRule {
	readonly cssText: string;
	constructor(cssText: string) {
		this.cssText = cssText;
	}
}
const rule = (cssText: string) =>
	cssText.startsWith('@font-face') ? new CSSFontFaceRule(cssText) : new CSSStyleRule(cssText);

/** A document whose stylesheets hold these rules, one of them a sheet that refuses to be read. */
function documentWith(...sheets: (string[] | 'unreadable')[]): Document {
	const styleSheets = sheets.map((rules) =>
		rules === 'unreadable'
			? {
					get cssRules(): never {
						throw new DOMException('Cannot access rules', 'SecurityError');
					},
				}
			: { cssRules: rules.map(rule) },
	);
	return { styleSheets } as unknown as Document;
}

describe('documentFontCss', () => {
	it('reads the @font-face rules of every stylesheet, and nothing else', () => {
		const doc = documentWith(
			['.tikzjax-figure { color: red; }', FACE('cmr10')],
			[FACE('msbm10'), '@media print { a { b: c; } }'],
		);
		expect(documentFontCss(doc)).toBe(`${FACE('cmr10')}\n${FACE('msbm10')}`);
	});

	it('passes over a stylesheet whose rules cannot be read', () => {
		expect(documentFontCss(documentWith('unreadable', [FACE('cmr10')]))).toBe(FACE('cmr10'));
	});

	it('is what freezeSvg needs: an exported diagram embeds the core faces too', () => {
		const svg =
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">' +
			'<text font-family="cmr10">a</text><text font-family="msbm10">b</text></svg>';
		const frozen = freezeSvg(svg, {
			ink: '#000',
			paper: '#fff',
			fontCss: documentFontCss(documentWith([FACE('cmr10'), FACE('msbm10'), FACE('cmtt10')])),
		});
		expect(frozen).toContain('font-family: cmr10');
		expect(frozen).toContain('font-family: msbm10');
		expect(frozen).not.toContain('cmtt10');
	});

	it('finds every TeX face in styles.css, the core ones with the rest', () => {
		const css = readText('styles.css');
		const faces = Object.keys(import.meta.glob('../engine-build/out/dist/fonts/*.woff2')).map((path) =>
			path.slice(path.lastIndexOf('/') + 1, -'.woff2'.length),
		);
		expect(faces.length).toBeGreaterThan(100);
		for (const face of [...faces, 'cmr10', 'cmmi10', 'cmsy10', 'msbm10', 'eufm10']) {
			expect(css, face).toContain(`@font-face{font-family:${face};src:url(data:font/woff2;base64,`);
		}
	});
});
