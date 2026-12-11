/**
 * The faces \mathscr is drawn with: rsfs5, rsfs7 and rsfs10, as WOFF2, beside the BaKoMa ones.
 *
 *   node rsfs-faces.mjs TIKZJAX_DIR PFB... : writes TIKZJAX_DIR/dist/fonts/NAME.woff2 for each NAME.pfb
 *
 * The BaKoMa archive has no rsfs, so tikzjax's installFonts.mjs makes no face of it. TeX Live has
 * Taco Hoekwater's Type 1 conversion of Ralph Smith's fonts, which fonteditor-core, the library
 * installFonts.mjs uses, cannot read. This reads the outlines out of it and hands them to that library,
 * which draws each curve with two quadratic ones, as it does for every other face.
 *
 * The glyphs go where BaKoMa puts them, character c at U+F000 + c for a letter and at U+F0C4 for 127,
 * because that is where dvi2html looks for a character its table lacks (scripts/dvi2html-patch.mjs).
 *
 * A Type 1 font is encrypted twice, with keys the specification publishes: once as a whole from
 * `eexec` on, and once more each procedure that draws a glyph.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join, resolve } from 'node:path';
import process from 'node:process';

const [tikzjax, ...files] = process.argv.slice(2);
const require = createRequire(join(resolve(tikzjax), 'package.json'));
const { Font, woff2 } = require('fonteditor-core');
const { default: toQuadratic } = require('fonteditor-core/lib/ttf/util/otfContours2ttfContours');

/** `bytes` decrypted with `key`, without the `skip` bytes of noise it begins with. */
function decrypt(bytes, key, skip) {
	let r = key;
	const out = Buffer.alloc(bytes.length);
	for (let i = 0; i < bytes.length; i++) {
		out[i] = bytes[i] ^ (r >> 8);
		r = ((bytes[i] + r) * 52845 + 22719) & 0xffff;
	}
	return out.subarray(skip);
}

/** A .pfb's parts: its text, and what follows `eexec` in it, decrypted. */
function readPfb(file) {
	const pfb = readFileSync(file);
	const parts = { 1: [], 2: [] };
	for (let at = 0; pfb[at] === 0x80 && pfb[at + 1] !== 3;) {
		const length = pfb.readUInt32LE(at + 2);
		parts[pfb[at + 1]].push(pfb.subarray(at + 6, at + 6 + length));
		at += 6 + length;
	}
	return {
		text: Buffer.concat(parts[1]).toString('latin1'),
		hidden: decrypt(Buffer.concat(parts[2]), 55665, 4),
	};
}

/** Every procedure the font has, by the name of its glyph or the number of its subroutine. */
function procedures(hidden) {
	const text = hidden.toString('latin1');
	const noise = Number(/\/lenIV\s+(\d+)/.exec(text)?.[1] ?? 4);
	const found = new Map();
	const entry = /(?:dup\s+(\d+)|\/([A-Za-z0-9.]+))\s+(\d+)\s+(?:RD|-\|)\s/g;
	for (let m = entry.exec(text); m !== null; m = entry.exec(text)) {
		const length = Number(m[3]);
		const bytes = hidden.subarray(entry.lastIndex, entry.lastIndex + length);
		found.set(m[1] === undefined ? m[2] : Number(m[1]), decrypt(bytes, 4330, noise));
		entry.lastIndex += length;
	}
	return found;
}

/** The outline a glyph's procedure draws, with cubic curves, and how far it moves on. */
function draw(name, all) {
	const contours = [];
	let width = 0;
	let x = 0;
	let y = 0;
	let flex; // the points of a flex, while one is being given
	let stack = [];
	const handed = []; // what PostScript's own stack holds, for `pop`

	const point = (onCurve) => contours.at(-1).push(onCurve ? { x, y, onCurve } : { x, y });
	const move = (dx, dy) => {
		x += dx;
		y += dy;
		if (flex) flex.push([x, y]);
		else {
			contours.push([]);
			point(true);
		}
	};
	const line = (dx, dy) => {
		x += dx;
		y += dy;
		point(true);
	};
	const curve = (...d) => {
		for (let i = 0; i < 6; i += 2) {
			x += d[i];
			y += d[i + 1];
			point(i === 4);
		}
	};
	const refuse = (what) => {
		throw new Error(`${name}: ${what}, which this does not read`);
	};

	const run = (code) => {
		for (let i = 0; i < code.length;) {
			const b = code[i++];
			if (b >= 32) {
				if (b <= 246) stack.push(b - 139);
				else if (b <= 250) stack.push((b - 247) * 256 + code[i++] + 108);
				else if (b <= 254) stack.push(-(b - 251) * 256 - code[i++] - 108);
				else {
					stack.push(code.readInt32BE(i));
					i += 4;
				}
				continue;
			}
			if (b === 10) {
				run(all.get(stack.pop()) ?? refuse('a subroutine the font has not'));
				continue;
			}
			if (b === 11) return;
			const op = b === 12 ? `12 ${code[i++]}` : String(b);
			if (op === '12 12') {
				const by = stack.pop();
				stack.push(stack.pop() / by);
				continue;
			}
			if (op === '12 16') {
				// callothersubr: 1, 2 and 0 begin, go on with and end a flex, 3 changes the hints.
				const which = stack.pop();
				const given = stack.splice(stack.length - 1 - stack.at(-1)).slice(0, -1);
				if (which === 1) flex = [];
				else if (which === 0) {
					const [, ...p] = flex; // the first is only a reference point
					flex = undefined;
					p.forEach(([px, py], n) =>
						contours
							.at(-1)
							.push(n % 3 === 2 ? { x: px, y: py, onCurve: true } : { x: px, y: py }),
					);
					handed.push(given[2], given[1]);
				} else if (which === 3) handed.push(3);
				else if (which !== 2) refuse(`callothersubr ${which}`);
				continue;
			}
			if (op === '12 17') {
				stack.push(handed.pop());
				continue;
			}
			const s = stack;
			stack = [];
			if (op === '13') [x, width] = s;
			else if (op === '21') move(s[0], s[1]);
			else if (op === '22') move(s[0], 0);
			else if (op === '4') move(0, s[0]);
			else if (op === '5') line(s[0], s[1]);
			else if (op === '6') line(s[0], 0);
			else if (op === '7') line(0, s[0]);
			else if (op === '8') curve(...s);
			else if (op === '30') curve(0, s[0], s[1], s[2], s[3], 0);
			else if (op === '31') curve(s[0], 0, s[1], s[2], 0, s[3]);
			// closepath, endchar, setcurrentpoint (after a flex), and the hints, which WOFF2's outlines
			// have no use for: hstem, vstem, dotsection, vstem3 and hstem3.
			else if (!['9', '14', '12 33', '1', '3', '12 0', '12 1', '12 2'].includes(op))
				refuse(`command ${op}`);
		}
	};
	run(all.get(name) ?? refuse('a glyph the font has not'));

	for (const contour of contours) {
		// A contour that ends where it began has that point twice.
		const [first, last] = [contour[0], contour.at(-1)];
		if (contour.length > 1 && last.onCurve && last.x === first.x && last.y === first.y) contour.pop();
	}
	return { contours: contours.filter((c) => c.length > 2), width };
}

await woff2.init();

for (const file of files) {
	const { text, hidden } = readPfb(file);
	const name = basename(file, '.pfb');
	const all = procedures(hidden);
	const said = (key) => new RegExp(`/${key} \\((.*)\\) readonly def`).exec(text)?.[1] ?? '';

	const glyphs = [...text.matchAll(/^dup (\d+) \/(\S+) put/gm)].map(([, code, glyph]) => {
		const c = Number(code);
		const { contours, width } = draw(glyph, all);
		const outline = toQuadratic(contours);
		const xs = outline.flat().map((p) => p.x);
		const ys = outline.flat().map((p) => p.y);
		return {
			name: glyph,
			unicode: [c < 127 ? 0xf000 + c : 0xf0c4],
			contours: outline,
			advanceWidth: Math.round(width),
			xMin: Math.min(...xs),
			yMin: Math.min(...ys),
			xMax: Math.max(...xs),
			yMax: Math.max(...ys),
			leftSideBearing: Math.min(...xs),
		};
	});
	// The letters, and the character TeX places accents by.
	if (glyphs.length !== 27) throw new Error(`${name} has ${glyphs.length} glyphs, not the 27 expected`);

	const font = Font.create();
	const ttf = font.get();
	const top = Math.max(...glyphs.map((g) => g.yMax));
	const bottom = Math.min(...glyphs.map((g) => g.yMin));
	ttf.glyf = [{ name: '.notdef', contours: [], advanceWidth: 1000, leftSideBearing: 0 }, ...glyphs];
	ttf.head.unitsPerEm = 1000;
	// The day of the .pfb, and not the clock: two builds have to write the same bytes.
	ttf.head.created = ttf.head.modified = Date.UTC(1998, 3, 24);
	Object.assign(ttf.hhea, { ascent: top, descent: bottom, lineGap: 0 });
	Object.assign(ttf['OS/2'], {
		usWinAscent: top,
		usWinDescent: -bottom,
		sTypoAscender: top,
		sTypoDescender: bottom,
	});
	// Ralph Smith asks that modified files have another name and give credit to him.
	ttf.name = {
		copyright:
			`Ralph Smith's Formal Script, by Ralph A. Smith, 1991. Type 1 conversion by Taco Hoekwater, 1998: ` +
			`${said('Notice')} Donated to the public domain, as its README says. Converted to WOFF2 for TikZJax Next.`,
		fontFamily: `TikZJax Next ${name}`,
		fontSubFamily: 'Regular',
		uniqueSubFamily: `TikZJax Next ${name}`,
		fullName: `TikZJax Next ${name}`,
		version: '1.0',
		postScriptName: `TikZJaxNext-${name}`,
	};
	font.set(ttf);
	const out = font.write({ type: 'woff2', hinting: false, kerning: false });
	writeFileSync(join(tikzjax, 'dist', 'fonts', `${name}.woff2`), Buffer.from(out));
	process.stdout.write(
		`    ${name}.woff2 ${out.byteLength ?? out.length} bytes, ${glyphs.length} glyphs\n`,
	);
}
