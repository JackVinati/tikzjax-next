import { describe, expect, it } from 'vitest';
import { culprits, readAgain } from '../engine-src/probes';

/*
 * engine-src/probes.ts tells the files TeX missed and went on to read, which can explain a diagram
 * that drew nothing, from the ones it only looked for (internal/DECISIONS.md D43, issue #12).
 */

/** The transcripts of the empty-document and input-quoted-missing fixtures, as the engine writes them. */
const PROBED = [
	'("chemfig.sty" (chemfig.tex (simplekv.tex) (pgflibraryarrows.meta.code.tex)))',
	'("l3backend-dvips.def") (TeXinputs:"input.aux") [1] (input.aux) )',
	'Output written on input.dvi (1 page, 444 bytes).',
];
const READ = [
	'("l3backend-dvips.def") (TeXinputs:"input.aux") (TeXinputs:"nosuchfile.tex")',
	'[1] (input.aux) )',
	'Output written on input.dvi (1 page, 444 bytes).',
];

describe('readAgain', () => {
	it('reads the names TeX opened again under its own area', () => {
		expect([...readAgain(PROBED)]).toEqual(['input.aux']);
		expect([...readAgain(READ)]).toEqual(['input.aux', 'nosuchfile.tex']);
	});

	it('reads a name without quotes', () => {
		expect([...readAgain(['(TeXinputs:nosuchfile.tex)'])]).toEqual(['nosuchfile.tex']);
	});

	it('reads a name TeX broke across two lines of its log', () => {
		expect([...readAgain(['(TeXinputs:"nosuch', 'file.tex")'])]).toEqual(['nosuchfile.tex']);
	});

	it('reads a name of \\input{…} as the miss was recorded, without its braces', () => {
		expect([
			...readAgain(['No file input.aux.', '(TeXinputs:{nosuchfile.tex}) [1] (input.aux) )']),
		]).toEqual(['nosuchfile.tex']);
	});

	it('reads the transcript file too, where TeX writes alone after \\batchmode', () => {
		const terminal = ['(input.tex', 'LaTeX2e <2023-11-01> patch level 1'];
		const file = [
			'(input.tex',
			'("l3backend-dvips.def")',
			'(TeXinputs:"nosuchfile.tex") [1] (input.aux) )',
		];
		expect([...readAgain(terminal)]).toEqual([]);
		expect([...readAgain(terminal, file)]).toEqual(['nosuchfile.tex']);
	});
});

describe('culprits', () => {
	it('is no file pgf only looked for, as in issue #12', () => {
		expect(culprits(['tikzlibraryarrows.meta.code.tex'], readAgain(PROBED))).toEqual([]);
	});

	it('is a file TeX went on to read', () => {
		expect(culprits(['nosuchfile.tex'], readAgain(READ))).toEqual(['nosuchfile.tex']);
	});

	it('is never a file of the job, which TeX opens as a matter of course', () => {
		expect(culprits(['input.aux'], readAgain(READ))).toEqual([]);
		expect(culprits(['input.aux', 'input.toc'], undefined)).toEqual([]);
	});

	it('is every other miss, in order, when there is no log to tell them apart', () => {
		expect(culprits(['tikzlibraryarrows.meta.code.tex', 'nosuchfile.tex'], undefined)).toEqual([
			'tikzlibraryarrows.meta.code.tex',
			'nosuchfile.tex',
		]);
	});
});
