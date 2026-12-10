import { describe, expect, it } from 'vitest';
import { DELTA_4, LISTS, RAW, shuffledLength, unshuffle } from '../engine-src/unshuffle';
import { shuffleDump } from '../scripts/shuffle-dump.mjs';

/*
 * The build lays the core dump out for gzip and the worker puts it back (internal/DECISIONS.md D50).
 * The build compares the two for the dump it ships. These hold the pair to every shape of list TeX's
 * memory can have, in another engine's dump too: a word that came back wrong would be a macro that does
 * something else, in whatever diagram used it first.
 */

/** A seeded LCG: the same memories on every machine. */
function lcg(seed: number): () => number {
	let s = seed >>> 0;
	return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

/** Not `toEqual`, which takes seconds over a hundred thousand bytes. */
const same = (a: Uint8Array, b: Uint8Array): boolean =>
	a.length === b.length && a.every((x, i) => x === b[i]);

const WORDS = 4096;

/** A memory's bytes with TeX's `mem` in it, `WORDS` words from index `first`, after `before` bytes. */
function memory(words: Uint32Array, before = 4, first = 0) {
	const bytes = new Uint8Array(Math.ceil((before + words.byteLength) / 8) * 8 + 8);
	for (let i = 0; i < before; i++) bytes[i] = i + 1;
	bytes.set(new Uint8Array(words.buffer), before);
	bytes[bytes.length - 1] = 9;
	// The array starts `first` words before the run does.
	const variables = {
		mem: { offset: 800_000 + before - first * 8, bytes: (first + WORDS) * 8, min: 0, max: 0, entry: 8 },
	};
	return { packed: { runs: [800_000, bytes.length], bytes }, variables };
}

function roundTrip(words: Uint32Array, before?: number, first?: number) {
	const { packed, variables } = memory(words, before, first);
	const { plan, bytes } = shuffleDump(packed, variables);
	expect(shuffledLength(plan)).toBe(bytes.length);
	expect(same(unshuffle(bytes, plan, packed.bytes.length), packed.bytes)).toBe(true);
	return { plan, bytes, size: packed.bytes.length };
}

/** `WORDS` words whose links are `link(i)`, an index in `mem`, and whose infos are `info(i)`. */
function wordsOf(link: (i: number) => number, info: (i: number) => number): Uint32Array {
	const words = new Uint32Array(WORDS * 2);
	for (let i = 0; i < WORDS; i++) {
		words[2 * i] = link(i);
		words[2 * i + 1] = info(i);
	}
	return words;
}

describe('the core dump, laid out for gzip and put back', () => {
	it.each<[string, (i: number) => number]>([
		['one list down the whole memory', (i) => (i === 0 ? 0 : i - 1)],
		['no list at all', () => 0],
		['every word pointing at itself', (i) => i],
		['a ring', (i) => (i + 1) % WORDS],
		['rings of three', (i) => (i % 3 === 2 ? i - 2 : Math.min(i + 1, WORDS - 1))],
		['every list running into one word', () => 7],
		['links below and above the stretch', (i) => (i % 2 ? 8_000_000 : 1_000_000)],
	])('is the same with %s', (_name, link) => {
		const { plan } = roundTrip(wordsOf(link, (i) => i % 100));
		expect(plan).toContain(LISTS);
	});

	it('is the same for memories at random, wherever the array stands in its run', () => {
		const rand = lcg(50);
		for (let n = 0; n < 40; n++) {
			const near = rand() < 0.5;
			const words = wordsOf(
				(i) => {
					const r = rand();
					if (r < 0.2) return 0;
					if (r < 0.25) return Math.floor(rand() * 8_000_000);
					return near ? Math.max(0, i - Math.floor(rand() * 9)) : Math.floor(rand() * WORDS);
				},
				() => (rand() < 0.3 ? 0 : Math.floor(rand() * (near ? 300 : 4294967296))),
			);
			roundTrip(words, [0, 4, 8, 12][n % 4], [0, 1, 7_354_952][n % 3]);
		}
	});

	it('is the same for an array kept as differences, between others', () => {
		const rand = lcg(7);
		const bytes = new Uint8Array(120_000).map(() => (rand() < 0.5 ? 0 : Math.floor(rand() * 256)));
		const variables = {
			str_start: { offset: 30_004, bytes: 100_000 },
			hash: { offset: 96, bytes: 24_000 },
		};
		const { plan, bytes: out } = shuffleDump({ runs: [0, 60_000, 72_000, 60_000], bytes }, variables);
		// Cut by the end of the run, and on into the next.
		expect(plan.filter((_, i) => i % 2 === 0)).toEqual([RAW, DELTA_4, RAW, DELTA_4, RAW]);
		expect(same(unshuffle(out, plan, bytes.length), bytes)).toBe(true);
	});

	it('leaves as it lies what it could not put back, or is not worth it', () => {
		const asItLies = (bytes: Uint8Array) => {
			const { plan } = shuffleDump(
				{ runs: [0, bytes.length], bytes },
				{ mem: { offset: 0, bytes: bytes.length } },
			);
			expect(plan).toEqual([RAW, bytes.length]);
		};
		asItLies(new Uint8Array(800).fill(3));
		// More infos than two bytes number, and a link further than three do.
		asItLies(new Uint8Array(new Uint32Array(140_000).map((_, i) => (i % 2 ? i : 0)).buffer));
		asItLies(
			new Uint8Array(
				wordsOf(
					(i) => (i === 9 ? 4_000_000_000 : 0),
					() => 1,
				).buffer,
			),
		);
	});

	it('refuses bytes that are not the ones the plan is for', () => {
		const { plan, bytes, size } = roundTrip(
			wordsOf(
				(i) => Math.max(0, i - 1),
				() => 5,
			),
		);
		expect(() => unshuffle(bytes.subarray(0, bytes.length - 1), plan, size)).toThrow('core dump');
		expect(() => unshuffle(bytes, plan, size + 8)).toThrow('core dump');
		expect(() => unshuffle(bytes, [9, size], size)).toThrow('does not know');
	});
});
