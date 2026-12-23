import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  getLoadedDefaultEngine,
  subscribeToLoadedEngine,
  WEBLLM_CONTEXT_LIMIT,
} from '@/ai-module/webllm-engine';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import type { ChatMessage } from '@/lib/types';
import { cn } from '@/lib/utils';

type Counts = { user: number; assistant: number };
const tokenFormat = new Intl.NumberFormat();
const warningStyle = 'text-amber-800 dark:text-amber-300';

export function ContextSelector({ messages }: { messages: ChatMessage[] }) {
  const engine = useSyncExternalStore(
    subscribeToLoadedEngine,
    getLoadedDefaultEngine
  );
  const { texts, estimate } = useMemo(() => {
    const texts: { role: keyof Counts; text: string }[] = [];
    const estimate: Counts = { user: 0, assistant: 0 };
    for (const { role, parts } of messages) {
      if (role !== 'user' && role !== 'assistant') continue;
      const text = parts
        .filter(part => part.type === 'text')
        .map(part => part.text)
        .join('');
      if (!text) continue;
      texts.push({ role, text });
      estimate[role] += Math.ceil(text.length / 4);
    }
    return { texts, estimate };
  }, [messages]);
  const [exact, setExact] = useState<{
    texts: typeof texts;
    engine: typeof engine;
    counts: Counts;
  }>();

  useEffect(() => {
    if (!engine) return;
    let cancelled = false;
    // Count on the worker without making the send or reply wait for it.
    const count = async () => {
      const counts: Counts = { user: 0, assistant: 0 };
      try {
        for (const { role, text } of texts) {
          counts[role] += (await engine.tokenize(text)).length;
          if (cancelled) return;
        }
        setExact({ texts, engine, counts });
      } catch {
        // Keep the estimate if the tokenizer is unavailable.
      }
    };
    void count();
    return () => {
      cancelled = true;
    };
  }, [engine, texts]);

  const counts =
    exact && exact.texts === texts && exact.engine === engine
      ? exact.counts
      : undefined;
  const { user, assistant } = counts ?? estimate;
  const prefix = counts ? '' : '~';
  const used = user + assistant;
  const limit = WEBLLM_CONTEXT_LIMIT;
  const overflow = Math.max(0, used - limit);
  // Keep the actual totals, but use the same proportional split as the bar.
  const barTotal = Math.max(used, limit);
  const percentage = `${prefix}${Math.min(100, Math.floor((used * 100) / limit))}%`;
  const warning = used >= limit * 0.8;
  const rows = [
    {
      label: 'Your messages',
      tokens: user,
      color: 'bg-blue-600 dark:bg-blue-400',
    },
    {
      label: 'Model replies',
      tokens: assistant,
      color: 'bg-violet-600 dark:bg-violet-400',
    },
    {
      label: 'Free space',
      tokens: Math.max(0, limit - used),
      color: 'bg-muted-foreground/25',
    },
  ];

  return (
    <Dialog.Root modal={false}>
      <Dialog.Trigger asChild>
        <Button
          data-testid="context-selector"
          variant="outline"
          aria-label={`Context window: ${percentage} used${warning ? ', almost full' : ''}`}
          className={cn(
            'px-2 text-xs tabular-nums md:h-[34px]',
            warning &&
              `${warningStyle} hover:text-amber-800 dark:hover:text-amber-300`
          )}
        >
          {percentage}
        </Button>
      </Dialog.Trigger>
      <Dialog.Content
        aria-describedby={undefined}
        className="absolute top-full left-2 w-80 max-w-[calc(100%-1rem)] max-h-[calc(100dvh-4rem)] overflow-auto rounded-md border bg-popover text-popover-foreground p-1 shadow-md outline-none"
      >
        <Dialog.Title className="px-2 py-1.5 text-sm font-medium">
          Context
        </Dialog.Title>
        <Separator className="my-1" />
        <div className="space-y-3 p-2 text-xs tabular-nums">
          <div className="flex justify-between gap-2">
            <span className={cn('font-medium', warning && warningStyle)}>
              {percentage} used
            </span>
            <span className="text-muted-foreground">
              {prefix}
              {tokenFormat.format(used)} / {tokenFormat.format(limit)}
            </span>
          </div>
          <div
            aria-hidden="true"
            className="flex h-2 overflow-hidden rounded-full"
          >
            {rows.map(({ label, tokens, color }) => (
              <div key={label} className={color} style={{ flex: tokens }} />
            ))}
          </div>
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 gap-y-2">
            {overflow > 0 && (
              <>
                <span aria-hidden="true" />
                <span className="text-right text-muted-foreground">
                  Total tokens
                </span>
                <span className="text-right text-muted-foreground">
                  Window %
                </span>
              </>
            )}
            {rows.map(({ label, tokens, color }) => (
              <div key={label} className="contents">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cn('size-2 rounded-xs', color)}
                  />
                  {label}
                </span>
                <span className="text-right">
                  {prefix}
                  {tokenFormat.format(tokens)}
                </span>
                <span className="text-right text-muted-foreground">
                  {prefix}
                  {((tokens * 100) / barTotal).toFixed(1)}%
                </span>
              </div>
            ))}
          </div>
          {overflow > 0 && (
            <p className="text-muted-foreground">
              {prefix}
              {tokenFormat.format(overflow)} tokens over the limit. The bar and
              percentages split the window proportionally.
            </p>
          )}
          {warning && (
            <p className={warningStyle}>
              This chat is almost full. Start a new chat for best results.
            </p>
          )}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
