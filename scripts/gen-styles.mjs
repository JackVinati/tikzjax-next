/**
 * Builds styles.css: the plugin's CSS and every TeX face, as base64 WOFF2 @font-face rules.
 *
 * Every face, since 0.2.6 (internal/DECISIONS.md D45). Before, 12 core faces shipped here and the
 * other 140 were a string in main.js that the plugin put into each document in a `<style>` element
 * at a diagram's first mount, so that a launch did not parse them. The community store's rules no
 * longer allow a plugin to create a `<style>` element, and the alternative that avoids one, FontFace
 * objects added per document, reaches only the document it is added to: Obsidian copies the
 * `<style>` elements of the main window into every pop-out and into the page a PDF export prints,
 * on a phone or tablet a page serialized for the system's printer, and a FontFace is in neither.
 * styles.css is in all of them, because Obsidian loads it as such an element itself.
 *
 * What it costs, measured in headless Chromium on the stylesheet this writes (2,025 KB against
 * 194 KB): 11.4 ms to parse and apply it where the core faces alone took 1.2 ms, and 90 ms against
 * 11 ms with the CPU slowed six times over, about a phone's. Once per launch, and again in each
 * document Obsidian copies its stylesheets into: a pop-out, a canvas card's editor, a PDF export. The
 * original plugin parsed 4,791,337 bytes of TrueType faces at every launch (upstream #111, #91,
 * #74). main.js no longer carries the faces, so it is 1.9 MB smaller, and what an install
 * downloads is about the same.
 *
 * Externalising them as sibling files is not an option: Obsidian's community installer fetches
 * only main.js, manifest.json and styles.css.
 */
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const faceRule = (family, woff2) =>
	`@font-face{font-family:${family};src:url(data:font/woff2;base64,${woff2.toString('base64')}) format('woff2');font-display:block}`;

/**
 * `font-display: block` rather than the default `auto`: these faces carry mathematical glyphs, and
 * a fallback rendering of a maths symbol is not a slightly-wrong letter, it is a wrong diagram.
 * Blocking briefly beats showing something incorrect.
 *
 * `banner` goes first: where the source is, and where the fonts' licences are (scripts/banner.mjs).
 */
export function buildStyles(root, banner = '') {
	const distFonts = join(root, 'engine-build', 'out', 'dist', 'fonts');

	// LF, whatever the checkout used. styles.css is a SHIPPED ARTIFACT: the community store checks
	// that a release asset matches a build of the same source, and without this the same commit
	// produced one styles.css on Windows and another on Linux — the line endings of base.css passed
	// straight through into the output. main.js was never affected, because esbuild normalises what
	// it bundles; this file is concatenated, not bundled, which is exactly why it slipped through.
	const base = readFileSync(join(root, 'src', 'styles', 'base.css'), 'utf8').replace(/\r\n/g, '\n');

	if (!existsSync(distFonts)) {
		return { css: base, faces: 0 };
	}

	const faces = [];
	for (const file of readdirSync(distFonts).sort()) {
		if (!file.endsWith('.woff2')) continue;
		faces.push(faceRule(file.slice(0, -'.woff2'.length), readFileSync(join(distFonts, file))));
	}

	const css = `${banner}${base}\n/* The ${faces.length} TeX faces; see scripts/gen-styles.mjs. */\n${faces.join('\n')}\n`;
	writeFileSync(join(root, 'styles.css'), css, 'utf8');
	return { css, faces: faces.length };
}
