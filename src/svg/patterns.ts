import { formatNumber, type Rect } from './geometry';
import { SVG_NS } from './serialize';

/**
 * Patterns drawn as what is in them, for where a `<pattern>` comes out badly (internal/DECISIONS.md D52).
 *
 * Chromium turns every `<pattern>` it prints into a bitmap of 72 dots to the inch, so in a PDF fine
 * hatching was a grey blur beside sharp lines, and 200 hatched squares made 13 MB of it. An `<img>`
 * of a saved file prints the same, and not every program that opens an SVG draws patterns at all.
 * So in an export, and in a diagram taken out of the note, each shape filled with a pattern gets the
 * pattern's own paths instead, repeated over it and clipped to it. On screen the `<pattern>` stays:
 * it is smaller, and Chromium draws it sharp there.
 *
 * The copies are not elements: each path of the tile becomes one path with all its copies in it. A
 * shape of 200 tiles is one or two elements, and lines that meet at the edge of a tile have no seam.
 *
 * This reads what engine-build/pgf-driver.def writes. A shape it finds anything else in keeps its
 * `<pattern>`, which is never wrong, only coarse in print.
 */

/** As many tiles as an export draws out in one diagram: a page full of the finest hatching. */
export const EXPORT_TILES = 60_000;
/** And a saved file, where each tile is 30 to 130 bytes in the vault. */
export const FILE_TILES = 4_000;

/** `x' = a·x + c·y + e`, `y' = b·x + d·y + f`, as in SVG's matrix(). */
type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

const times = (m: Matrix, n: Matrix): Matrix => [
	m[0] * n[0] + m[2] * n[1],
	m[1] * n[0] + m[3] * n[1],
	m[0] * n[2] + m[2] * n[3],
	m[1] * n[2] + m[3] * n[3],
	m[0] * n[4] + m[2] * n[5] + m[4],
	m[1] * n[4] + m[3] * n[5] + m[5],
];

const inverse = (m: Matrix): Matrix | null => {
	const det = m[0] * m[3] - m[1] * m[2];
	if (!Number.isFinite(det) || Math.abs(det) < 1e-9) return null;
	const [a, b, c, d] = [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det];
	return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
};

/** A `transform` made of the functions pgf writes; null with any other in it. */
function matrixOf(value: string | null): Matrix | null {
	let m = IDENTITY;
	const rest = (value ?? '').replace(/(matrix|translate|scale)\s*\(([^)]*)\)\s*,?/g, (_, name, list) => {
		const n = String(list)
			.split(/[\s,]+/)
			.filter(Boolean)
			.map(Number);
		const [p = 0, q] = n;
		if (name === 'matrix') m = times(m, [p, q ?? 0, n[2] ?? 0, n[3] ?? 0, n[4] ?? 0, n[5] ?? 0]);
		else if (name === 'translate') m = times(m, [1, 0, 0, 1, p, q ?? 0]);
		else m = times(m, [p, 0, 0, q ?? p, 0, 0]);
		return '';
	});
	return rest.trim() === '' && m.every(Number.isFinite) ? m : null;
}

/** One command of a path, with its coordinates: pgf writes M, L, C and Z, and h and v in a rectangle. */
type Step = readonly [string, ...number[]];

const ARGUMENTS: Readonly<Record<string, number>> = { M: 2, L: 2, C: 6, Z: 0, h: 1, v: 1 };

function stepsOf(d: string): Step[] | null {
	const steps: Step[] = [];
	let command = '';
	let given: number[] = [];
	const done = (): boolean => command === '' || given.length === ARGUMENTS[command];
	for (const token of d.match(/[A-Za-z]|[^\sA-Za-z,]+/g) ?? []) {
		if (/^[A-Za-z]$/.test(token)) {
			if (!done() || !(token in ARGUMENTS)) return null;
			if (command !== '') steps.push([command, ...given]);
			command = token;
			given = [];
		} else {
			const n = Number(token);
			if (!Number.isFinite(n)) return null;
			given.push(n);
		}
	}
	if (!done()) return null;
	if (command !== '') steps.push([command, ...given]);
	return steps;
}

/**
 * The box of each piece of a path, from one M to the next, its curves' control points included: never
 * smaller than the piece. Piece by piece, because a plot fills all its bars as one path.
 */
function boxesOf(steps: readonly Step[]): Rect[] {
	const boxes: Rect[] = [];
	let [x, y] = [0, 0];
	let xs: number[] = [];
	let ys: number[] = [];
	const end = (): void => {
		// A lone M, which pgf writes before and after a path, fills nothing.
		if (xs.length > 1) {
			const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
			boxes.push({ x: x0, y: y0, width: Math.max(...xs) - x0, height: Math.max(...ys) - y0 });
		}
		xs = [];
		ys = [];
	};
	for (const [command, ...n] of steps) {
		if (command === 'M') end();
		if (command === 'h') x += n[0] ?? 0;
		else if (command === 'v') y += n[0] ?? 0;
		else if (command === 'C') {
			xs.push(n[0] ?? 0, n[2] ?? 0);
			ys.push(n[1] ?? 0, n[3] ?? 0);
		}
		if (n.length > 1) [x, y] = [n[n.length - 2] ?? 0, n[n.length - 1] ?? 0];
		if (command !== 'Z') {
			xs.push(x);
			ys.push(y);
		}
	}
	end();
	return boxes;
}

/** A thousandth of a point is finer than any printer, and there may be thousands of these numbers. */
const short = (n: number): string => formatNumber(Math.round(n * 1000) / 1000);

const write = (steps: readonly Step[], dx: number, dy: number): string =>
	steps
		.map(([command, ...n]) =>
			command === 'h' || command === 'v'
				? command + short(n[0] ?? 0)
				: command + n.map((value, i) => short(value + (i % 2 === 0 ? dx : dy))).join(' '),
		)
		.join('');

const URL_REF = /^url\(\s*["']?#([^"')\s]+)["']?\s*\)$/;
const hrefOf = (el: Element): string | undefined =>
	/^#(.+)$/.exec(
		el.getAttribute('href') ??
			el.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ??
			el.getAttribute('xlink:href') ??
			'',
	)?.[1];

/** The element `el` has an inherited attribute from: itself, or the nearest one around it that has it. */
function bearer(el: Element, name: string, root: Element): Element | null {
	for (let at: Element | null = el; at !== null; at = at === root ? null : at.parentElement)
		if (at.hasAttribute(name)) return at;
	return null;
}
const inherited = (el: Element, name: string, root: Element): string | null =>
	bearer(el, name, root)?.getAttribute(name) ?? null;

/** Elements that are not drawn where they stand, so that a shape in one is not a shape of the diagram. */
const NOT_DRAWN = new Set(['defs', 'pattern', 'clipPath', 'symbol', 'marker', 'mask']);
function isDrawn(el: Element, root: Element): boolean {
	for (let at = el.parentElement; at !== null && at !== root; at = at.parentElement)
		if (NOT_DRAWN.has(at.localName)) return false;
	return true;
}

interface Tile {
	/** The group with the pattern's paths, as the pattern's definition has it. */
	code: Element;
	/** The group in the `<pattern>` that gives the paths their colour. */
	paint: Element | null;
	/** From the paths' units to those of the shape. */
	transform: Matrix;
	/** The box the pattern was declared with, and how far apart its tiles are. */
	box: Rect;
	stepX: number;
	stepY: number;
}

/** What the `<pattern>` `id` draws, from the pieces pgf-driver.def writes it in. */
function tileOf(id: string, named: ReadonlyMap<string, Element>): Tile | null {
	const own = named.get(id);
	if (own?.localName !== 'pattern') return null;
	const template = hrefOf(own);
	const base = template === undefined ? own : named.get(template);
	const matrix = base && matrixOf(base.getAttribute('patternTransform'));
	const [stepX, stepY] = [Number(base?.getAttribute('width')), Number(base?.getAttribute('height'))];
	if (!matrix || !(stepX > 0) || !(stepY > 0)) return null;

	const use = own.querySelector('use') ?? base.querySelector('use');
	const symbol = use && named.get(hrefOf(use) ?? '');
	const back = symbol && matrixOf(symbol.getAttribute('transform'));
	if (!use || !symbol || !back) return null;
	const paint = use.parentElement?.localName === 'g' ? use.parentElement : null;
	const transform = times(matrix, back);

	// One tile to the box, or the box apart, with a <use> for each neighbour that reaches into the tile.
	const first = symbol.firstElementChild;
	if (first?.localName !== 'use')
		return {
			code: symbol,
			paint,
			transform,
			box: { x: -back[4], y: -back[5], width: stepX, height: stepY },
			stepX,
			stepY,
		};
	const code = named.get(hrefOf(first) ?? '');
	const clip = named.get(URL_REF.exec(code?.getAttribute('clip-path') ?? '')?.[1] ?? '');
	const rect = clip?.querySelector('rect');
	if (!code || !rect) return null;
	const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((name) =>
		Number(rect.getAttribute(name)),
	);
	if (![x, y, width, height].every(Number.isFinite)) return null;
	return {
		code,
		paint,
		transform,
		box: { x: x ?? 0, y: y ?? 0, width: width ?? 0, height: height ?? 0 },
		stepX,
		stepY,
	};
}

/** How far each tile that reaches a piece of the shape is from the first, in the pattern's units. */
function offsets(tile: Tile, pieces: readonly Rect[], most: number): [number, number][] | null {
	const toTile = inverse(tile.transform);
	if (!toTile) return null;
	const range = (values: number[], from: number, length: number, step: number): [number, number] => [
		Math.floor((Math.min(...values) - from - length) / step) + 1,
		Math.ceil((Math.max(...values) - from) / step) - 1,
	];
	const seen = new Set<string>();
	const out: [number, number][] = [];
	for (const piece of pieces) {
		const us: number[] = [];
		const vs: number[] = [];
		for (const x of [piece.x, piece.x + piece.width])
			for (const y of [piece.y, piece.y + piece.height]) {
				us.push(toTile[0] * x + toTile[2] * y + toTile[4]);
				vs.push(toTile[1] * x + toTile[3] * y + toTile[5]);
			}
		const [i0, i1] = range(us, tile.box.x, tile.box.width, tile.stepX);
		const [j0, j1] = range(vs, tile.box.y, tile.box.height, tile.stepY);
		if (!((i1 - i0 + 1) * (j1 - j0 + 1) <= most)) return null;
		for (let j = j0; j <= j1; j++)
			for (let i = i0; i <= i1; i++) {
				if (seen.has(`${i} ${j}`)) continue;
				seen.add(`${i} ${j}`);
				out.push([i * tile.stepX, j * tile.stepY]);
			}
		if (out.length > most) return null;
	}
	return out;
}

/** A copy of the tile's code in which every path is there once for each offset. Null if it holds more than paths. */
function repeated(code: Element, at: readonly [number, number][]): Element | null {
	const copy = code.cloneNode(true) as Element;
	copy.removeAttribute('id');
	copy.removeAttribute('clip-path');
	copy.removeAttribute('transform');
	const visit = (el: Element, m: Matrix): boolean => {
		if (el.hasAttribute('id') || el.hasAttribute('clip-path')) return false;
		const here = el === copy ? IDENTITY : matrixOf(el.getAttribute('transform'));
		if (!here) return false;
		const all = times(m, here);
		if (el.localName === 'g') return Array.from(el.children).every((child) => visit(child, all));
		if (el.localName !== 'path') return false;
		const steps = stepsOf(el.getAttribute('d') ?? '');
		const back = inverse([all[0], all[1], all[2], all[3], 0, 0]);
		if (!steps || !back) return false;
		if (steps.length > 0)
			el.setAttribute(
				'd',
				at
					.map(([x, y]) => write(steps, back[0] * x + back[2] * y, back[1] * x + back[3] * y))
					.join(''),
			);
		return true;
	};
	return visit(copy, IDENTITY) ? copy : null;
}

/**
 * Draws out the patterns of `svg`, in place, up to `most` tiles in all: the shapes it would take more
 * for keep their `<pattern>`. Gives back how many shapes it drew.
 */
export function drawPatternsOut(svg: Element, most: number): number {
	if (svg.querySelector('pattern') === null) return 0;
	const named = new Map<string, Element>();
	for (const el of Array.from(svg.querySelectorAll('[id]'))) if (!named.has(el.id)) named.set(el.id, el);

	let left = most;
	let drawn = 0;
	for (const shape of Array.from(svg.querySelectorAll('path, use'))) {
		const id = URL_REF.exec((inherited(shape, 'fill', svg) ?? '').trim())?.[1];
		if (id === undefined || !isDrawn(shape, svg)) continue;
		if (['transform', 'x', 'y'].some((name) => shape.hasAttribute(name))) continue;
		// pgf names a path that is also clipped with, and fills a <use> of it.
		const outline = shape.localName === 'use' ? named.get(hrefOf(shape) ?? '') : shape;
		const d = outline?.localName === 'path' ? (outline.getAttribute('d') ?? '') : '';
		const pieces = boxesOf(stepsOf(d) ?? []);
		const tile = tileOf(id, named);
		if (!tile) continue;
		const at = offsets(tile, pieces, left);
		const code = at && at.length > 0 ? repeated(tile.code, at) : null;
		if (!at || !code) continue;
		left -= at.length;
		drawn++;

		const make = (name: string, attributes: Record<string, string>, ...children: Element[]): Element => {
			const el = svg.ownerDocument.createElementNS(SVG_NS, name);
			for (const [key, value] of Object.entries(attributes)) el.setAttribute(key, value);
			el.append(...children);
			return el;
		};
		const cut = `${id}-cut${drawn}`;
		const rule = inherited(shape, 'fill-rule', svg) === 'evenodd' ? { 'clip-rule': 'evenodd' } : {};
		const defs = make('defs', {}, make('clipPath', { id: cut }, make('path', { d, ...rule })));

		let tiles: Element = code;
		const { box: b, stepX, stepY } = tile;
		if (b.width < stepX - 0.001 || b.height < stepY - 0.001) {
			// Smaller than the step, the box cuts off what the code draws between the tiles.
			const edge: Step[] = [['M', b.x, b.y], ['h', b.width], ['v', b.height], ['h', -b.width], ['Z']];
			defs.append(
				make(
					'clipPath',
					{ id: `${cut}-box` },
					make('path', { d: at.map(([x, y]) => write(edge, x, y)).join('') }),
				),
			);
			tiles = make('g', { 'clip-path': `url(#${cut}-box)` }, tiles);
		}

		const paint = make(
			'g',
			{ transform: `matrix(${tile.transform.map(formatNumber).join(' ')})` },
			tiles,
		);
		for (const { name, value } of Array.from(tile.paint?.attributes ?? []))
			if (name !== 'id') paint.setAttribute(name, value);
		// The pattern is painted with the shape's own opacity, all of it at once.
		const opacity = inherited(shape, 'fill-opacity', svg);
		const filling = make(
			'g',
			{ 'clip-path': `url(#${cut})`, ...(opacity === null ? {} : { opacity }) },
			paint,
		);
		shape.before(defs, filling);
		// What is left of the shape is its outline, over the filling as it was.
		shape.setAttribute('fill', 'none');
	}

	if (drawn > 0) dropUnused(svg);
	return drawn;
}

/**
 * Takes out the definitions nothing needs any more: a `<pattern>`, its code, the box it is cut to. pgf
 * sets the fill on a group around the shape, and sometimes on one with no shape in it, so first every
 * such group whose shapes are all drawn out, or fill themselves, lets go of its pattern.
 */
function dropUnused(svg: Element): void {
	const needed = new Set<Element | null>();
	for (const el of Array.from(svg.querySelectorAll('path, use, circle, ellipse, rect, polygon, text')))
		if (isDrawn(el, svg)) needed.add(bearer(el, 'fill', svg));
	for (const el of Array.from(svg.querySelectorAll('[fill^="url("]')))
		if (!needed.has(el)) el.setAttribute('fill', 'none');
	for (let again = true; again;) {
		again = false;
		const used = new Set(
			Array.from(svg.outerHTML.matchAll(/(?:url\([^#)]*|href=")#([^"')&\s]+)/g), (match) => match[1]),
		);
		for (const el of Array.from(svg.querySelectorAll('pattern, defs > g, defs > clipPath'))) {
			if (el.id === '' || used.has(el.id)) continue;
			el.remove();
			again = true;
		}
	}
}
