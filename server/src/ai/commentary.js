import { callLlm, hasLlmProvider } from './provider.js';

function fallbackCommentary(ball) {
  const { overDisplay, batsman, bowler, batRuns, extraType, isWicket, wicketType } = ball;
  if (isWicket) {
    return `${overDisplay} WICKET! ${batsman} is ${wicketType || 'out'} off ${bowler} — huge breakthrough!`;
  }
  if (extraType === 'wide') {
    return `${overDisplay} Wide ball from ${bowler}, 1 extra conceded as ${batsman} lets it pass.`;
  }
  if (extraType === 'noball') {
    return `${overDisplay} No-ball! ${bowler} oversteps, ${batRuns + 1} run(s) added to the total.`;
  }
  if (batRuns === 6) {
    return `${overDisplay} SIX! ${batsman} launches ${bowler} cleanly over the ropes!`;
  }
  if (batRuns === 4) {
    return `${overDisplay} FOUR! Crisp stroke from ${batsman} off ${bowler} races to the boundary.`;
  }
  if (batRuns === 0) {
    return `${overDisplay} Dot ball — tidy line from ${bowler}, ${batsman} defends solidly.`;
  }
  if (batRuns === 1) {
    return `${overDisplay} Single taken — ${batsman} rotates strike smoothly off ${bowler}.`;
  }
  return `${overDisplay} ${batRuns} runs — ${batsman} places ${bowler} into the gap and sprints hard.`;
}

export async function generateBallCommentary(ball, config) {
  if (!hasLlmProvider(config)) return fallbackCommentary(ball);

  const facts = {
    over: ball.overDisplay,
    batsman: ball.batsman,
    bowler: ball.bowler,
    batRuns: ball.batRuns,
    extras: ball.extras,
    extraType: ball.extraType,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType || undefined,
  };

  try {
    const text = await callLlm({
      systemPrompt:
        'You are a crisp cricket commentator. Write EXACTLY ONE lively sentence (max 22 words) describing this single ball using ONLY the facts provided. Never mention scores, totals, wickets count, match situations, or stats not in the JSON.',
      userPrompt: JSON.stringify(facts),
      maxTokens: 60,
      config,
    });
    if (!text) return fallbackCommentary(ball);
    return text.replace(/^["']|["']$/g, '').split('\n')[0].trim().slice(0, 260);
  } catch {
    return fallbackCommentary(ball);
  }
}