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
 * Only for a DVI of one page. dvi2html writes nothing where a page ends, and every page starts at
 * the same corner, so the pictures of two pages, which a block gets only by \shipout, would be
 * joined on top of each other; those are left as they are, and fail as before. Only roots with
 * nothing but white space between them are joined, too. Text TeX set outside any picture is HTML in
 * dvi2html's output, a `<span>`, which no SVG can hold, and the block fails as it did. A single
 * root, which is what every diagram that drew before this has, comes back unchanged.
 */

/** The opening tag dvi2html writes for a page's root, whatever the page's size. */
const ROOT_OPEN = /<svg version="1\.1" xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]*>/;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** DVI's opcodes for the postamble and the end of it, and the byte it is padded with. */
const POST = 248;
const POST_POST = 249;
const PADDING = 223;

/**
 * How many pages a DVI file says it has, or undefined for one whose postamble cannot be read.
 *
 * The file ends with post_post, a pointer to the postamble, the format's id byte and four to seven
 * bytes of 223. The postamble is post, then p[4] num[4] den[4] mag[4] l[4] u[4] s[2], then t[2],
 * the number of pages (dvitype, "the postamble").
 */
export function dviPages(dvi: Uint8Array): number | undefined {
	let id = dvi.length - 1;
	while (id >= 0 && dvi[id] === PADDING) id--;
	if (id < 5 || dvi[id - 5] !== POST_POST) return undefined;
	const at = (i: number) => dvi[i] ?? 0;
	const q = at(id - 4) * 0x1000000 + at(id - 3) * 0x10000 + at(id - 2) * 0x100 + at(id - 1);
	if (q + 29 > dvi.length || dvi[q] !== POST) return undefined;
	return at(q + 27) * 0x100 + at(q + 28);
}

/** dvi2html's output for `dvi`, with consecutive roots joined into the first when it is one page. */
export function oneRoot(html: string, dvi: Uint8Array): string {
	const first = ROOT_OPEN.exec(html);
	if (first === null || html.indexOf(first[0], first.index + first[0].length) === -1) return html;
	if (dviPages(dvi) !== 1) return html;
	return html.replace(new RegExp(`</svg>(\\s*)${escapeRegExp(first[0])}`, 'g'), '$1');
}
