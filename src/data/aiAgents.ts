import type { BuiltInAiAgentDef } from '../types';

/**
 * Preloaded AI agents with real official logos bundled locally in
 * /public/icons/agents/ and /public/icons/google/.
 * Users can hide/restore any built-in agent and add custom ones.
 */
export const DEFAULT_AI_AGENTS: readonly BuiltInAiAgentDef[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    newChatUrl: 'https://chatgpt.com/',
    promptUrlTemplate: 'https://chatgpt.com/?q={query}',
    iconSrc: '/icons/agents/chatgpt.png',
    invertOnDark: true,
  },
  {
    id: 'claude',
    name: 'Claude',
    url: 'https://claude.ai/',
    newChatUrl: 'https://claude.ai/new',
    promptUrlTemplate: 'https://claude.ai/new?q={query}',
    iconSrc: '/icons/agents/claude.png',
  },
  {
    id: 'gemini',
    name: 'Gemini',
    url: 'https://gemini.google.com/',
    newChatUrl: 'https://gemini.google.com/app',
    promptUrlTemplate: '',
    iconSrc: '/icons/google/gemini.svg',
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    url: 'https://www.perplexity.ai/',
    newChatUrl: 'https://www.perplexity.ai/',
    promptUrlTemplate: 'https://www.perplexity.ai/search?q={query}',
    iconSrc: '/icons/agents/perplexity.png',
  },
  {
    id: 'copilot',
    name: 'Copilot',
    url: 'https://copilot.microsoft.com/',
    newChatUrl: 'https://copilot.microsoft.com/',
    promptUrlTemplate: 'https://copilot.microsoft.com/?q={query}',
    iconSrc: '/icons/agents/copilot.png',
  },
  {
    id: 'grok',
    name: 'Grok',
    url: 'https://grok.com/',
    newChatUrl: 'https://grok.com/',
    promptUrlTemplate: 'https://grok.com/?q={query}',
    iconSrc: '/icons/agents/grok.png',
  },
  {
    id: 'meta-ai',
    name: 'Meta AI',
    url: 'https://www.meta.ai/',
    newChatUrl: 'https://www.meta.ai/',
    promptUrlTemplate: '',
    iconSrc: '/icons/agents/meta-ai.jpg',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    url: 'https://chat.deepseek.com/',
    newChatUrl: 'https://chat.deepseek.com/',
    promptUrlTemplate: '',
    iconSrc: '/icons/agents/deepseek.png',
  },
  {
    id: 'mistral',
    name: 'Le Chat',
    url: 'https://chat.mistral.ai/chat',
    newChatUrl: 'https://chat.mistral.ai/chat',
    promptUrlTemplate: 'https://chat.mistral.ai/chat?q={query}',
    iconSrc: '/icons/agents/mistral.png',
  },
  {
    id: 'notebooklm',
    name: 'NotebookLM',
    url: 'https://notebooklm.google.com/',
    newChatUrl: 'https://notebooklm.google.com/',
    promptUrlTemplate: '',
    iconSrc: '/icons/google/notebooklm.png',
  },
] as const;
