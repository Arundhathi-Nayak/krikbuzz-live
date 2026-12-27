import { callLlm, hasLlmProvider } from './provider.js';

const BLOCKED_PATTERNS = [
  /\b(idiot|moron|stupid\s+ass|bastard|bitch|asshole|dickhead|motherfucker|fucker|fuck\s+you|stfu|kys)\b/i,
  /\b(kill\s+yourself|go\s+die|i\s+will\s+kill|murder\s+you|bomb\s+the)\b/i,
  /\b(chutiya|madarchod|bhenchod|harami|gaandu|kutta|sale\s+suar)\b/i,
];

function ruleBasedCheck(text) {
  for (const rx of BLOCKED_PATTERNS) {
    if (rx.test(text)) {
      return { blocked: true, reason: 'Abusive or threatening language detected.' };
    }
  }
  const letters = text.replace(/[^a-zA-Z]/g, '');
  if (letters.length >= 15 && letters === letters.toUpperCase()) {
    return { blocked: false, reason: '' };
  }
  if (/(.)\1{10,}/.test(text)) {
    return { blocked: true, reason: 'Spam detected.' };
  }
  return { blocked: false, reason: '' };
}

export async function moderateMessage(text, config) {
  const fast = ruleBasedCheck(text);
  if (fast.blocked) return fast;

  if (!hasLlmProvider(config)) return { blocked: false, reason: '' };

  try {
    const verdict = await callLlm({
      systemPrompt:
        'You are a strict chat moderator for a family-friendly live cricket fan chat. Reply ONLY with "ALLOW" or "BLOCK: <short reason>". Block slurs, hate speech, harassment, threats, explicit abuse, or spam. Allow normal sports banter like "what a six!", "bowler got smashed", "boooo", or team rivalry.',
      userPrompt: `Message: ${JSON.stringify(text)}`,
      maxTokens: 25,
      config,
    });
    if (/^BLOCK\b/i.test(verdict)) {
      const reason = verdict.replace(/^BLOCK:?\s*/i, '').trim() || 'Inappropriate content.';
      return { blocked: true, reason };
    }
  } catch {
    // On LLM failure, fast rule check already ran — fail open cleanly
  }

  return { blocked: false, reason: '' };
}