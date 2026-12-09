/**
 * Which of the files TeX missed could explain a diagram that drew nothing (internal/DECISIONS.md D43).
 *
 * Most misses are probes. TeX looks for a file to find out whether it exists: pgf's library loader
 * tries `tikzlibrary<name>.code.tex` before `pgflibrary<name>.code.tex`, pgfplots \openin's names for
 * that alone, and LaTeX asks \filesize. Each miss is recorded (library.ts change 6), and a block
 * that drew nothing was told that the first of them "is not bundled": `\usepackage{chemfig}` over an
 * empty document blamed `tikzlibraryarrows.meta.code.tex`, which pgf never needed (issue #12).
 *
 * TeX itself says which misses mattered. A file it is to read, by \input or by LaTeX's \usepackage
 * or \input, it tries a second time under its own area when the first try misses (tex.web,
 * start_input), and the fork answers that second try with an empty file, whose name TeX prints as
 * it opens it: `(TeXinputs:"notbundled.sty")`. A probe, \openin or \filesize, tries once. So a miss
 * is evidence when the log shows TeX opening it again under `TeXinputs:`, and not otherwise.
 *
 * Without a log, which "Capture the TeX log" turned off leaves, there is nothing to tell them apart
 * by, and every miss counts, as it did before.
 */

/** Job-local files TeX opens as a matter of course, which never explain anything. */
const JOB_LOCAL = /\.(aux|log|dvi|toc|out|nav|snm)$/;

/** TeX's second try at a file it is to read, as it prints it: quoted, or not when the name had no quotes. */
const READ_AGAIN = /TeXinputs:(?:"([^"]+)"|([^\s()"]+))/g;

/**
 * A name as the fork's reset() records a miss of it: without the braces of `\input{name}`, which
 * TeX keeps in the name and prints in its second try, `(TeXinputs:{name})`.
 */
const asRecorded = (name: string): string => name.replace(/^\{/, '').replace(/\}.*$/, '');

/**
 * The files TeX opened again under its own area, by its logs: what it said on the terminal and,
 * since \batchmode sends everything after it there alone, its transcript file. TeX breaks a line of
 * its log at 79 characters, a name too, so the lines of each are joined as they were before it broke
 * them.
 */
export function readAgain(...logs: readonly (readonly string[])[]): Set<string> {
	const names = new Set<string>();
	for (const log of logs) {
		for (const m of log.join('').matchAll(READ_AGAIN)) {
			const name = m[1] ?? m[2];
			if (name !== undefined) names.add(asRecorded(name));
		}
	}
	return names;
}

/**
 * The misses that could explain a diagram that drew nothing, in the order TeX met them: those TeX
 * went on to read, or every miss when there is no log to say (`read` undefined).
 */
export function culprits(missing: readonly string[], read: ReadonlySet<string> | undefined): string[] {
	return missing.filter((name) => !JOB_LOCAL.test(name) && (read === undefined || read.has(name)));
}
