/** every agent code in the unit mapped to the code it reports to, null at a root */
export type ReportsToEdges = ReadonlyMap<string, string | null>;

/**
 * whether pointing `agentCode` at `reportsTo` would close a loop — the tree is hand-set and has
 * no cycle protection of its own, so the write path calls this and refuses on true
 * (spec/domain.md §4, Tree, leaders, promotion).
 */
export function wouldCycle(
	edges: ReportsToEdges,
	agentCode: string,
	reportsTo: string | null,
): boolean {
	// walking up from the proposed parent reaches agentCode only by coming back down its own subtree
	let node = reportsTo;
	// a walk longer than the edge count has revisited a node: a cycle already in the stored tree
	for (let steps = 0; steps <= edges.size; steps++) {
		if (node === null) return false;
		if (node === agentCode) return true;
		node = edges.get(node) ?? null;
	}
	return true;
}
