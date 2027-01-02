import { useWindowSize } from 'usehooks-ts';
import { ContextSelector } from '@/components/core/context-selector';
import type { ChatMessage } from '@/lib/types';
import { ModelSelector } from '@/components/core/model-selector';
import { SidebarToggle } from '@/components/core/sidebar-toggle';
import { Button } from '@/components/ui/button';
import { PlusIcon } from '@/components/ui/icons';
import { useSidebar } from '@/hooks/use-sidebar';
import { memo } from 'react';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { useNavigate } from 'react-router';
import { NavigationMenu } from '@/components/core/navigation-menu';
import { cn } from '@/lib/utils';

interface ChatHeaderProps {
  isReadonly: boolean;
  contextMessages: ChatMessage[];
}

function PureChatHeader({ isReadonly, contextMessages }: ChatHeaderProps) {
  const { open } = useSidebar();
  const navigate = useNavigate();
  const { width: windowWidth } = useWindowSize();
  const hasContext = !isReadonly && contextMessages.length > 0;

  return (
    <header
      className={cn(
        'flex sticky top-0 z-10 bg-background py-1.5 items-center px-2 gap-2',
        hasContext && 'max-sm:gap-1'
      )}
    >
      <SidebarToggle
        className={hasContext ? 'max-sm:has-[>svg]:px-2' : undefined}
      />

      {(!open || windowWidth < 768) && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              className={cn(
                'order-2 md:order-1 px-2 md:h-fit ml-auto md:ml-0',
                hasContext && 'max-sm:has-[>svg]:px-2'
              )}
              onClick={() => {
                navigate('/');
              }}
            >
              <PlusIcon />
              <span
                className={cn('md:sr-only', hasContext && 'max-sm:sr-only')}
              >
                New
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>New Chat</TooltipContent>
        </Tooltip>
      )}

      {!isReadonly && (
        <div className="order-1 flex items-center gap-1 sm:gap-2 md:order-2">
          <ModelSelector
            className={
              hasContext
                ? 'max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs'
                : undefined
            }
          />
          {hasContext && <ContextSelector messages={contextMessages} />}
        </div>
      )}

      <NavigationMenu />

      <ThemeToggle className="dark:bg-zinc-900 bg-white dark:hover:bg-zinc-800 hover:bg-zinc-200 dark:text-zinc-50 text-zinc-900 hidden md:flex py-1.5 px-2 h-fit md:h-[34px] order-4" />
    </header>
  );
}

export const ChatHeader = memo(PureChatHeader);
