/**
 * The metrics dvi2html draws \mathfrak, \mathscr and the Euler script letters with.
 *
 * dvi2html places each character by its font's metrics, which it has for 112 fonts and not for these.
 * TeX reads theirs from the files bundled with the engine, and ./library.ts gives dvi2html the same
 * ones through here: the build has it ask `metricsOf` before its own table
 * (scripts/dvi2html-patch.mjs). A module of its own, so that neither of the two imports the other.
 */

/**
 * The fonts given this way, which are those with a face among the plugin's too: Fraktur, eufm and bold
 * eufb; Euler script, eusm and bold eusb; and the formal script of \mathscr, rsfs. Any other font
 * whose metrics are bundled, as the TS1 ones are, has no face, and its characters would be drawn in
 * whatever font the reader has: dvi2html goes on refusing those by name, which the error card reports.
 */
export const DRAWN_FROM_BUNDLE = /^(?:eu[fs][mb]|rsfs)(?:5|7|10)$/;

let bundled: (font: string) => Uint8Array | undefined = () => undefined;

/** Where the metrics of a font are found, by its name. */
export const giveMetrics = (find: (font: string) => Uint8Array | undefined) => {
	bundled = find;
};

export const metricsOf = (font: string): Uint8Array | undefined =>
	DRAWN_FROM_BUNDLE.test(font) ? bundled(font) : undefined;
