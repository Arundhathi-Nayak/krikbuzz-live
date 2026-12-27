import { callLlm, hasLlmProvider } from './provider.js';
import { computeMatchSnapshot } from '../engine/scorecard.js';

const REFUSAL =
  "I can only answer questions using this match's stored ball-by-ball data. I don't have enough data in this match to answer that.";

const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|temperature|forecast|humidity|pitch report)\b/i,
  /\b(salary|net worth|age|wife|husband|birthday|instagram|twitter|career|history|all[- ]time|last year|world cup|ipl 20\d\d)\b/i,
  /\b(who will win|predict|guarantee|bet|odds|fixed|umpire name|referee|commentator name|crowd attendance|ticket)\b/i,
];

function buildFactSheet(match, editionBalls) {
  const snap = computeMatchSnapshot(match, editionBalls);
  const allBatters = [...snap.innings1.batters, ...snap.innings2.batters];
  const allBowlers = [...snap.innings1.bowlers, ...snap.innings2.bowlers];

  const topScorer = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0] || null;
  const topWicketTaker =
    [...allBowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0] || null;

  const currentOverNum = Math.max(1, ...Object.keys(snap.current.overRuns).map(Number), 1);
  const lastOverRuns = snap.current.overRuns[currentOverNum] ?? 0;

  return {
    match: `${match.teamA} vs ${match.teamB}`,
    venue: match.venue,
    status: match.status,
    result: match.resultText || 'Match in progress',
    edition: match.edition,
    totalOvers: match.totalOvers,
    currentInnings: snap.innings,
    battingTeam: snap.battingTeam,
    bowlingTeam: snap.bowlingTeam,
    score: `${snap.current.runs}/${snap.current.wickets}`,
    overs: snap.current.overs,
    runRate: snap.current.runRate,
    target: snap.current.target,
    runsNeeded: snap.current.runsNeeded,
    ballsRemaining: snap.current.ballsRemaining,
    requiredRunRate: snap.current.requiredRunRate,
    extras: snap.current.extras,
    innings1Summary: {
      team: match.teamAShort,
      runs: snap.innings1.runs,
      wickets: snap.innings1.wickets,
      overs: snap.innings1.overs,
      runRate: snap.innings1.runRate,
    },
    innings2Summary:
      editionBalls.some((b) => b.innings === 2)
        ? {
            team: match.teamBShort,
            runs: snap.innings2.runs,
            wickets: snap.innings2.wickets,
            overs: snap.innings2.overs,
            runRate: snap.innings2.runRate,
          }
        : null,
    topScorer: topScorer
      ? {
          name: topScorer.name,
          runs: topScorer.runs,
          balls: topScorer.balls,
          fours: topScorer.fours,
          sixes: topScorer.sixes,
          strikeRate: topScorer.strikeRate,
        }
      : null,
    topWicketTaker:
      topWicketTaker && topWicketTaker.wickets > 0
        ? {
            name: topWicketTaker.name,
            wickets: topWicketTaker.wickets,
            runsConceded: topWicketTaker.runs,
            overs: topWicketTaker.overs,
            economy: topWicketTaker.economy,
          }
        : null,
    currentOver: { over: currentOverNum, runs: lastOverRuns },
    batters: allBatters,
    bowlers: allBowlers,
    fallOfWickets: snap.current.fallOfWickets,
    totalBallsBowled: editionBalls.length,
  };
}

function answerDeterministically(question, facts) {
  const q = question.toLowerCase();

  if (facts.totalBallsBowled === 0) {
    return 'No balls have been bowled yet in the current edition, so there are no live stats to report.';
  }

  if (/(top|highest|most).*(scor|run)|leading batter|best batter/.test(q)) {
    const t = facts.topScorer;
    if (!t) return REFUSAL;
    return `${t.name} is the top scorer with ${t.runs} runs off ${t.balls} balls (${t.fours} fours, ${t.sixes} sixes, SR ${t.strikeRate}).`;
  }

  if (/(most|top|best|leading).*(wicket|bowl)|purple cap/.test(q)) {
    const w = facts.topWicketTaker;
    if (!w) return 'No wickets have fallen yet in this edition.';
    return `${w.name} leads the wicket-takers with ${w.wickets} wicket(s) for ${w.runsConceded} runs in ${w.overs} overs (economy ${w.economy}).`;
  }

  if (/score|runs|wicket|how many|status|going/.test(q) && !/extra|wide|no.?ball|target|need/.test(q)) {
    const base = `${facts.battingTeam} are ${facts.score} after ${facts.overs} overs (run rate ${facts.runRate}).`;
    if (facts.target !== null && facts.currentInnings === 2) {
      return `${base} Chasing ${facts.target}, they need ${facts.runsNeeded} more run(s) from ${facts.ballsRemaining} ball(s) (RRR ${facts.requiredRunRate ?? 0}).`;
    }
    return base;
  }

  if (/run rate|crr|rrr|required/.test(q)) {
    if (facts.target !== null && facts.currentInnings === 2) {
      return `Current run rate is ${facts.runRate}. Required run rate is ${facts.requiredRunRate ?? 0} (${facts.runsNeeded} needed from ${facts.ballsRemaining} balls).`;
    }
    return `Current run rate is ${facts.runRate} after ${facts.overs} overs.`;
  }

  if (/target|need|chase/.test(q)) {
    if (facts.target === null) {
      return `The first innings is still underway (${facts.battingTeam} ${facts.score} in ${facts.overs} overs), so no target has been set yet.`;
    }
    return `The target is ${facts.target}. ${facts.battingTeam} need ${facts.runsNeeded} run(s) from ${facts.ballsRemaining} ball(s).`;
  }

  if (/extra|wide|no.?ball/.test(q)) {
    const e = facts.extras;
    return `Extras conceded in the current innings: ${e.total} (${e.wides} wides, ${e.noballs} no-balls).`;
  }

  if (/over|last over|current over/.test(q)) {
    return `In over ${facts.currentOver.over}, ${facts.currentOver.runs} run(s) have been scored so far. Overall: ${facts.battingTeam} ${facts.score} in ${facts.overs} overs.`;
  }

  // Check if user asks about a specific player in our stored data
  const playerBat = facts.batters.find((b) => q.includes(b.name.split('.').pop().trim().toLowerCase()));
  if (playerBat) {
    return `${playerBat.name}: ${playerBat.runs} runs off ${playerBat.balls} balls (${playerBat.fours}x4, ${playerBat.sixes}x6, SR ${playerBat.strikeRate}, ${playerBat.dismissal}).`;
  }
  const playerBowl = facts.bowlers.find((b) => q.includes(b.name.split('.').pop().trim().toLowerCase()));
  if (playerBowl) {
    return `${playerBowl.name}: ${playerBowl.wickets}/${playerBowl.runs} in ${playerBowl.overs} overs (economy ${playerBowl.economy}).`;
  }

  if (/who|team|venue|where/.test(q)) {
    return `${facts.match} at ${facts.venue}. Current score: ${facts.battingTeam} ${facts.score} (${facts.overs} overs).`;
  }

  return REFUSAL;
}

function numbersGroundedInFacts(answer, facts) {
  const allowed = new Set(JSON.stringify(facts).match(/\d+(\.\d+)?/g) || []);
  const mentioned = answer.match(/\d+(\.\d+)?/g) || [];
  // Verify every number printed by the LLM appears in the DB fact sheet
  for (const num of mentioned) {
    if (!allowed.has(num)) return false;
  }
  return true;
}

export async function askTheMatch({ question, match, editionBalls, config }) {
  const q = String(question || '').trim();
  if (!q) return { answer: 'Please ask a question about the live match.', grounded: true };

  if (OUT_OF_SCOPE_PATTERNS.some((rx) => rx.test(q))) {
    return { answer: REFUSAL, grounded: true, refused: true };
  }

  const facts = buildFactSheet(match, editionBalls);

  if (!hasLlmProvider(config)) {
    const answer = answerDeterministically(q, facts);
    return { answer, grounded: true, refused: answer === REFUSAL, source: 'db-engine' };
  }

  try {
    const raw = await callLlm({
      systemPrompt: [
        'You are the grounded AI analyst for Krikbuzz Live.',
        'Answer the user question using ONLY the JSON match data provided.',
        'STRICT RULES:',
        '1. NEVER invent, estimate, or round any number not explicitly in the JSON.',
        `2. If the JSON does not contain the answer, reply EXACTLY: "${REFUSAL}"`,
        '3. Keep answers concise (1–2 sentences).',
      ].join('\n'),
      userPrompt: `MATCH_DATA:\n${JSON.stringify(facts)}\n\nQUESTION: ${q}`,
      maxTokens: 120,
      config,
    });

    if (!raw || !numbersGroundedInFacts(raw, facts)) {
      const answer = answerDeterministically(q, facts);
      return { answer, grounded: true, refused: answer === REFUSAL, source: 'db-verified-fallback' };
    }

    return {
      answer: raw.trim(),
      grounded: true,
      refused: raw.includes("only answer questions using this match's stored"),
      source: 'llm-grounded',
    };
  } catch {
    const answer = answerDeterministically(q, facts);
    return { answer, grounded: true, refused: answer === REFUSAL, source: 'db-fallback' };
  }
}