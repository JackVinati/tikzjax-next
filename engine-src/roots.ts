/**
 * Several pictures in one block, drawn as one SVG (internal/DECISIONS.md D43).
 *
 * dvi2html writes each picture TeX sets at the outermost level as an `<svg>` of its own: a block
 * with two `\chemfig`s in it, or two tikzpictures, came out as two root elements one after the
 * other. That is not a document, the plugin's parser refuses it ("Extra content at the end of the
 * document"), and the block showed the card that says the diagram could not be made safe to show.
 *
 * Every root dvi2html writes for a page opens with the same tag: the page's size, and a viewBox
 * that puts the page's top left corner at -72 -72 (scripts/dvi2html-patch.mjs). What is inside is
 * placed in that frame by TeX, at the point of the page where it set the picture: side by side, in
 * the order they come, since standalone sets a diagram in one box. So the roots are joined by taking
 * out each `</svg>` that is followed, with only white space between, by an opening tag identical to
 * the first: every picture keeps its place, in one root, and the plugin frames what was drawn as it
 * does for one picture.
 *
 * Only roots with nothing but white space between them are joined. Text TeX set outside any picture
 * is HTML in dvi2html's output, a `<span>`, which no SVG can hold, and the block fails as it did. A
 * single root, which is what every diagram that drew before this has, comes back unchanged.
 */

/** The opening tag dvi2html writes for a page's root, whatever the page's size. */
const ROOT_OPEN = /<svg version="1\.1" xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>/;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** dvi2html's output with consecutive roots of the same page joined into the first. */
export function oneRoot(html: string): string {
	const first = ROOT_OPEN.exec(html);
	if (first === null || html.indexOf(first[0], first.index + first[0].length) === -1) return html;
	return html.replace(new RegExp(`</svg>(\\s*)${escapeRegExp(first[0])}`, 'g'), '$1');
}
