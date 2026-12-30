import test from "node:test";
import assert from "node:assert/strict";
import { reportCharts } from "../src/analyticsCharts.js";

const scored = Object.freeze({
  wdTotal: 10, bp: 20, total: 12, phAch: 10, cqAch: 2, ipAch: 0, effAch: 0,
  comp: 40, assigned: 5, name: "Sprint 009 - A very long nickname",
});

test("report charts keep caption order, sprint numbers and open status after filtering", () => {
  const charts = reportCharts([scored, { wdTotal: 0 }, scored, scored], [
    { number: 7, locked: true }, { number: 8 }, { number: 9, locked: true }, { number: 10, locked: false },
  ], false, { animate: false, scale: 2 });
  assert.deepEqual(charts.map(c => c.title), [
    "Score composition", "Achieved vs target", "Strengths", "Score contribution",
    "Parameter trends", "Hours utilization", "Ticket throughput",
  ]);
  assert.ok(charts.every(c => c.config.options.animation === false));
  for (const i of [0, 1, 4, 5, 6]) {
    assert.deepEqual(charts[i].config.data.labels, ["Sprint 007", "Sprint 009", ["Sprint 010", "Open"]]);
  }
  for (const i of [1, 4]) {
    const line = charts[i].config.data.datasets[0];
    assert.equal(line.segment.borderDash({ p0DataIndex: 0, p1DataIndex: 1 }), undefined);
    assert.deepEqual(line.segment.borderDash({ p0DataIndex: 1, p1DataIndex: 2 }), [5, 4]);
  }
  assert.equal(charts[3].config.type, "doughnut");
  assert.deepEqual(charts[3].config.data.datasets[0].data, [30, 6]);
});

test("offsetting positive and negative contributions are visible even at zero net score", () => {
  const charts = reportCharts([{ ...scored, total: 0, cqAch: -10 }], [{ number: 1, locked: true }], true);
  assert.deepEqual(charts[0].config.data.datasets[1].data, [-10]);
  assert.equal(charts[3].config.type, "bar");
  assert.deepEqual(charts[3].config.data.datasets[0].data, [10, -10]);
});

test("dates without activity leave seven explanatory empty states", () => {
  const charts = reportCharts([{ wdTotal: 10, bp: 10, total: 0 }], [{ number: 1 }]);
  assert.equal(charts.length, 7);
  assert.ok(charts.every(c => c.config === null && c.empty));
});

test("Issue Persistence has gaps only for zero closures, including in PDF charts", () => {
  const results = [
    { ...scored, closed: 5, ipPct: 100 },
    { ...scored, closed: 0, zeroClosed: true, ipPct: 100 },
    { ...scored, closed: 5, ipPct: 0 },
  ];
  for (const opts of [undefined, { animate: false, scale: 2 }]) {
    const charts = reportCharts(results, [{ number: 1 }, { number: 2 }, { number: 3 }], false, opts);
    assert.deepEqual(charts[4].config.data.datasets[2].data, [100, null, 0]);
  }
});
