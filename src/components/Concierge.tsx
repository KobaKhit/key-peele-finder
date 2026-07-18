import { useState, useRef, useEffect, useCallback } from 'react';
import type { Sketch } from '../lib/types';
import { parseDebateDocument } from '../lib/debateParse';
import { CAST_ROSTER, castAvatarUrl } from '../lib/characterCast';

/** Distinct faces for the closed FAB (unique youtube thumbs). */
const FAB_FACES = (() => {
  const seen = new Set<string>();
  const picks: { name: string; url: string }[] = [];
  for (const c of CAST_ROSTER) {
    if (seen.has(c.youtubeId)) continue;
    seen.add(c.youtubeId);
    picks.push({ name: c.name, url: castAvatarUrl(c.youtubeId) });
    if (picks.length >= 4) break;
  }
  return picks;
})();

type CastInfo = { name: string; youtubeId: string; avatar: string; vibe: string };

type SpeechLine = { speaker: string; avatar: string; text: string };

type AssistantBlock = {
  id: string;
  mode: 'debate' | 'plain';
  cast: CastInfo[];
  speeches: SpeechLine[];
  answer: string;
  hits: Sketch[];
  streaming: boolean;
  raw: string;
  /** Who is currently "typing" in the group chat UI */
  typing: { speaker: string; avatar: string; isConcierge?: boolean } | null;
};

type ChatTurn =
  | { role: 'user'; text: string }
  | { role: 'assistant'; block: AssistantBlock };

const PLACEHOLDERS = [
  'Which sketch has the substitute teacher…',
  'What episode has the angry translator?',
  'Find the one with Obama and Luther',
  'Something about a text message misunderstanding',
  'The sketch where they keep saying biiitch',
  'Any sketch with a celebrity impression?',
];

const CHAR_PREF_KEY = 'kp_concierge_characters';
const SESSION_KEY = 'kp_concierge_session';
const TYPING_MS_MIN = 1400;
const TYPING_MS_MAX = 2000;
const BETWEEN_MSG_MS = 700;
const CONCIERGE_TYPING_MS = 1100;

type PersistedSession = {
  open: boolean;
  charactersOn: boolean;
  sessionCast: CastInfo[] | null;
  turns: ChatTurn[];
};

function sanitizeTurns(turns: ChatTurn[]): ChatTurn[] {
  return turns.map((t) => {
    if (t.role === 'user') return t;
    return {
      role: 'assistant',
      block: {
        ...t.block,
        streaming: false,
        typing: null,
      },
    };
  });
}

function loadSession(): PersistedSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedSession;
  } catch {
    return null;
  }
}

function saveSession(session: PersistedSession) {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        ...session,
        turns: sanitizeTurns(session.turns),
      }),
    );
  } catch {
    /* quota / private mode */
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function typingDelay() {
  return TYPING_MS_MIN + Math.random() * (TYPING_MS_MAX - TYPING_MS_MIN);
}

/** Speeches finished by the model (excludes the one still being generated). */
function finishedSpeeches(
  debate: ReturnType<typeof parseDebateDocument>,
  streamDone: boolean,
): SpeechLine[] {
  const list = debate.speeches
    .map((s) => ({ ...s, text: s.text.trim() }))
    .filter((s) => s.text.length > 0);
  if (streamDone || debate.answer.trim()) return list;
  return list.slice(0, -1);
}

function parseSseBuffer(buffer: string): { events: unknown[]; rest: string } {
  const events: unknown[] = [];
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  for (const part of parts) {
    const line = part
      .split('\n')
      .find((l) => l.startsWith('data: '));
    if (!line) continue;
    try {
      events.push(JSON.parse(line.slice(6)));
    } catch {
      /* skip bad chunk */
    }
  }
  return { events, rest };
}

export default function Concierge() {
  // Initial state matches SSR output (closed, empty) to avoid React hydration mismatch.
  // sessionStorage is restored in a useEffect after mount.
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [sessionCast, setSessionCast] = useState<CastInfo[] | null>(null);
  const [charactersOn, setCharactersOn] = useState(true);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const hydratedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const scrollRafRef = useRef(0);
  const scrollLoopRef = useRef(false);
  const stickToBottomRef = useRef(true);
  const loadingRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const threadContentRef = useRef<HTMLDivElement>(null);

  loadingRef.current = loading;

  const stopScrollLoop = useCallback(() => {
    cancelAnimationFrame(scrollRafRef.current);
    scrollLoopRef.current = false;
  }, []);

  const releaseStick = useCallback(() => {
    stickToBottomRef.current = false;
    stopScrollLoop();
  }, [stopScrollLoop]);

  /** Soft chase toward bottom — only while stickToBottom is true. */
  const ensureScrollLoop = useCallback(() => {
    if (scrollLoopRef.current) return;
    if (!stickToBottomRef.current) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const el = threadRef.current;
      if (el) el.scrollTop = el.scrollHeight;
      return;
    }

    scrollLoopRef.current = true;
    let idleFrames = 0;

    const tick = () => {
      const el = threadRef.current;
      if (!el || !stickToBottomRef.current) {
        scrollLoopRef.current = false;
        return;
      }

      const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
      const current = el.scrollTop;
      const delta = maxScroll - current;

      if (Math.abs(delta) < 0.5) {
        el.scrollTop = maxScroll;
        // While a reply is streaming, keep the loop alive for new height.
        // Once idle, stop so the user can scroll freely.
        if (loadingRef.current) {
          idleFrames = 0;
          scrollRafRef.current = requestAnimationFrame(tick);
          return;
        }
        idleFrames += 1;
        if (idleFrames < 6) {
          scrollRafRef.current = requestAnimationFrame(tick);
          return;
        }
        scrollLoopRef.current = false;
        return;
      }

      idleFrames = 0;
      const factor = 0.055 + Math.min(0.05, Math.abs(delta) / 4000);
      el.scrollTop = current + delta * factor;
      scrollRafRef.current = requestAnimationFrame(tick);
    };

    scrollRafRef.current = requestAnimationFrame(tick);
  }, []);

  // After mount: restore sessionStorage (runs only client-side, after React hydration).
  useEffect(() => {
    hydratedRef.current = true;
    const restored = loadSession();
    if (restored) {
      setOpen(restored.open);
      setTurns(sanitizeTurns(restored.turns));
      setSessionCast(restored.sessionCast);
      if (typeof restored.charactersOn === 'boolean') {
        setCharactersOn(restored.charactersOn);
      }
    } else {
      try {
        const raw = localStorage.getItem(CHAR_PREF_KEY);
        if (raw === '0') setCharactersOn(false);
        else if (raw === '1') setCharactersOn(true);
      } catch { /* ignore */ }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist on every state change after hydration.
  useEffect(() => {
    if (!hydratedRef.current) return;
    saveSession({ open, charactersOn, sessionCast, turns });
  }, [open, charactersOn, sessionCast, turns]);

  /** Save open state before ClientRouter navigates so hard-reload can restore it. */
  const persistAndKeepOpen = useCallback(() => {
    saveSession({
      open: true,
      charactersOn,
      sessionCast,
      turns,
    });
    setOpen(true);
  }, [charactersOn, sessionCast, turns]);

  /** Soft-navigate to a sketch page without triggering a full reload.
   *  Uses window.__kpNav (set by Base.astro) because astro:transitions/client
   *  virtual modules cannot be dynamically imported from React components. */
  const openSketchInPage = useCallback(
    (e: React.MouseEvent<HTMLAnchorElement>, slug: string) => {
      e.preventDefault();
      persistAndKeepOpen();
      const href = `/sketch/${slug}`;
      const nav = (window as unknown as Record<string, unknown>).__kpNav as
        | ((href: string) => void)
        | undefined;
      if (nav) {
        nav(href);
      }
      // No location.assign fallback — that would hard-reload and defeat the purpose.
    },
    [persistAndKeepOpen],
  );

  useEffect(() => {
    const interval = setInterval(() => {
      setPlaceholderIdx((i) => (i + 1) % PLACEHOLDERS.length);
    }, 4000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  // Only chase when content grows IF we're still stuck to bottom (e.g. mid-reply)
  useEffect(() => {
    const content = threadContentRef.current;
    if (!content || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (stickToBottomRef.current) ensureScrollLoop();
    });
    ro.observe(content);
    return () => ro.disconnect();
  }, [open, ensureScrollLoop]);

  useEffect(() => {
    if (loading) {
      stickToBottomRef.current = true;
      ensureScrollLoop();
      return;
    }
    // Finish gliding to the latest message, then unlock free scroll
    stickToBottomRef.current = true;
    ensureScrollLoop();
    const t = window.setTimeout(() => {
      stickToBottomRef.current = false;
      stopScrollLoop();
    }, 550);
    return () => clearTimeout(t);
  }, [loading, ensureScrollLoop, stopScrollLoop]);

  useEffect(() => {
    if (loading && stickToBottomRef.current) ensureScrollLoop();
  }, [turns, error, loading, ensureScrollLoop]);

  useEffect(() => {
    return () => stopScrollLoop();
  }, [stopScrollLoop]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const setCharacters = (on: boolean) => {
    setCharactersOn(on);
    // New mode → fresh cast next time
    setSessionCast(null);
    try {
      localStorage.setItem(CHAR_PREF_KEY, on ? '1' : '0');
    } catch {
      /* ignore */
    }
  };

  const patchAssistant = (
    id: string,
    patch: (block: AssistantBlock) => AssistantBlock,
  ) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.role === 'assistant' && t.block.id === id
          ? { ...t, block: patch(t.block) }
          : t,
      ),
    );
  };

  const ask = async () => {
    const q = question.trim();
    if (!q || loading) return;
    setLoading(true);
    setError('');
    setQuestion('');

    const blockId = `a-${Date.now()}`;
    const priorHistory: { role: 'user' | 'assistant'; text: string }[] = [];
    for (const t of turns) {
      if (t.role === 'user') {
        priorHistory.push({ role: 'user', text: t.text });
      } else if (t.block.answer.trim()) {
        priorHistory.push({ role: 'assistant', text: t.block.answer.trim() });
      } else if (t.block.speeches.length > 0) {
        priorHistory.push({
          role: 'assistant',
          text: t.block.speeches
            .map((s) => `${s.speaker}: ${s.text}`)
            .join(' · '),
        });
      }
    }
    const reuseCast = charactersOn ? sessionCast : null;

    const emptyBlock: AssistantBlock = {
      id: blockId,
      mode: charactersOn ? 'debate' : 'plain',
      cast: reuseCast || [],
      speeches: [],
      answer: '',
      hits: [],
      streaming: true,
      raw: '',
      typing: null,
    };

    setTurns((prev) => [
      ...prev,
      { role: 'user', text: q },
      { role: 'assistant', block: emptyBlock },
    ]);

    try {
      const endpoints = ['/api/concierge', '/.netlify/functions/concierge'];
      let lastErr = 'Concierge unavailable';
      let ok = false;

      for (const url of endpoints) {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Accept: 'text/event-stream',
            },
            body: JSON.stringify({
              question: q,
              characters: charactersOn,
              cast: reuseCast || undefined,
              history: priorHistory,
            }),
          });
          if (!res.ok || !res.body) {
            if (res.status === 429) {
              try {
                const j = (await res.json()) as { error?: string; retryAfter?: number };
                lastErr =
                  j.error ||
                  `Too many requests${j.retryAfter ? ` — try again in ${j.retryAfter}s` : ''}`;
              } catch {
                lastErr = 'Too many requests — slow down a bit and try again.';
              }
              break;
            }
            lastErr = `${res.status} ${res.statusText}`;
            continue;
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buf = '';
          let streamRaw = '';
          let streamCast: CastInfo[] = [];
          let streamMode: 'debate' | 'plain' = charactersOn ? 'debate' : 'plain';

          // Debate reveal sequencer
          const revealQueue: SpeechLine[] = [];
          let queuedCount = 0;
          let revealed: SpeechLine[] = [];
          let pumpRunning = false;
          let bufferedAnswer = '';
          let answerShown = false;
          let streamDone = false;
          let pumpWaiters: Array<() => void> = [];

          const notifyPumpIdle = () => {
            if (!pumpRunning && revealQueue.length === 0) {
              pumpWaiters.splice(0).forEach((w) => w());
            }
          };

          const waitForPump = () =>
            new Promise<void>((resolve) => {
              if (!pumpRunning && revealQueue.length === 0) {
                resolve();
                return;
              }
              pumpWaiters.push(resolve);
            });

          const runPump = async () => {
            if (pumpRunning) return;
            pumpRunning = true;
            while (revealQueue.length > 0) {
              const next = revealQueue.shift()!;
              patchAssistant(blockId, (b) => ({
                ...b,
                typing: {
                  speaker: next.speaker,
                  avatar: next.avatar,
                },
                speeches: revealed,
                answer: answerShown ? bufferedAnswer : '',
              }));
              await sleep(typingDelay());
              revealed = [...revealed, next];
              patchAssistant(blockId, (b) => ({
                ...b,
                typing: null,
                speeches: revealed,
              }));
              await sleep(BETWEEN_MSG_MS);
            }

            if (streamDone && bufferedAnswer && !answerShown) {
              patchAssistant(blockId, (b) => ({
                ...b,
                typing: {
                  speaker: 'Concierge',
                  avatar: '',
                  isConcierge: true,
                },
                speeches: revealed,
                answer: '',
              }));
              await sleep(CONCIERGE_TYPING_MS);
              answerShown = true;
              patchAssistant(blockId, (b) => ({
                ...b,
                typing: null,
                speeches: revealed,
                answer: bufferedAnswer,
                streaming: false,
              }));
            } else if (streamDone && !bufferedAnswer && !answerShown) {
              answerShown = true;
              patchAssistant(blockId, (b) => ({
                ...b,
                typing: null,
                speeches: revealed,
                streaming: false,
              }));
            }

            pumpRunning = false;
            if (revealQueue.length > 0 || (streamDone && bufferedAnswer && !answerShown)) {
              void runPump();
            } else {
              notifyPumpIdle();
            }
          };

          const syncDebateReveal = (debate: ReturnType<typeof parseDebateDocument>, done: boolean) => {
            streamDone = done;
            bufferedAnswer = debate.answer.trim();
            const finished = finishedSpeeches(debate, done);
            while (queuedCount < finished.length) {
              revealQueue.push(finished[queuedCount]);
              queuedCount += 1;
            }

            // Live typing for the speaker still being generated (when pump is idle)
            const hasIncomplete =
              !done &&
              !debate.answer.trim() &&
              debate.speeches.length > finished.length;
            if (!pumpRunning && revealQueue.length === 0 && hasIncomplete) {
              const cur = debate.speeches[debate.speeches.length - 1];
              patchAssistant(blockId, (b) => ({
                ...b,
                raw: streamRaw,
                typing: {
                  speaker: cur.speaker,
                  avatar: cur.avatar,
                },
                speeches: revealed,
                answer: '',
              }));
            } else if (!pumpRunning && revealQueue.length === 0 && !hasIncomplete && !answerShown) {
              patchAssistant(blockId, (b) => ({
                ...b,
                raw: streamRaw,
                typing: b.typing,
                speeches: revealed,
              }));
            } else {
              patchAssistant(blockId, (b) => ({ ...b, raw: streamRaw }));
            }

            void runPump();
          };

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            const parsed = parseSseBuffer(buf);
            buf = parsed.rest;

            for (const rawEv of parsed.events) {
              const ev = rawEv as {
                type: string;
                hits?: Sketch[];
                cast?: CastInfo[];
                mode?: 'debate' | 'plain';
                text?: string;
                message?: string;
              };

              if (ev.type === 'meta') {
                streamCast =
                  reuseCast && reuseCast.length > 0
                    ? reuseCast
                    : ev.cast || [];
                streamMode = ev.mode || streamMode;
                if (streamMode === 'debate' && streamCast.length > 0) {
                  setSessionCast((prev) => prev ?? streamCast);
                }
                patchAssistant(blockId, (b) => ({
                  ...b,
                  hits: ev.hits || [],
                  cast: streamCast,
                  mode: streamMode,
                }));
              } else if (ev.type === 'token' && ev.text) {
                streamRaw += ev.text;
                if (streamMode === 'debate') {
                  syncDebateReveal(parseDebateDocument(streamRaw, streamCast), false);
                } else {
                  patchAssistant(blockId, (b) => ({
                    ...b,
                    raw: streamRaw,
                    answer: streamRaw,
                  }));
                }
              } else if (ev.type === 'error') {
                throw new Error(ev.message || 'Stream error');
              } else if (ev.type === 'done') {
                if (streamMode === 'debate') {
                  syncDebateReveal(parseDebateDocument(streamRaw, streamCast), true);
                } else {
                  patchAssistant(blockId, (b) => ({
                    ...b,
                    answer: streamRaw.trim(),
                    streaming: false,
                  }));
                }
              }
            }
          }

          if (streamMode === 'debate') {
            syncDebateReveal(parseDebateDocument(streamRaw, streamCast), true);
            await waitForPump();
          } else {
            patchAssistant(blockId, (b) => ({
              ...b,
              answer: streamRaw.trim(),
              streaming: false,
            }));
          }
          ok = true;
          break;
        } catch (e) {
          lastErr = e instanceof Error ? e.message : 'Request failed';
        }
      }

      if (!ok) throw new Error(lastErr);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
      patchAssistant(blockId, (b) => ({ ...b, streaming: false, typing: null }));
    } finally {
      setLoading(false);
    }
  };

  /** Wipe conversation + cast; keep characters toggle preference. */
  const clearChat = useCallback(() => {
    setTurns([]);
    setSessionCast(null);
    setError('');
    setQuestion('');
    saveSession({
      open: true,
      charactersOn,
      sessionCast: null,
      turns: [],
    });
  }, [charactersOn]);

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void ask();
    }
  };

  const activeTyping =
    [...turns]
      .reverse()
      .find(
        (t): t is Extract<ChatTurn, { role: 'assistant' }> =>
          t.role === 'assistant' && Boolean(t.block.typing),
      )?.block.typing ?? null;

  const showGroupHeader = charactersOn && (sessionCast?.length || 0) > 0;
  const groupCast = sessionCast || [];

  return (
    <div className="concierge-fab-root">
      {open && (
        <div
          className="concierge-panel"
          role="dialog"
          aria-label="Sketch Concierge chat"
        >
          <header className="concierge-panel-header">
            <div className="flex items-center gap-2 min-w-0">
              <span className="concierge-lamp shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <h3 className="font-display text-sm text-gold uppercase tracking-wider truncate">
                  Sketch Concierge
                </h3>
                <p className="font-mono text-[0.55rem] text-smoke/70 uppercase tracking-widest truncate">
                  {charactersOn ? 'character group chat · streaming' : 'direct reply · streaming'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {turns.length > 0 && (
                <button
                  type="button"
                  onClick={clearChat}
                  disabled={loading}
                  className="font-mono text-[0.55rem] text-smoke hover:text-gold uppercase tracking-wider px-1.5 py-0.5 disabled:opacity-40"
                  aria-label="Clear chat"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-smoke hover:text-screen text-lg leading-none px-1"
                aria-label="Close concierge"
              >
                ×
              </button>
            </div>
          </header>

          <div className="concierge-mode-bar">
            <span className="font-mono text-[0.55rem] text-smoke uppercase tracking-wider">
              Characters
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={charactersOn}
              onClick={() => setCharacters(!charactersOn)}
              className={`concierge-switch ${charactersOn ? 'on' : ''}`}
            >
              <span className="concierge-switch-knob" />
            </button>
            <span className="font-mono text-[0.55rem] text-smoke/70 uppercase">
              {charactersOn ? 'On · group chat' : 'Off · plain answer'}
            </span>
          </div>

          <div
            ref={threadRef}
            className="concierge-thread"
            onWheel={releaseStick}
            onTouchMove={releaseStick}
          >
            <div ref={threadContentRef} className="concierge-thread-inner">
            {turns.length === 0 && !loading && (
              <p className="font-mono text-[0.65rem] text-smoke leading-relaxed">
                Ask about a line, character, guest, or vibe.
                {charactersOn
                  ? ' Chat with the cast — they only dig up sketches when you ask to find one.'
                  : ' Chat freely, or ask to find a sketch.'}
              </p>
            )}

            {showGroupHeader && (
              <div className="concierge-group-header concierge-group-header-sticky">
                <div className="concierge-group-avatars" aria-hidden="true">
                  {groupCast.map((c) => (
                    <img key={c.name} src={c.avatar} alt="" title={c.name} />
                  ))}
                </div>
                <div className="min-w-0">
                  <p className="concierge-group-title">
                    {groupCast.map((c) => c.name).join(', ')}
                  </p>
                  <p className="concierge-group-sub">
                    {activeTyping
                      ? `${activeTyping.speaker} is typing…`
                      : 'ongoing group chat'}
                  </p>
                </div>
              </div>
            )}

            {turns.map((t, i) =>
              t.role === 'user' ? (
                <div key={`u-${i}`} className="concierge-bubble concierge-bubble-user">
                  <p className="text-sm leading-relaxed font-body whitespace-pre-wrap">
                    {t.text}
                  </p>
                </div>
              ) : (
                <div key={t.block.id} className="concierge-assistant-block">
                  {t.block.mode === 'debate' &&
                    t.block.speeches.length === 0 &&
                    !t.block.typing &&
                    t.block.streaming &&
                    !sessionCast && (
                      <p className="concierge-system-line">Cast is joining…</p>
                    )}

                  {t.block.mode === 'debate' &&
                    t.block.speeches.map((s, si) => (
                      <div
                        key={`${t.block.id}-${s.speaker}-${si}`}
                        className="concierge-chat-msg"
                      >
                        <img
                          src={s.avatar}
                          alt=""
                          className="concierge-avatar concierge-avatar-lg"
                        />
                        <div className="concierge-chat-col">
                          <p className="concierge-chat-name">{s.speaker}</p>
                          <div className="concierge-chat-bubble">
                            <p className="text-sm leading-relaxed font-body whitespace-pre-wrap">
                              {s.text}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}

                  {t.block.answer && (
                    <div className="concierge-chat-msg concierge-chat-msg-bot">
                      <div className="concierge-bot-avatar" aria-hidden="true">
                        <span className="concierge-lamp" />
                      </div>
                      <div className="concierge-chat-col">
                        <p className="concierge-chat-name concierge-chat-name-bot">
                          Concierge
                        </p>
                        <div className="concierge-chat-bubble concierge-chat-bubble-bot">
                          <p className="text-sm leading-relaxed font-body whitespace-pre-wrap">
                            {t.block.answer}
                            {t.block.streaming && t.block.mode === 'plain' && (
                              <span className="concierge-cursor" aria-hidden="true" />
                            )}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}

                  {t.block.hits.length > 0 &&
                    t.block.answer &&
                    !t.block.streaming &&
                    !t.block.typing && (
                    <ul className="mt-1 space-y-1.5 pl-11">
                      {t.block.hits.map((s) => (
                        <li key={s.id}>
                          <a
                            href={`/sketch/${s.slug}`}
                            className="flex gap-2 items-center rounded-lg border border-smoke/25 hover:border-gold/50 p-1.5 transition-colors bg-ink/40"
                            onClick={(e) => openSketchInPage(e, s.slug)}
                          >
                            <img
                              src={
                                s.thumbnail ||
                                `https://img.youtube.com/vi/${s.youtubeId}/mqdefault.jpg`
                              }
                              alt=""
                              className="w-14 h-8 object-cover rounded shrink-0"
                              loading="lazy"
                            />
                            <span className="font-display text-[0.65rem] text-screen uppercase leading-tight line-clamp-2">
                              {s.title}
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ),
            )}

            {activeTyping && (
              <div className="concierge-chat-msg" aria-live="polite">
                {activeTyping.isConcierge ? (
                  <div className="concierge-bot-avatar" aria-hidden="true">
                    <span className="concierge-lamp" />
                  </div>
                ) : (
                  <img
                    src={activeTyping.avatar}
                    alt=""
                    className="concierge-avatar concierge-avatar-lg"
                  />
                )}
                <div className="concierge-chat-col">
                  <p
                    className={`concierge-chat-name ${
                      activeTyping.isConcierge ? 'concierge-chat-name-bot' : ''
                    }`}
                  >
                    {activeTyping.speaker}
                  </p>
                  <div
                    className={`concierge-chat-bubble ${
                      activeTyping.isConcierge ? 'concierge-chat-bubble-bot' : ''
                    } concierge-typing-bubble`}
                  >
                    <span className="concierge-typing-dots" aria-label="Typing">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                </div>
              </div>
            )}

            {error && <p className="text-alert text-xs font-mono">{error}</p>}
            <div ref={bottomRef} className="concierge-thread-anchor" aria-hidden="true" />
            </div>
          </div>

          <div className="concierge-panel-input">
            <input
              ref={inputRef}
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={handleKey}
              placeholder={PLACEHOLDERS[placeholderIdx]}
              className="flex-1 bg-transparent border border-smoke/40 rounded-lg px-3 py-2 text-screen font-body text-sm placeholder:text-smoke/50 focus:border-gold transition-colors min-w-0"
              disabled={loading}
              aria-label="Ask the concierge"
            />
            <button
              type="button"
              onClick={() => void ask()}
              disabled={loading || !question.trim()}
              className="px-3 py-2 bg-gold text-ink font-display text-xs uppercase rounded-lg hover:bg-gold/90 transition-colors disabled:opacity-50 shrink-0"
            >
              {loading ? '…' : 'Ask'}
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        className={`concierge-fab ${open ? 'concierge-fab-open' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close Sketch Concierge' : 'Open Sketch Concierge — chat with the cast'}
        aria-expanded={open}
      >
        {open ? (
          <span className="concierge-fab-close" aria-hidden="true">
            ×
          </span>
        ) : (
          <span className="concierge-fab-stack" aria-hidden="true">
            {FAB_FACES.map((face, i) => (
              <img
                key={face.name}
                src={face.url}
                alt=""
                className={`concierge-fab-face concierge-fab-face-${i}`}
                loading="lazy"
                decoding="async"
              />
            ))}
          </span>
        )}
      </button>
    </div>
  );
}
