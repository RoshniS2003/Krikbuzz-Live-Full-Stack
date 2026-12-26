import test from 'node:test';
import assert from 'node:assert/strict';
import { points, overs, runRate, openOver } from '../src/scoring.js';
import { nextDelivery } from '../src/simulator.js';

test('prediction points: all nine pairs', () => {
  const got = [3, 8, 12].map((runs) => ['0-5', '6-10', '11+'].map((b) => points(b, runs)));
  assert.deepEqual(got, [[10, 3, 0], [3, 10, 3], [0, 3, 10]]);
});

test('overs and run rate', () => {
  assert.equal(overs(33), '5.3');
  assert.equal(runRate(46, 33), 8.36);
  assert.equal(runRate(0, 0), 0);
});

test('open over moves across innings and match loop', () => {
  assert.deepEqual(openOver({ cycle: 1, innings: 2, over: 19, inningsEnd: true }), { cycle: 2, innings: 1, over: 0 });
});

test('5000 deliveries keep totals consistent', () => {
  let last = null;
  let runs = 0;
  let legal = 0;
  for (let i = 0; i < 5000; i++) {
    if (!last || last.inningsEnd) { runs = 0; legal = 0; }
    last = nextDelivery(last);
    runs += last.totalRuns;
    legal += last.isLegal ? 1 : 0;
    assert.equal(last.after.runs, runs);
    assert.equal(last.after.legalBalls, legal);
    assert.ok(last.after.wickets <= 10 && legal <= 120);
    assert.ok(last.striker && last.striker !== last.nonStriker);
  }
  assert.ok(last.cycle > 1);
});

test('no prediction for a 21st over', () => {
  assert.deepEqual(openOver({ cycle: 1, innings: 1, over: 19, inningsEnd: false }), { cycle: 1, innings: 2, over: 0 });
  assert.deepEqual(openOver({ cycle: 1, innings: 2, over: 19, inningsEnd: false }), { cycle: 2, innings: 1, over: 0 });
});
