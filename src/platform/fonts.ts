/**
 * The TeX faces as the document has them, for a diagram that leaves the note (svg/freeze.ts).
 *
 * Every face is in styles.css (scripts/gen-styles.mjs), which Obsidian loads into the document as a
 * stylesheet, so the faces an exported SVG needs are read from there: the `@font-face` rules of the
 * document's stylesheets, as text, which freeze.ts filters down to the families the SVG names. Until
 * 0.2.6 the commands were handed only the faces main.js carried, the ones not in styles.css, so an
 * exported diagram embedded none of the twelve it used most (cmr10, cmmi10, …) and drew their text
 * in whatever face the program opening it had (internal/DECISIONS.md D45).
 *
 * A stylesheet whose rules cannot be read, one from another origin, is passed over, and so is any
 * rule that is not an `@font-face`; nothing here throws.
 */
export function documentFontCss(doc: Document): string {
	const rules: string[] = [];
	for (const sheet of Array.from(doc.styleSheets)) {
		let list: CSSRuleList;
		try {
			list = sheet.cssRules;
		} catch {
			continue;
		}
		for (const rule of Array.from(list)) {
			// By its constructor's name rather than `instanceof CSSFontFaceRule`, which is another
			// window's constructor in a pop-out; and before its text, which the engine makes for
			// every rule asked, and the stylesheets of the app, the theme and other plugins hold
			// thousands that are not faces.
			if (rule.constructor.name === 'CSSFontFaceRule') rules.push(rule.cssText);
		}
	}
	return rules.join('\n');
}
