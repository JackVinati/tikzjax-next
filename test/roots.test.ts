import { describe, expect, it } from 'vitest';
import { oneRoot } from '../engine-src/roots';

/*
 * engine-src/roots.ts joins the roots dvi2html writes for several pictures into the first, so a
 * block with two pictures is one document (internal/DECISIONS.md D43).
 */

const ROOT =
	'<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" ' +
	'width="100pt" height="50pt" viewBox="-72 -72 100 50">';
const OTHER_PAGE = ROOT.replace('width="100pt"', 'width="200pt"');

describe('oneRoot', () => {
	it('leaves one picture as it is', () => {
		const one = `${ROOT}<g><path d="M0 0"/></g></svg>`;
		expect(oneRoot(one)).toBe(one);
	});

	it('joins two pictures into the first root, each where it was', () => {
		expect(oneRoot(`${ROOT}<g id="a"/></svg>${ROOT}<g id="b"/></svg>`)).toBe(
			`${ROOT}<g id="a"/><g id="b"/></svg>`,
		);
	});

	it('joins three, across the white space between them', () => {
		expect(oneRoot(`${ROOT}<g id="a"/></svg>\n ${ROOT}<g id="b"/></svg> ${ROOT}<g id="c"/></svg>`)).toBe(
			`${ROOT}<g id="a"/>\n <g id="b"/> <g id="c"/></svg>`,
		);
	});

	it("keeps an <svg> of the diagram's own inside a picture", () => {
		const own = '<svg width="1"><g/></svg>';
		expect(oneRoot(`${ROOT}${own}</svg>${ROOT}<g/></svg>`)).toBe(`${ROOT}${own}<g/></svg>`);
	});

	it('does not join across text TeX set outside any picture, which is HTML', () => {
		const html = `${ROOT}<g/></svg><span style="position: absolute">x</span>${ROOT}<g/></svg>`;
		expect(oneRoot(html)).toBe(html);
	});

	it('does not join roots of different sizes', () => {
		const html = `${ROOT}<g/></svg>${OTHER_PAGE}<g/></svg>`;
		expect(oneRoot(html)).toBe(html);
	});

	it('leaves output with no root alone', () => {
		expect(oneRoot('')).toBe('');
		expect(oneRoot('<span>x</span>')).toBe('<span>x</span>');
	});
});
