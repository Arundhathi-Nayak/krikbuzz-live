import { callLlm, hasLlmProvider } from './provider.js';

function fallbackSummary(match, innings, stats) {
  const team = innings === 1 ? match.teamA : match.teamB;
  const topBat = [...stats.batters].sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...stats.bowlers].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  const bestOver = Object.entries(stats.overRuns).sort((a, b) => b[1] - a[1])[0];

  const highlights = [
    topBat
      ? `Top scorer: ${topBat.name} smashed ${topBat.runs} (${topBat.balls} balls, ${topBat.fours}x4, ${topBat.sixes}x6).`
      : `${team} finished with ${stats.runs}/${stats.wickets}.`,
    topBowl && topBowl.wickets > 0
      ? `Best bowling: ${topBowl.name} returned ${topBowl.wickets}/${topBowl.runs} in ${topBowl.overs} overs.`
      : `Extras conceded in the innings: ${stats.extras.total}.`,
    bestOver
      ? `Biggest over: Over ${bestOver[0]} produced ${bestOver[1]} runs.`
      : `Final run rate stood at ${stats.runRate}.`,
  ];

  const summary = `${team} posted ${stats.runs}/${stats.wickets} in ${stats.overs} overs at a run rate of ${stats.runRate}.`;
  return { summary, highlights };
}

export async function generateInningsSummary(match, innings, stats, config) {
  const fallback = fallbackSummary(match, innings, stats);
  if (!hasLlmProvider(config)) return fallback;

  const team = innings === 1 ? match.teamA : match.teamB;
  try {
    const raw = await callLlm({
      systemPrompt:
        'Return valid JSON ONLY: {"summary":"one sentence","highlights":["point 1","point 2","point 3"]}. Use ONLY numbers from the provided innings JSON. Exactly 3 highlights.',
      userPrompt: JSON.stringify({
        team,
        innings,
        runs: stats.runs,
        wickets: stats.wickets,
        overs: stats.overs,
        runRate: stats.runRate,
        extras: stats.extras.total,
        topBatters: [...stats.batters].sort((a, b) => b.runs - a.runs).slice(0, 3),
        topBowlers: [...stats.bowlers].sort((a, b) => b.wickets - a.wickets).slice(0, 3),
        overRuns: stats.overRuns,
      }),
      maxTokens: 200,
      config,
    });
    const parsed = JSON.parse(raw.replace(/```json|```/g, '').trim());
    if (parsed?.summary && Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
      return {
        summary: String(parsed.summary).slice(0, 750),
        highlights: parsed.highlights.map((h) => String(h).slice(0, 220)),
      };
    }
  } catch {
    // Fall through to grounded deterministic summary
  }
  return fallback;
}