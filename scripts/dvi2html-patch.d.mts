/**
 * Types for dvi2html-patch.mjs, so the tests exercise the patch the build applies rather than a copy
 * of it. Only what a test needs is declared; keep it in step with the .mjs beside it.
 */
import type { Plugin } from 'esbuild';

export declare function patchDvi2html(code: string): string;

/** putSVG's marker handling as the bundle spells it, `V` for its argument and `HEADER` for the root's tag. */
export declare const PICTURE_MARKERS_SHAPE: string;

/** The three places the patch for fonts dvi2html does not know edits, as the bundle spells them. */
export declare const HEADER_LENGTH_SHAPE: string;
export declare const FONT_PARAMETERS_SHAPE: string;
export declare const METRICS_SHAPE: string;

export declare function dvi2htmlPatch(): Plugin;
