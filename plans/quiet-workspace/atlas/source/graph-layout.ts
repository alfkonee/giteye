// Feed the design study's synthetic revisions through GitEye's own lane allocator.
import { layoutCommitGraph, laneX, COMMIT_ROW_HEIGHT } from '../../../../src/components/commit-history/commit-graph';
const commits = JSON.parse(await Bun.stdin.text());
console.log(JSON.stringify({ rows: Object.fromEntries(layoutCommitGraph(commits)), xs: Array.from({ length: 10 }, (_, i) => laneX(i)), height: COMMIT_ROW_HEIGHT }));
