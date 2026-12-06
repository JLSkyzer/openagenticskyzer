import { Fragment, useEffect, useRef, useState } from 'react';
import { sentFilesFor } from '../state/sent-files';
import { SentFiles } from './SentFiles';
import { useChat } from '../state/ChatProvider';
import { lastAssistantIndex } from '../state/editing';
import { assistantDisplay } from '../state/turn-status';
import { isAtBottom, shouldFollow, type FollowTrigger } from '../state/follow-bottom';
import { reportsOf, toolCardParts } from '../state/perception-reports';
import { openSettings } from '../ipc/bridge';
import { AssistantBubble, ReplyTiming, UserBubble } from './MessageBubble';
import { ToolMessage } from './ToolMessage';
import { EmptyState } from './EmptyState';
import { PermissionBanner } from './PermissionBanner';
import { QuestionCard } from './QuestionCard';
import { BranchSelector } from './BranchSelector';
import { ProjectTrustBanner } from './ProjectTrustBanner';
import { UpdateBanner } from './UpdateBanner';
import { TurnStatus } from './TurnStatus';

const NOTICE_MS = 3500;

export function ChatView() {
  const { state, activeFolder, forkFrom, editMessage, regenerate, dismissNotice, chooseReasoning } = useChat();
  const scrollRef = useRef<HTMLDivElement>(null);
  // Whether the view sits at the bottom, as the user left it (state/follow-bottom.ts): a growing reply follows only then.
  const atBottom = useRef(true);
  const contentRef = useRef<HTMLDivElement>(null);
  const follow = (trigger: FollowTrigger) => {
    if (!shouldFollow(trigger, atBottom.current)) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    atBottom.current = true;
  };
  // Shown when the user has scrolled up: one click brings the view back to the bottom and resumes following the reply.
  const [away, setAway] = useState(false);
  const lastHeight = useRef(0);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    // A scroll event caused by the content growing (the browser re-anchoring the view, not the user) must not read as
    // « left the bottom »: the view was at the bottom, so it follows the new bottom.
    const grew = el.scrollHeight !== lastHeight.current;
    lastHeight.current = el.scrollHeight;
    if (grew && atBottom.current) { el.scrollTop = el.scrollHeight; return; }
    atBottom.current = isAtBottom(el);
    setAway(!atBottom.current);
  };
  const jumpToBottom = () => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    atBottom.current = true;
    setAway(false);
  };

  // The reply growing, and the status line (a phase that shows it again, Stop during a permission prompt): followed
  // only from the bottom, so the user can scroll up to read during a reply.
  useEffect(() => follow('content'), [state.messages, state.streamingText, state.streamingReasoning, state.liveToolStarts, state.phase, state.perceptionNotice]); // eslint-disable-line react-hooks/exhaustive-deps
  // Always brought back into view: the message just sent, a permission request, an error (the banner is the last
  // thing in the list: a failed compaction or a refused send must not land below the fold), another conversation.
  useEffect(() => { if (state.runId) follow('send'); }, [state.runId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state.pendingQuestion) follow('permission'); }, [state.pendingQuestion?.requestId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state.pendingPermission) follow('permission'); }, [state.pendingPermission?.requestId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state.error) follow('error'); }, [state.error]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => follow('conversation'), [activeFolder, state.currentBranchId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A card or a block that grows AFTER the render that added it (a long tool output, an image, a fold opening) used to
  // leave the view above the new bottom: no new render, so nothing followed. Any growth of the content now follows too,
  // from the bottom only — the user who scrolled up is never pulled down.
  useEffect(() => {
    const content = contentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => follow('content'));
    observer.observe(content);
    return () => observer.disconnect();
  }, [state.messages.length > 0 || state.agentRunning || state.error !== null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Like ui.notify(): shown briefly, then gone on its own.
  useEffect(() => {
    if (!state.notice) return;
    const timer = setTimeout(dismissNotice, NOTICE_MS);
    return () => clearTimeout(timer);
  }, [state.notice, dismissNotice]);

  const lastAssistant = lastAssistantIndex(state.messages);
  const pendingTools = Object.entries(state.liveToolStarts);
  // The status line replaces the typing dots for the whole turn. During a permission prompt the banner speaks, as the
  // dots let it, except once Stop is clicked: « Arrêt en cours… » shows at once whatever is pending (ruling S9).
  const showTurnStatus = state.agentRunning && ((!state.pendingPermission && !state.pendingQuestion) || state.stopping);
  // An error on an otherwise empty view must still be shown, not hidden behind the welcome screen.
  const hasContent = state.messages.length > 0 || state.agentRunning || state.error !== null;

  return (
    <div style={{ position: 'relative', display: 'flex', flex: 1, flexDirection: 'column', minHeight: 0, background: 'var(--bg)' }}>
      <BranchSelector />
      <ProjectTrustBanner />
      <UpdateBanner />
      {state.notice && (
        <div
          role="status"
          data-testid="oa-notice"
          className="absolute right-4 top-3 z-10 rounded bg-green-700 px-3 py-2 text-xs text-white shadow-lg"
        >
          {state.notice}
        </div>
      )}
      {hasContent && away && (
        <button
          type="button"
          data-testid="oa-scroll-bottom"
          onClick={jumpToBottom}
          title="Revenir en bas de la discussion"
          aria-label="Revenir en bas de la discussion"
          className="absolute bottom-3 right-6 z-10 flex h-9 items-center gap-1 rounded-full border border-purple-500 bg-gray-900 px-3 text-xs text-purple-200 shadow-lg hover:bg-gray-800"
        >
          ↓ {state.agentRunning ? 'Suivre' : 'Bas'}
        </button>
      )}
      {!hasContent ? (
        <div style={{ flex: 1, minHeight: 0 }}>
          <EmptyState activeFolder={activeFolder} />
        </div>
      ) : (
        <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-y-auto overflow-x-hidden py-3" style={{ overflowAnchor: 'none' }} data-testid="oa-chat-scroll">
          <div ref={contentRef}>
          {state.messages.map((message, index) => {
            // The action row is absent (not greyed) while a run is in flight: forking then would cut
            // a transcript that is not saved yet.
            if (message.role === 'user') {
              return (
                <UserBubble
                  key={index}
                  content={message.content}
                  attachments={message.attachments}
                  reports={reportsOf(message)}
                  onFork={state.agentRunning || state.compacting ? undefined : () => void forkFrom(index)}
                  onEdit={state.agentRunning || state.compacting ? undefined : () => void editMessage(index)}
                />
              );
            }
            // A tool-only turn (the model called a tool without any commentary) has empty
            // content — an empty bubble would just be visual noise before the tool card. A reply stopped (or failed)
            // while the model was still reasoning has no answer but its reasoning: that one shows, as its block. An empty
            // tool-call reply that carries the turn's timing (a stop during a tool or a prompt) shows that line alone.
            if (message.role === 'assistant') {
              const display = assistantDisplay(message);
              if (display === 'none') return null;
              if (display === 'timing') return message.timing ? <ReplyTiming key={index} timing={message.timing} alone /> : null;
              const sent = sentFilesFor(state.messages, index);
              return (
                <Fragment key={index}>
                  <AssistantBubble
                    content={message.content}
                    reasoning={typeof message.reasoning === 'string' ? message.reasoning : ''}
                    reasoningMs={message.reasoningMs}
                    reasoningChosen={state.reasoningChoices[index]}
                    onReasoningChoose={open => chooseReasoning(index, open)}
                    timing={message.timing}
                    onRegenerate={index === lastAssistant && !state.agentRunning && !state.compacting ? () => void regenerate() : undefined}
                  />
                  {activeFolder && <SentFiles folder={activeFolder} files={sent} />}
                </Fragment>
              );
            }
            if (message.role === 'tool') {
              return <ToolMessage key={index} tool={message._tool} category={message._category} detail={message._detail} content={message.content} {...toolCardParts(message)} />;
            }
            return null;
          })}
          {pendingTools.map(([id, meta]) => (
            <ToolMessage key={id} tool={meta.tool} category={meta.category} detail={meta.detail} content="" pending />
          ))}
          {/* The block is open while the model reasons (through a Stop clicked meanwhile), then the user's (ruling M4). */}
          {state.agentRunning && (state.streamingText || state.streamingReasoning.trim()) && (
            <AssistantBubble
              content={state.streamingText}
              reasoning={state.streamingReasoning}
              reasoningOpen={(state.stopping ? state.phaseBeforeStop : state.phase)?.phase === 'thinking'}
              // The index the reply will take once saved: the user's choice made now stays with it.
              reasoningChosen={state.reasoningChoices[state.messages.length]}
              onReasoningChoose={open => chooseReasoning(state.messages.length, open)}
              streaming
            />
          )}
          {showTurnStatus && <TurnStatus />}
          <PermissionBanner />
          <QuestionCard />
          {state.perceptionNotice && (
            <div role="status" data-testid="oa-perception-unseen" className="mx-4 my-2 flex flex-wrap items-center gap-2 rounded border border-yellow-900 bg-yellow-950/30 px-3 py-2 text-xs text-yellow-600">
              <span data-testid="oa-perception-unseen-text">{state.perceptionNotice.text}</span>
              <button
                type="button"
                data-testid="oa-perception-open-btn"
                onClick={() => { if (state.perceptionNotice) openSettings(state.perceptionNotice.action.tab); }}
                className="rounded bg-gray-800 px-2 py-1 text-xs text-gray-300 hover:text-white"
              >
                {state.perceptionNotice.action.label}
              </button>
            </div>
          )}
          {state.turnNotices.map(text => (
            <div key={text} role="status" data-testid="oa-turn-notice" className="mx-4 my-2 rounded border border-yellow-900 bg-yellow-950/30 px-3 py-2 text-xs text-yellow-600">
              {text}
            </div>
          ))}
          {state.error && (
            <div data-testid="oa-chat-error" className="mx-4 my-2 rounded border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-400">
              {state.error}
            </div>
          )}
          </div>
        </div>
      )}
    </div>
  );
}
