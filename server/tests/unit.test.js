import test from 'node:test';
import assert from 'node:assert/strict';
import { computeInningsStats, formatOvers, runsToBucket, scorePrediction } from '../src/engine/scorecard.js';
import { hashPassword, verifyPassword, signToken, verifyToken } from '../src/auth/crypto.js';
import { askTheMatch } from '../src/ai/ask.js';

test('overs count legal balls only (wides and no-balls do not increment)', () => {
  const balls = [
    { seq: 1, innings: 1, over: 1, batsman: 'A', bowler: 'B', batRuns: 1, extras: 0, extraType: 'none', isLegal: true, isWicket: false },
    { seq: 2, innings: 1, over: 1, batsman: 'A', bowler: 'B', batRuns: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false },
    { seq: 3, innings: 1, over: 1, batsman: 'A', bowler: 'B', batRuns: 4, extras: 1, extraType: 'noball', isLegal: false, isWicket: false },
    { seq: 4, innings: 1, over: 1, batsman: 'A', bowler: 'B', batRuns: 6, extras: 0, extraType: 'none', isLegal: true, isWicket: false },
  ];
  const s = computeInningsStats(balls, 5);
  assert.equal(s.runs, 13);
  assert.equal(s.legalBalls, 2);
  assert.equal(s.overs, '0.2');
  assert.equal(s.runRate, 39);
  assert.equal(formatOvers(11), '1.5');
});

test('prediction bucket scoring (10 exact, 3 adjacent, 0 far)', () => {
  assert.equal(runsToBucket(0), '0-5');
  assert.equal(runsToBucket(5), '0-5');
  assert.equal(runsToBucket(6), '6-10');
  assert.equal(runsToBucket(10), '6-10');
  assert.equal(runsToBucket(11), '11+');
  assert.equal(scorePrediction('0-5', 4).points, 10);
  assert.equal(scorePrediction('0-5', 8).points, 3);
  assert.equal(scorePrediction('0-5', 14).points, 0);
  assert.equal(scorePrediction('6-10', 15).points, 3);
});

test('password hashing & JWT verification reject tampering', () => {
  const hash = hashPassword('Secret123');
  assert.equal(verifyPassword('Secret123', hash), true);
  assert.equal(verifyPassword('Wrong', hash), false);
  const token = signToken({ sub: 'u1', role: 'fan' }, 'test-secret');
  assert.equal(verifyToken(token, 'test-secret').sub, 'u1');
  assert.equal(verifyToken(token, 'other-secret'), null);
});

test('Ask the match refuses unanswerable questions without inventing numbers', async () => {
  const res = await askTheMatch({
    question: 'What is the weather forecast tomorrow and who will win?',
    match: { teamA: 'A', teamB: 'B', teamAShort: 'A', teamBShort: 'B', totalOvers: 5, innings: 1, edition: 1, venue: 'Mumbai', target: null },
    editionBalls: [],
    config: { geminiApiKey: '', groqApiKey: '', openrouterApiKey: '' },
  });
  assert.equal(res.refused, true);
});