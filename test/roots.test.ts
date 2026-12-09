import { describe, expect, it } from 'vitest';
import { dviPages, oneRoot } from '../engine-src/roots';

/*
 * engine-src/roots.ts joins the roots dvi2html writes for several pictures into the first, so a
 * block with two pictures is one document, when the DVI is one page (internal/DECISIONS.md D43).
 */

const ROOT =
	'<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
	'width="100pt" height="50pt" viewBox="-72 -72 100 50">';
const OTHER_PAGE = ROOT.replace('width="100pt"', 'width="200pt"');

/**
 * The end of a DVI file that says it has `pages` pages: some bytes standing for the pages, the
 * postamble (post, p num den mag l u s, then t), post_post with the postamble's offset, the id byte
 * and `padding` bytes of 223.
 */
function dviWith(pages: number, padding = 4): Uint8Array {
	const bytes = [247, 2, 0, 0, 0, 0, 0, 0, 0, 0];
	const q = bytes.length;
	bytes.push(248, ...Array<number>(24).fill(0), 0, 1, (pages >> 8) & 0xff, pages & 0xff);
	bytes.push(249, (q >>> 24) & 0xff, (q >>> 16) & 0xff, (q >>> 8) & 0xff, q & 0xff, 2);
	for (let i = 0; i < padding; i++) bytes.push(223);
	return new Uint8Array(bytes);
}

const ONE_PAGE = dviWith(1);

describe('dviPages', () => {
	it('reads the number of pages from the postamble', () => {
		expect(dviPages(dviWith(1))).toBe(1);
		expect(dviPages(dviWith(2, 7))).toBe(2);
		expect(dviPages(dviWith(300, 5))).toBe(300);
	});

	it('is undefined for a file whose postamble it cannot find', () => {
		expect(dviPages(new Uint8Array())).toBeUndefined();
		expect(dviPages(new Uint8Array([223, 223, 223, 223]))).toBeUndefined();
		const pointing = dviWith(1);
		pointing[pointing.length - 9] = 200; // the postamble's offset, past the end of the file
		expect(dviPages(pointing)).toBeUndefined();
	});
});

describe('oneRoot', () => {
	it('leaves one picture as it is', () => {
		const one = `${ROOT}<g><path d="M0 0"/></g></svg>`;
		expect(oneRoot(one, ONE_PAGE)).toBe(one);
	});

	it('joins two pictures into the first root, each where it was', () => {
		expect(oneRoot(`${ROOT}<g id="a"/></svg>${ROOT}<g id="b"/></svg>`, ONE_PAGE)).toBe(
			`${ROOT}<g id="a"/><g id="b"/></svg>`,
		);
	});

	it('joins three, across the white space between them', () => {
		expect(
			oneRoot(`${ROOT}<g id="a"/></svg>\n ${ROOT}<g id="b"/></svg> ${ROOT}<g id="c"/></svg>`, ONE_PAGE),
		).toBe(`${ROOT}<g id="a"/>\n <g id="b"/> <g id="c"/></svg>`);
	});

	it("keeps an <svg> of the diagram's own inside a picture", () => {
		const own = '<svg width="1"><g/></svg>';
		expect(oneRoot(`${ROOT}${own}</svg>${ROOT}<g/></svg>`, ONE_PAGE)).toBe(`${ROOT}${own}<g/></svg>`);
	});

	it('does not join the pictures of two pages, which would be drawn on top of each other', () => {
		const html = `${ROOT}<g id="a"/></svg>${ROOT}<g id="b"/></svg>`;
		expect(oneRoot(html, dviWith(2))).toBe(html);
		expect(oneRoot(html, new Uint8Array())).toBe(html);
	});

	it('does not join across text TeX set outside any picture, which is HTML', () => {
		const html = `${ROOT}<g/></svg><span style="position: absolute">x</span>${ROOT}<g/></svg>`;
		expect(oneRoot(html, ONE_PAGE)).toBe(html);
	});

	it('does not join roots of different sizes', () => {
		const html = `${ROOT}<g/></svg>${OTHER_PAGE}<g/></svg>`;
		expect(oneRoot(html, ONE_PAGE)).toBe(html);
	});

	it('leaves output with no root alone', () => {
		expect(oneRoot('', ONE_PAGE)).toBe('');
		expect(oneRoot('<span>x</span>', ONE_PAGE)).toBe('<span>x</span>');
	});
});
