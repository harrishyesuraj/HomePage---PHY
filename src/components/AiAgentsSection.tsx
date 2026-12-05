import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  ClipboardCopy,
  EyeOff,
  History,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AiAgentView,
  BuiltInAiAgentDef,
  CustomAiAgentItem,
  RecentPromptItem,
} from '../types';
import { buildAgentLaunchPlan } from '../utils/aiAgentLinks';
import { getExternalLinkAttrs } from '../utils/linkAttrs';
import { SiteFavicon } from './SiteFavicon';
import { AiAgentModal } from './AiAgentModal';

interface AiAgentsSectionProps {
  agents: AiAgentView[];
  hiddenBuiltInAgents: readonly BuiltInAiAgentDef[];
  openLinksInNewTab: boolean;
  saveRecentPrompts: boolean;
  recentPrompts: RecentPromptItem[];
  onHideBuiltIn: (id: string) => Promise<void>;
  onRestoreBuiltIn: (id: string) => Promise<void>;
  onAddCustomAgent: (input: {
    name: string;
    url: string;
    newChatUrl?: string;
    promptUrlTemplate?: string;
  }) => Promise<void>;
  onUpdateCustomAgent: (
    id: string,
    input: { name: string; url: string; newChatUrl?: string; promptUrlTemplate?: string },
  ) => Promise<void>;
  onDeleteCustomAgent: (id: string) => Promise<void>;
  onRecordPrompt: (agentId: string, agentName: string, prompt: string) => Promise<void>;
  onDeletePrompt: (id: string) => Promise<void>;
  onClearAllPrompts: () => Promise<void>;
  onNotify: (msg: string) => void;
}

const LAST_AGENT_KEY = 'bd_last_ai_agent';

function navigateToUrl(url: string, openInNewTab: boolean): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  if (openInNewTab) {
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
  }
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export const AiAgentsSection: React.FC<AiAgentsSectionProps> = ({
  agents,
  hiddenBuiltInAgents,
  openLinksInNewTab,
  saveRecentPrompts,
  recentPrompts,
  onHideBuiltIn,
  onRestoreBuiltIn,
  onAddCustomAgent,
  onUpdateCustomAgent,
  onDeleteCustomAgent,
  onRecordPrompt,
  onDeletePrompt,
  onClearAllPrompts,
  onNotify,
}) => {
  const [prompt, setPrompt] = useState('');
  const [selectedId, setSelectedId] = useState<string>(() => {
    try {
      return window.localStorage.getItem(LAST_AGENT_KEY) || 'chatgpt';
    } catch {
      return 'chatgpt';
    }
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<CustomAiAgentItem | null>(null);
  const [showHiddenMenu, setShowHiddenMenu] = useState(false);

  const selectedAgent = useMemo(
    () => agents.find((a) => a.id === selectedId) ?? agents[0] ?? null,
    [agents, selectedId],
  );

  const linkAttrs = useMemo(() => getExternalLinkAttrs(openLinksInNewTab), [openLinksInNewTab]);

  const handleSelectAgent = (id: string) => {
    setSelectedId(id);
    try {
      window.localStorage.setItem(LAST_AGENT_KEY, id);
    } catch {
      // ignore storage errors
    }
  };

  const handleLaunchPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent) return;

    const plan = buildAgentLaunchPlan(selectedAgent, prompt);

    if (plan.promptText && saveRecentPrompts) {
      // Fire and forget so navigation stays crisp
      onRecordPrompt(selectedAgent.id, selectedAgent.name, plan.promptText).catch(() => {});
    }

    if (plan.needsClipboardCopy && plan.promptText) {
      try {
        await navigator.clipboard.writeText(plan.promptText);
        onNotify('Prompt copied. Paste it in the chat.');
      } catch {
        onNotify('Opened chat — copy your prompt to paste it.');
      }
      setPrompt('');
      if (openLinksInNewTab) {
        navigateToUrl(plan.targetUrl, true);
      } else {
        setTimeout(() => navigateToUrl(plan.targetUrl, false), 260);
      }
      return;
    }

    setPrompt('');
    navigateToUrl(plan.targetUrl, openLinksInNewTab);
  };

  return (
    <section aria-label="AI agents" className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-display text-sm font-semibold text-zinc-100">AI agents</h2>
          <span className="text-xs text-zinc-500">
            · Opens the agent&apos;s own chat directly — no API keys required
          </span>
        </div>

        <div className="flex items-center gap-1.5 relative">
          {hiddenBuiltInAgents.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowHiddenMenu((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Hidden ({hiddenBuiltInAgents.length})
              </button>
              {showHiddenMenu && (
                <div className="glass-popover absolute right-0 mt-1.5 w-48 rounded-xl p-1.5 z-40 space-y-0.5">
                  {hiddenBuiltInAgents.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={async () => {
                        await onRestoreBuiltIn(a.id);
                        if (hiddenBuiltInAgents.length <= 1) setShowHiddenMenu(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
                    >
                      <span className="truncate">{a.name}</span>
                      <span className="text-[11px] text-indigo-300">Show</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setEditingAgent(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] text-xs font-medium text-zinc-100 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add agent
          </button>
        </div>
      </div>

      {/* Single "Ask anything" prompt launcher bar */}
      {selectedAgent && (
        <form
          onSubmit={handleLaunchPrompt}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
        >
          <select
            aria-label="Select AI agent"
            value={selectedAgent.id}
            onChange={(e) => handleSelectAgent(e.target.value)}
            className="glass-input rounded-xl px-3 py-2 text-xs font-medium text-zinc-100 bg-zinc-950 sm:w-48 shrink-0 cursor-pointer"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} {a.supportsPrefill ? '(prefill)' : '(copy)'}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-0">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                selectedAgent.supportsPrefill
                  ? `Ask anything in ${selectedAgent.name} (prefills prompt)…`
                  : `Type a prompt for ${selectedAgent.name} (copies to clipboard)…`
              }
              aria-label="Ask anything prompt"
              className="glass-input w-full rounded-xl pl-3.5 pr-24 py-2 text-sm text-zinc-100 placeholder:text-zinc-500"
            />
            <span className="hidden md:inline-flex items-center gap-1 absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500 pointer-events-none">
              {selectedAgent.supportsPrefill ? (
                'Prefills URL'
              ) : (
                <>
                  <ClipboardCopy className="w-3 h-3" />
                  Copy &amp; paste
                </>
              )}
            </span>
          </div>

          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-medium transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            {prompt.trim()
              ? selectedAgent.supportsPrefill
                ? 'Ask'
                : 'Copy & open'
              : 'New chat'}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* Agent tiles grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-1.5 pt-0.5">
        {agents.map((agent) => (
          <div key={agent.id} className="group relative flex flex-col items-center">
            <a
              href={agent.newChatUrl}
              {...linkAttrs}
              className="w-full min-h-[78px] flex flex-col items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 hover:bg-white/[0.06] active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-100"
            >
              <div className="w-9 h-9 rounded-xl bg-white/[0.05] group-hover:bg-white/[0.1] flex items-center justify-center p-1.5 transition-colors">
                {agent.isBuiltIn ? (
                  <img
                    src={agent.iconSrc}
                    alt={agent.name}
                    className={`w-6 h-6 object-contain rounded ${
                      agent.invertOnDark ? 'invert brightness-110' : ''
                    }`}
                  />
                ) : (
                  <SiteFavicon
                    title={agent.name}
                    url={agent.url}
                    iconUrl={agent.iconSrc}
                    sizeClass="w-6 h-6"
                    textClass="text-xs"
                    roundedClass="rounded"
                  />
                )}
              </div>
              <span className="text-xs font-medium text-zinc-200 group-hover:text-white truncate max-w-full leading-tight">
                {agent.name}
              </span>
              <span className="text-[10px] text-zinc-500 leading-none">
                {agent.supportsPrefill ? 'Prefill' : 'New chat'}
              </span>
            </a>

            {/* Hover edit / hide / remove controls */}
            <div className="absolute top-1 right-1 hidden group-hover:flex group-focus-within:flex items-center gap-0.5">
              {agent.isBuiltIn ? (
                <button
                  type="button"
                  aria-label={`Hide ${agent.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onHideBuiltIn(agent.id);
                  }}
                  className="w-5 h-5 rounded-md bg-zinc-900/95 border border-white/15 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <EyeOff className="w-2.5 h-2.5" />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    aria-label={`Edit ${agent.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (agent.customRecord) {
                        setEditingAgent(agent.customRecord);
                        setModalOpen(true);
                      }
                    }}
                    className="w-5 h-5 rounded-md bg-zinc-900/95 border border-white/15 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${agent.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCustomAgent(agent.id);
                    }}
                    className="w-5 h-5 rounded-md bg-zinc-900/95 border border-white/15 text-zinc-400 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Optional Recent Prompts (OFF by default, toggled in Settings > Widgets) */}
      {saveRecentPrompts && recentPrompts.length > 0 && (
        <div className="border-t border-white/[0.07] pt-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <History className="w-3.5 h-3.5" />
              Recent prompts ({recentPrompts.length})
            </span>
            <button
              type="button"
              onClick={onClearAllPrompts}
              className="text-[11px] text-rose-300 hover:text-rose-200 cursor-pointer"
            >
              Delete all
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {recentPrompts.slice(0, 8).map((item) => (
              <div
                key={item.id}
                className="inline-flex items-center gap-1.5 max-w-xs rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07] px-2.5 py-1 text-xs text-zinc-300"
              >
                <button
                  type="button"
                  onClick={() => {
                    setPrompt(item.prompt);
                    if (agents.some((a) => a.id === item.agentId)) {
                      handleSelectAgent(item.agentId);
                    }
                  }}
                  className="truncate text-left cursor-pointer"
                >
                  <span className="text-zinc-500 mr-1">{item.agentName}:</span>
                  {item.prompt}
                </button>
                <button
                  type="button"
                  aria-label="Delete prompt"
                  onClick={() => onDeletePrompt(item.id)}
                  className="text-zinc-500 hover:text-rose-300 shrink-0 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <AiAgentModal
        open={modalOpen}
        editing={editingAgent}
        onClose={() => {
          setModalOpen(false);
          setEditingAgent(null);
        }}
        onSave={async (input) => {
          if (editingAgent) {
            await onUpdateCustomAgent(editingAgent.id, input);
          } else {
            await onAddCustomAgent(input);
          }
        }}
      />
    </section>
  );
};
