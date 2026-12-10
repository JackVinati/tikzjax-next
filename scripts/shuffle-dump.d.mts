/** Types for shuffle-dump.mjs, for the tests. Keep it in step with the .mjs beside it. */

export declare function shuffleDump(
	packed: { runs: readonly number[]; bytes: Uint8Array },
	variables: Readonly<Record<string, { offset: number; bytes: number; min?: number }>>,
): { plan: number[]; bytes: Uint8Array };
