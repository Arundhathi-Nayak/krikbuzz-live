import { ROSTERS } from './teams.js';
import { computeInningsStats, computeMatchSnapshot, formatOvers, scorePrediction } from './scorecard.js';
import { generateBallCommentary } from '../ai/commentary.js';
import { generateInningsSummary } from '../ai/summary.js';

const WICKET_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out', 'stumped'];

function weightedOutcome() {
  const r = Math.random();
  if (r < 0.24) return { batRuns: 0, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.56) return { batRuns: 1, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.68) return { batRuns: 2, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.71) return { batRuns: 3, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.84) return { batRuns: 4, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.91) return { batRuns: 6, extras: 0, extraType: 'none', isLegal: true, isWicket: false };
  if (r < 0.945) return { batRuns: 0, extras: 1, extraType: 'wide', isLegal: false, isWicket: false };
  if (r < 0.965) return { batRuns: Math.random() < 0.4 ? 1 : 0, extras: 1, extraType: 'noball', isLegal: false, isWicket: false };
  return {
    batRuns: 0,
    extras: 0,
    extraType: 'none',
    isLegal: true,
    isWicket: true,
    wicketType: WICKET_TYPES[Math.floor(Math.random() * WICKET_TYPES.length)],
  };
}

function selectActivePlayers(balls, battingKey, bowlingKey) {
  const batters = ROSTERS[battingKey].batters;
  const bowlers = ROSTERS[bowlingKey].bowlers;
  const legalBalls = balls.filter((b) => b.isLegal).length;
  const overIndex = Math.floor(legalBalls / 6);

  const dismissed = new Set(balls.filter((b) => b.isWicket).map((b) => b.dismissedPlayer || b.batsman));
  const alive = batters.filter((name) => !dismissed.has(name));
  const onStrike = alive[0] || batters[batters.length - 1];
  const bowler = bowlers[overIndex % bowlers.length];
  return { batsman: onStrike, bowler };
}

export function createMatchSimulator({ repo, pubsub, config }) {
  let timer = null;
  let busy = false;

  async function scoreCompletedOver(matchId, edition, innings, overNum, actualRuns) {
    const preds = await repo.getUnscoredPredictionsForOver(matchId, edition, innings, overNum);
    if (!preds.length) return;
    const updates = [];
    for (const p of preds) {
      const scored = scorePrediction(p.bucket, actualRuns);
      await repo.markPredictionScored(p.id, scored);
      updates.push({ userId: p.userId, ...scored });
    }
    const leaderboard = await repo.getLeaderboard(matchId);
    pubsub.publish(matchId, {
      type: 'leaderboard',
      matchId,
      innings,
      over: overNum,
      actualRuns,
      leaderboard,
    });
  }

  async function bowlNextBall(matchId = 'demo', override = null) {
    const match = await repo.getMatch(matchId);
    if (!match) throw new Error(`Match ${matchId} not found`);

    let { edition, innings, target, lastSeq } = match;
    let editionBalls = await repo.getEditionBalls(matchId, edition);
    let innBalls = editionBalls.filter((b) => b.innings === innings);
    let innStats = computeInningsStats(innBalls, match.totalOvers, innings === 2 ? target : null);

    // If previous match finished, loop smoothly into next edition (seq NEVER resets!)
    if (innings === 2 && innStats.isComplete) {
      edition += 1;
      innings = 1;
      target = null;
      editionBalls = [];
      innBalls = [];
      innStats = computeInningsStats([], match.totalOvers, null);
      await repo.updateMatchState(matchId, {
        edition,
        innings,
        target,
        lastSeq,
        status: 'live',
        resultText: '',
      });
      pubsub.publish(matchId, { type: 'match_reset', matchId, edition, innings: 1 });
    }

    const battingKey = innings === 1 ? match.teamAShort : match.teamBShort;
    const bowlingKey = innings === 1 ? match.teamBShort : match.teamAShort;
    const { batsman, bowler } = selectActivePlayers(innBalls, battingKey, bowlingKey);

    const outcome = override
      ? {
          batRuns: Number(override.runs ?? 0),
          extras: override.extraType === 'wide' || override.extraType === 'noball' ? 1 : 0,
          extraType: override.extraType || 'none',
          isLegal: override.extraType !== 'wide' && override.extraType !== 'noball',
          isWicket: Boolean(override.isWicket),
          wicketType: override.isWicket ? override.wicketType || 'caught' : '',
        }
      : weightedOutcome();

    const seq = lastSeq + 1;
    const legalBefore = innStats.legalBalls;
    const overNum = Math.floor(legalBefore / 6) + 1;
    const legalAfter = legalBefore + (outcome.isLegal ? 1 : 0);
    const ballInOver = outcome.isLegal ? ((legalAfter - 1) % 6) + 1 : (legalBefore % 6) + 1;
    const overDisplay = formatOvers(legalAfter);

    const ball = await repo.insertBall({
      matchId,
      seq,
      edition,
      innings,
      over: overNum,
      ballInOver,
      overDisplay,
      batsman,
      bowler,
      batRuns: outcome.batRuns,
      extras: outcome.extras,
      extraType: outcome.extraType,
      isLegal: outcome.isLegal,
      isWicket: outcome.isWicket,
      wicketType: outcome.wicketType || '',
      dismissedPlayer: outcome.isWicket ? batsman : '',
      commentary: '',
      createdAt: new Date().toISOString(),
    });

    const updatedEditionBalls = [...editionBalls, ball];
    const updatedInnBalls = updatedEditionBalls.filter((b) => b.innings === innings);
    const afterStats = computeInningsStats(updatedInnBalls, match.totalOvers, innings === 2 ? target : null);

    let nextInnings = innings;
    let nextTarget = target;
    let resultText = '';
    let inningsEnded = false;

    if (afterStats.isComplete) {
      inningsEnded = true;
      if (innings === 1) {
        nextInnings = 2;
        nextTarget = afterStats.runs + 1;
      } else {
        const inn1Stats = computeInningsStats(
          updatedEditionBalls.filter((b) => b.innings === 1),
          match.totalOvers,
          null
        );
        if (afterStats.runs >= target) {
          resultText = `${match.teamB} won by ${10 - afterStats.wickets} wickets`;
        } else if (afterStats.runs === inn1Stats.runs) {
          resultText = 'Match tied!';
        } else {
          resultText = `${match.teamA} won by ${inn1Stats.runs - afterStats.runs} runs`;
        }
      }
    }

    await repo.updateMatchState(matchId, {
      edition,
      innings: nextInnings,
      target: nextTarget,
      lastSeq: seq,
      status: 'live',
      resultText,
    });

    const updatedMatch = {
      ...match,
      edition,
      innings: nextInnings,
      target: nextTarget,
      lastSeq: seq,
      resultText,
    };
    const snapshot = computeMatchSnapshot(updatedMatch, updatedEditionBalls);

    // 1. Broadcast ball IMMEDIATELY (never blocked by AI!)
    const event = {
      ...ball,
      type: 'ball',
      score: {
        runs: afterStats.runs,
        wickets: afterStats.wickets,
        overs: afterStats.overs,
        legalBalls: afterStats.legalBalls,
        runRate: afterStats.runRate,
        target: afterStats.target,
        requiredRunRate: afterStats.requiredRunRate,
      },
      snapshot,
      resultText,
    };
    pubsub.publish(matchId, event);

    // 2. Score predictions if this over completed or innings ended
    const overFinished = (outcome.isLegal && legalAfter % 6 === 0) || inningsEnded;
    if (overFinished) {
      const actualRuns = afterStats.overRuns[overNum] ?? 0;
      await scoreCompletedOver(matchId, edition, innings, overNum, actualRuns);
    }

    // 3. Fire-and-forget AI commentary (M6a — never delays live feed)
    generateBallCommentary(ball, config)
      .then(async (commentary) => {
        if (!commentary) return;
        await repo.updateBallCommentary(matchId, seq, commentary);
        pubsub.publish(matchId, { type: 'commentary', matchId, seq, commentary });
      })
      .catch(() => {});

    // 4. Fire-and-forget AI Innings Summary (G2)
    if (inningsEnded) {
      generateInningsSummary(updatedMatch, innings, afterStats, config)
        .then(async (recap) => {
          const saved = await repo.saveInningsSummary({
            matchId,
            edition,
            innings,
            summary: recap.summary,
            highlights: recap.highlights,
          });
          if (saved) pubsub.publish(matchId, saved);
        })
        .catch(() => {});
    }

    return event;
  }

  function start() {
    if (!config.simulatorEnabled || timer) return;
    timer = setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        await bowlNextBall('demo');
      } catch (err) {
        console.error('[simulator] error:', err.message);
      } finally {
        busy = false;
      }
    }, config.simulatorIntervalMs);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return { bowlNextBall, start, stop };
}