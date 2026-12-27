export const BUCKETS = ['0-5', '6-10', '11+'];

export function runsToBucket(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = runsToBucket(actualRuns);
  const diff = Math.abs(BUCKETS.indexOf(predictedBucket) - BUCKETS.indexOf(actualBucket));
  const points = diff === 0 ? 10 : diff === 1 ? 3 : 0;
  return { actualRuns, actualBucket, points };
}

export function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function computeInningsStats(balls, totalOvers, target = null) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = { wides: 0, noballs: 0, total: 0 };

  const battersMap = new Map();
  const bowlersMap = new Map();
  const overRuns = new Map();
  const fallOfWickets = [];

  for (const b of balls) {
    const totalBallRuns = b.batRuns + b.extras;
    runs += totalBallRuns;
    if (b.isLegal) legalBalls += 1;
    if (b.extraType === 'wide') extras.wides += b.extras;
    if (b.extraType === 'noball') extras.noballs += b.extras;
    extras.total += b.extras;

    overRuns.set(b.over, (overRuns.get(b.over) || 0) + totalBallRuns);

    // Batter stats
    if (!battersMap.has(b.batsman)) {
      battersMap.set(b.batsman, {
        name: b.batsman,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissal: 'not out',
      });
    }
    const bat = battersMap.get(b.batsman);
    bat.runs += b.batRuns;
    if (b.extraType !== 'wide') bat.balls += 1;
    if (b.batRuns === 4) bat.fours += 1;
    if (b.batRuns === 6) bat.sixes += 1;

    // Bowler stats
    if (!bowlersMap.has(b.bowler)) {
      bowlersMap.set(b.bowler, {
        name: b.bowler,
        legalBalls: 0,
        runs: 0,
        wickets: 0,
      });
    }
    const bowl = bowlersMap.get(b.bowler);
    bowl.runs += totalBallRuns;
    if (b.isLegal) bowl.legalBalls += 1;

    if (b.isWicket) {
      wickets += 1;
      const outName = b.dismissedPlayer || b.batsman;
      const outBatter = battersMap.get(outName);
      if (outBatter) {
        outBatter.out = true;
        outBatter.dismissal = `${b.wicketType || 'out'} b ${b.bowler}`;
      }
      if (b.wicketType !== 'run out') bowl.wickets += 1;
      fallOfWickets.push({
        wicket: wickets,
        player: outName,
        score: `${runs}/${wickets}`,
        over: formatOvers(legalBalls),
      });
    }
  }

  const batters = [...battersMap.values()].map((bt) => ({
    ...bt,
    strikeRate: bt.balls > 0 ? Number(((bt.runs / bt.balls) * 100).toFixed(1)) : 0,
  }));

  const bowlers = [...bowlersMap.values()].map((bw) => ({
    ...bw,
    overs: formatOvers(bw.legalBalls),
    economy: bw.legalBalls > 0 ? Number(((bw.runs / bw.legalBalls) * 6).toFixed(2)) : 0,
  }));

  const runRate = legalBalls > 0 ? Number(((runs / legalBalls) * 6).toFixed(2)) : 0;
  const maxLegalBalls = totalOvers * 6;
  const ballsRemaining = Math.max(0, maxLegalBalls - legalBalls);
  const runsNeeded = target !== null ? Math.max(0, target - runs) : null;
  const requiredRunRate =
    target !== null && ballsRemaining > 0
      ? Number(((runsNeeded / ballsRemaining) * 6).toFixed(2))
      : null;

  const isComplete =
    legalBalls >= maxLegalBalls || wickets >= 10 || (target !== null && runs >= target);

  return {
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate,
    target,
    runsNeeded,
    ballsRemaining,
    requiredRunRate,
    extras,
    batters,
    bowlers,
    fallOfWickets,
    overRuns: Object.fromEntries(overRuns),
    recentBalls: balls.slice(-6).map((b) => ({
      seq: b.seq,
      label: b.isWicket
        ? 'W'
        : b.extraType === 'wide'
          ? `${b.extras}Wd`
          : b.extraType === 'noball'
            ? `${b.batRuns + b.extras}Nb`
            : String(b.batRuns),
      isWicket: b.isWicket,
      isBoundary: b.batRuns === 4 || b.batRuns === 6,
    })),
    isComplete,
  };
}

export function computeMatchSnapshot(match, editionBalls) {
  const inn1Balls = editionBalls.filter((b) => b.innings === 1);
  const inn2Balls = editionBalls.filter((b) => b.innings === 2);

  const innings1 = computeInningsStats(inn1Balls, match.totalOvers, null);
  const target = match.innings === 2 || inn2Balls.length > 0 ? innings1.runs + 1 : match.target;
  const innings2 = computeInningsStats(inn2Balls, match.totalOvers, target);
  const current = match.innings === 2 ? innings2 : innings1;

  // Next over open for predictions (1-indexed)
  const completedOvers = Math.floor(current.legalBalls / 6);
  const currentOverInProgress = current.legalBalls % 6 > 0;
  let nextPredictableOver = {
    innings: match.innings,
    over: completedOvers + (currentOverInProgress ? 2 : 1),
  };
  if (nextPredictableOver.over > match.totalOvers) {
    nextPredictableOver = match.innings === 1 ? { innings: 2, over: 1 } : null;
  }

  return {
    innings: match.innings,
    battingTeam: match.innings === 1 ? match.teamAShort : match.teamBShort,
    bowlingTeam: match.innings === 1 ? match.teamBShort : match.teamAShort,
    current,
    innings1,
    innings2,
    nextPredictableOver,
  };
}