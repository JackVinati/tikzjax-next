/**
 * Lays the core dump's runs out so that gzip packs them in 60% of the bytes; engine-src/unshuffle.ts
 * puts them back and says what each layout is (internal/DECISIONS.md D50).
 *
 * What each of TeX's arrays is laid out as is fixed here, by name, and not tried out at each build:
 * the choice goes into main.js, which has to come out the same wherever it is built. An array that is
 * not named goes as it lies. Measured on the dump of TeX Live 2026: `mem` 2,138 KB gzipped as it lies
 * and 1,045 KB along its lists, `str_start` 65 and 22. `hash` and `font_info` would save 31 KB more
 * with the first bytes of their words together, then the second and so on, for 2.4 million bytes to
 * move one by one at each start, which is not worth it where there is no JIT.
 */

// engine-src/unshuffle.ts has the same numbers, and the build does not finish if they part.
const RAW = 0;
const DELTA_4 = 1;
const LISTS = 2;
const END = 0;
const FAR = 1;
const FAR_END = 2;
const NEAREST = -126;

const LAYOUT = { mem: LISTS, str_start: DELTA_4 };

/** A stretch shorter than this goes as it lies: the plan and the tables would cost what they save. */
const LEAST = 16384;

/** The furthest a link may lead for three bytes to hold it, its sign in the lowest bit. */
const FURTHEST = 8388607;

const signed = (n) => ((n << 1) ^ (n >> 31)) >>> 0;

/** The bytes of numbers of `width`, all the first ones together, then the second ones, and so on. */
function planes(numbers, width) {
	const n = numbers.length;
	const out = new Uint8Array(n * width);
	for (let b = 0; b < width; b++) for (let i = 0; i < n; i++) out[b * n + i] = numbers[i] >>> (8 * b);
	return out;
}

/**
 * Null when the stretch cannot be laid out along its lists: more different infos than two bytes number,
 * or a link that leads further than three do.
 */
function alongLists(words, first) {
	const n = words.length / 2;
	/** Where a link leads, counted from the stretch's first word. */
	const target = (i) => words[2 * i] - first;
	const within = (i) => i >= 0 && i < n;

	const counts = new Map();
	const pointedAt = new Uint8Array(n);
	for (let i = 0; i < n; i++) {
		const info = words[2 * i + 1];
		counts.set(info, (counts.get(info) ?? 0) + 1);
		if (words[2 * i] === 0) continue;
		const to = target(i);
		if (Math.abs(to - i) > FURTHEST) return null;
		if (within(to)) pointedAt[to] = 1;
	}
	if (counts.size > 65536) return null;
	// The commonest first, and by value where two are as common, so that the order is nobody's whim.
	const infos = [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || a - b);
	const rank = new Map(infos.map((info, r) => [info, r]));

	const starts = [];
	const which = new Uint8Array(n * 2);
	const ways = new Uint8Array(n);
	const far = [];
	const passed = new Uint8Array(n);
	let k = 0;
	let last = 0;
	const follow = (start) => {
		starts.push(signed(start - last));
		last = start;
		let i = start;
		for (;;) {
			passed[i] = 1;
			const r = rank.get(words[2 * i + 1]);
			which[2 * k] = r;
			which[2 * k + 1] = r >>> 8;
			const at = k++;
			if (words[2 * i] === 0) {
				ways[at] = END;
				return;
			}
			const to = target(i);
			const goesOn = within(to) && !passed[to];
			const way = to - i - NEAREST + 3;
			if (goesOn && way >= 3 && way <= 255) {
				ways[at] = way;
			} else {
				ways[at] = goesOn ? FAR : FAR_END;
				far.push(signed(to - i));
			}
			if (!goesOn) return;
			i = to;
		}
	};
	// TeX takes words from the top down, so the last word is the oldest, and from it down the macros
	// stand in the order they were defined in, those of one package together.
	for (let i = n - 1; i >= 0; i--) if (!pointedAt[i]) follow(i);
	// What is left goes round in circles, and has no start but the one it is given.
	for (let i = n - 1; i >= 0; i--) if (!passed[i]) follow(i);

	return {
		plan: [first, starts.length, infos.length, far.length],
		parts: [planes(starts, 4), planes(infos, 4), which, ways, planes(far, 3)],
	};
}

/**
 * `bytes`, the dump's runs back to back, laid out for gzip, and the plan to undo it. `runs` is an
 * offset in the memory and a length for each, flat, and `variables` where each of TeX's globals lies
 * (engine-build/out/memory-layout.json).
 */
export function shuffleDump({ runs, bytes }, variables) {
	const plan = [];
	const parts = [];
	let afterRaw = false;
	const raw = (from, to) => {
		if (from === to) return;
		// Two raw stretches in a row are one.
		if (afterRaw) plan[plan.length - 1] += to - from;
		else plan.push(RAW, to - from);
		afterRaw = true;
		parts.push(bytes.subarray(from, to));
	};

	let at = 0;
	for (let r = 0; r < runs.length; r += 2) {
		const [start, length] = [runs[r], runs[r + 1]];
		const wanted = Object.keys(LAYOUT)
			.map((name) => ({ kind: LAYOUT[name], ...variables[name] }))
			.filter((v) => v.offset !== undefined && v.offset < start + length && v.offset + v.bytes > start)
			.sort((a, b) => a.offset - b.offset);
		let done = 0;
		for (const v of wanted) {
			// The entries of the array that the run holds whole. A run starts on 8 bytes (packCoreDump), and
			// TeX's arrays on 4, so an entry of 8 may stand across two of the run's words.
			const into = Math.ceil(Math.max(0, start - v.offset) / 8) * 8;
			const from = v.offset + into - start;
			const to = from + Math.floor((Math.min(length, v.offset + v.bytes - start) - from) / 8) * 8;
			if (to - from < LEAST || from < done || from % 4 !== 0) continue;
			const words = new Uint32Array(bytes.slice(at + from, at + to).buffer);
			const laid =
				v.kind === DELTA_4
					? {
							plan: [],
							parts: [
								planes(
									words.map((w, i) => w - (i ? words[i - 1] : 0)),
									4,
								),
							],
						}
					: alongLists(words, (v.min ?? 0) + into / 8);
			if (laid === null) continue;
			raw(at + done, at + from);
			plan.push(v.kind, to - from, ...laid.plan);
			parts.push(...laid.parts);
			afterRaw = false;
			done = to;
		}
		raw(at + done, at + length);
		at += length;
	}

	const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
	let o = 0;
	for (const part of parts) {
		out.set(part, o);
		o += part.length;
	}
	return { plan, bytes: out };
}
