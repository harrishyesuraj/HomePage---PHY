import { ensureHttpUrl } from './urlAndBookmarks';

export interface AgentUrlInput {
  url: string;
  newChatUrl?: string;
  promptUrlTemplate?: string;
}

export interface AgentLaunchPlan {
  targetUrl: string;
  usedPrefill: boolean;
  needsClipboardCopy: boolean;
  promptText: string;
}

/**
 * Returns true if the agent defines a valid http(s) prompt URL template
 * containing the `{query}` placeholder.
 */
export function agentSupportsPrefill(promptUrlTemplate?: string): boolean {
  if (!promptUrlTemplate) return false;
  const trimmed = promptUrlTemplate.trim();
  if (!trimmed.includes('{query}')) return false;
  return Boolean(ensureHttpUrl(trimmed.replace(/\{query\}/g, 'test')));
}

/**
 * Builds the launch URL for an AI agent.
 * - Empty prompt -> opens `newChatUrl` (or `url`), no clipboard copy needed.
 * - Non-empty prompt + `{query}` template -> URL-encodes prompt into template (`usedPrefill: true`).
 * - Non-empty prompt without `{query}` template -> opens `newChatUrl` and sets `needsClipboardCopy: true`.
 */
export function buildAgentLaunchPlan(agent: AgentUrlInput, rawPrompt: string): AgentLaunchPlan {
  const promptText = rawPrompt.trim();
  const baseChatUrl =
    ensureHttpUrl(agent.newChatUrl || '') || ensureHttpUrl(agent.url) || 'https://chatgpt.com/';

  if (!promptText) {
    return {
      targetUrl: baseChatUrl,
      usedPrefill: false,
      needsClipboardCopy: false,
      promptText: '',
    };
  }

  const template = (agent.promptUrlTemplate ?? '').trim();
  if (agentSupportsPrefill(template)) {
    const encoded = encodeURIComponent(promptText);
    const built = template.replace(/\{query\}/g, encoded);
    const safeBuilt = ensureHttpUrl(built);
    if (safeBuilt) {
      return {
        targetUrl: safeBuilt,
        usedPrefill: true,
        needsClipboardCopy: false,
        promptText,
      };
    }
  }

  return {
    targetUrl: baseChatUrl,
    usedPrefill: false,
    needsClipboardCopy: true,
    promptText,
  };
}
