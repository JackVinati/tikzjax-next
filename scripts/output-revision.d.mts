/**
 * Types for output-revision.mjs, so the tests read the corpus and the record with the same code that
 * writes the record. Keep it in step with the .mjs beside it.
 */

export interface OutputRecord {
	/** OUTPUT_REVISION when the outputs were recorded. */
	revision: string;
	/** PACKAGE_REVISIONS when they were. */
	packages: Record<string, string>;
	/** ENGINE_ID of the worker the corpus was last checked against. */
	engine: string;
	/** Fixture name -> sha256 of TeX's errors and its SVG. */
	outputs: Record<string, string>;
}

export declare function outputRevision(root: string): string;

export declare function packageRevisions(root: string): Record<string, string>;

export declare function packagesNamed(
	root: string,
	fixture: string,
	packages: Record<string, string>,
): string[];

export declare function goldenOutputs(root: string): Record<string, string>;

export declare function readRecord(root: string): OutputRecord | null;

export declare function compare(
	record: OutputRecord | null,
	outputs: Record<string, string>,
): { changed: string[]; added: string[]; gone: string[] };

export declare function record(
	root: string,
	engine: string,
	accepted?: string[],
): { written: boolean; refused: string[]; changed: string[]; added: string[]; gone: string[] };

export declare function bumpAdvice(changed: string[]): string;
