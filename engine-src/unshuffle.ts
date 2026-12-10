/**
 * The core dump's bytes put back in the order TeX has them in.
 *
 * The build does not gzip the dump's runs as they lie (scripts/shuffle-dump.mjs, internal/DECISIONS.md
 * D50). Most of them are TeX's `mem`, macro definitions kept as linked lists of tokens, scattered over
 * the array by the order TeX freed and took the words in, and gzip finds little to repeat there. Laid
 * along the lists they read as the macros they are, and the dump takes 60% of the bytes, which is what
 * brings main.js under the 5 MB a file Obsidian Sync Standard copies.
 *
 * A plan goes with the bytes: what stands next, and how it was laid out. Nothing is lost either way.
 * The build undoes its own work before it ships it and stops if one byte differs, so the memory TeX
 * starts from is the one the engine build dumped.
 */

/** As it lies. Its length. */
export const RAW = 0;
/** Words of 4 bytes, each less the one before it, all their first bytes, then their second… Its length. */
export const DELTA_4 = 1;
/**
 * Memory words of TeX's, a link and an info of 4 bytes each, along the lists they make. Its length;
 * then the index in `mem` of the first word, how many lists there are, how many different infos, and
 * how many links lead far.
 *
 * Five tables, the first two and the last in planes, as above:
 *
 *  - where each list starts, as a difference from the one before, its sign in the lowest bit;
 *  - the infos that occur, the commonest first;
 *  - for each word along the lists, which of the infos it has, in two bytes;
 *  - for each word, a byte for its link: END for a link of 0, FAR or FAR_END for one in the last table,
 *    and else how far it points from its own word, from NEAREST up;
 *  - how far the far ones point, in three bytes, the sign in the lowest bit.
 *
 * A list ends at END, and at FAR_END, a link out of the stretch or to a word already passed.
 */
export const LISTS = 2;

const END = 0;
const FAR_END = 2;
/** The byte 3 stands for this distance, 4 for the next, and so on to 255. */
const NEAREST = -126;

/** How many numbers each kind takes in the plan, its own included. */
const PLAN_LENGTH = [2, 2, 6];

/** A number with its sign in the lowest bit, as the signed number. */
const unsigned = (n: number): number => (n >>> 1) ^ -(n & 1);

/** The `count` 4-byte numbers whose planes start at `at`. */
function planesOf4(packed: Uint8Array, at: number, count: number): Uint32Array {
	const out = new Uint32Array(count);
	const b = at + count;
	const c = b + count;
	const d = c + count;
	for (let i = 0; i < count; i++)
		out[i] = packed[at + i]! | (packed[b + i]! << 8) | (packed[c + i]! << 16) | (packed[d + i]! << 24);
	return out;
}

/** How many bytes the plan's parts take as shipped. */
export function shuffledLength(plan: readonly number[]): number {
	let total = 0;
	for (let p = 0; p < plan.length; p += PLAN_LENGTH[plan[p]!] ?? plan.length) {
		const length = plan[p + 1] ?? 0;
		total +=
			plan[p] === LISTS
				? (plan[p + 3]! + plan[p + 4]!) * 4 + (length / 8) * 3 + plan[p + 5]! * 3
				: length;
	}
	return total;
}

/**
 * The `size` bytes the build shuffled into `packed` by `plan`.
 *
 * The walk along the lists is nearly the whole cost, 645,000 words of it at each start of the engine,
 * and where there is no JIT, under Lockdown Mode, each step of it is interpreted: hence one byte to
 * read for most links, and an end that is written down rather than found out.
 *
 * Checked for length only, at the end: a plan and its bytes are the build's own and travel in one
 * file, and an index out of the buffer writes nothing.
 */
export function unshuffle(packed: Uint8Array, plan: readonly number[], size: number): Uint8Array {
	const out = new Uint8Array(size);
	let from = 0;
	let at = 0;
	for (let p = 0; p < plan.length;) {
		const kind = plan[p]!;
		const length = plan[p + 1]!;
		switch (kind) {
			case RAW:
				out.set(packed.subarray(from, from + length), at);
				from += length;
				break;
			case DELTA_4: {
				const steps = planesOf4(packed, from, length / 4);
				const words = new Uint32Array(out.buffer, at, length / 4);
				let last = 0;
				for (let i = 0; i < steps.length; i++) words[i] = last = (last + steps[i]!) >>> 0;
				from += length;
				break;
			}
			case LISTS:
				from += alongLists(packed, from, plan, p, new Uint32Array(out.buffer, at, length / 4));
				break;
			default:
				throw new Error(`the core dump is laid out in a way this engine does not know: ${kind}`);
		}
		at += length;
		p += PLAN_LENGTH[kind]!;
	}
	if (at !== size || from !== packed.length)
		throw new Error(`the core dump came to ${at} B from ${from}, not ${size} B from ${packed.length}`);
	return out;
}

/** `words` from the tables at `from`, for the LISTS part of `plan` at `p`. How many bytes they took. */
function alongLists(
	packed: Uint8Array,
	from: number,
	plan: readonly number[],
	p: number,
	words: Uint32Array,
): number {
	const n = words.length / 2;
	const first = plan[p + 2]!;
	const starts = planesOf4(packed, from, plan[p + 3]!);
	let at = from + starts.length * 4;
	const infos = planesOf4(packed, at, plan[p + 4]!);
	at += infos.length * 4;
	// A copy, because two-byte numbers have to lie on two bytes.
	const which = new Uint16Array(packed.slice(at, at + n * 2).buffer);
	at += n * 2;
	const ways = packed.subarray(at, at + n);
	at += n;
	const fars = plan[p + 5]!;
	const low = packed.subarray(at, at + fars);
	const middle = packed.subarray(at + fars, at + 2 * fars);
	const high = packed.subarray(at + 2 * fars, at + 3 * fars);

	let start = 0;
	let k = 0;
	let f = 0;
	for (let s = 0; s < starts.length; s++) {
		start += unsigned(starts[s]!);
		let i = start;
		for (;;) {
			words[2 * i + 1] = infos[which[k]!]!;
			const way = ways[k++]!;
			if (way > FAR_END) {
				const to = i + way + (NEAREST - 3);
				words[2 * i] = first + to;
				i = to;
				continue;
			}
			if (way === END) break;
			const to = i + unsigned(low[f]! | (middle[f]! << 8) | (high[f]! << 16));
			f++;
			words[2 * i] = first + to;
			if (way === FAR_END) break;
			i = to;
		}
	}
	return at + 3 * fars - from;
}
