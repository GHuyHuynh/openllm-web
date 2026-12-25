import { isToday, isYesterday, subMonths, subWeeks } from 'date-fns';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { toast } from 'sonner';
import { motion } from 'motion/react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
} from '@/components/ui/sidebar';
import { useActiveChatId } from '@/hooks/use-active-chat-id';
import { useSidebar } from '@/hooks/use-sidebar';
import type { Chat } from '@/lib/db/schema';
import type { ChatId, UserId } from '@/lib/ids';
import { ChatItem } from '@/components/core/sidebar-history-item';
import useSWRInfinite from 'swr/infinite';
import { LoaderIcon } from '@/components/ui/icons';
import { deleteChatAction, editChatTitleAction } from '@/actions/actions';
import {
  createChatHistoryPaginationKeyGetter,
  fetchChatHistory,
  type ChatHistory,
} from '@/actions/fetch-history';

type ChatGroup = { label: string; chats: Chat[] };

function groupChatsByDate(chats: Chat[]): ChatGroup[] {
  const now = new Date();
  const oneWeekAgo = subWeeks(now, 1);
  const oneMonthAgo = subMonths(now, 1);

  const today: ChatGroup = { label: 'Today', chats: [] };
  const yesterday: ChatGroup = { label: 'Yesterday', chats: [] };
  const lastWeek: ChatGroup = { label: 'Last 7 days', chats: [] };
  const lastMonth: ChatGroup = { label: 'Last 30 days', chats: [] };
  const older: ChatGroup = { label: 'Older than last month', chats: [] };

  const findGroup = ({ createdAt }: Chat) => {
    if (isToday(createdAt)) return today;
    if (isYesterday(createdAt)) return yesterday;
    if (createdAt > oneWeekAgo) return lastWeek;
    if (createdAt > oneMonthAgo) return lastMonth;
    return older;
  };

  for (const chat of chats) findGroup(chat).chats.push(chat);

  return [today, yesterday, lastWeek, lastMonth, older].filter(
    group => group.chats.length > 0
  );
}

export function SidebarHistory({ userId }: { userId: UserId }) {
  const { setOpenMobile } = useSidebar();
  const activeChatId = useActiveChatId();

  const {
    data: paginatedChatHistories,
    setSize,
    isValidating,
    isLoading,
    mutate,
  } = useSWRInfinite<ChatHistory>(
    createChatHistoryPaginationKeyGetter(userId),
    fetchChatHistory,
    {
      fallbackData: [],
    }
  );

  const navigate = useNavigate();
  const [deleteId, setDeleteId] = useState<ChatId | null>(null);

  const hasReachedEnd = paginatedChatHistories
    ? paginatedChatHistories.some(page => page.hasMore === false)
    : false;

  const hasEmptyChatHistory = paginatedChatHistories
    ? paginatedChatHistories.every(page => page.chats.length === 0)
    : false;

  const handleDelete = async () => {
    if (!deleteId) return;

    const shouldNavigate = deleteId === activeChatId;
    const deletePromise = deleteChatAction({ id: deleteId });

    toast.promise(deletePromise, {
      loading: 'Deleting chat...',
      success: () => {
        mutate(chatHistories =>
          chatHistories?.map(chatHistory => ({
            ...chatHistory,
            chats: chatHistory.chats.filter(chat => chat.id !== deleteId),
          }))
        );

        if (shouldNavigate) {
          navigate('/');
        }

        return 'Chat deleted successfully';
      },
      error: 'Failed to delete chat',
    });

    setDeleteId(null);
  };

  const handleEditTitle = ({ id, title }: Pick<Chat, 'id' | 'title'>) => {
    void editChatTitleAction({ id, title });
    mutate(chatHistories =>
      chatHistories?.map(chatHistory => ({
        ...chatHistory,
        chats: chatHistory.chats.map(chat =>
          chat.id === id ? { ...chat, title } : chat
        ),
      }))
    );
  };

  if (isLoading) {
    return (
      <SidebarGroup>
        <div className="px-2 py-1 text-xs text-sidebar-foreground/50">
          Today
        </div>
        <SidebarGroupContent>
          <div className="flex flex-col">
            {[44, 32, 28, 64, 52].map(item => (
              <div
                key={item}
                className="rounded-md h-8 flex gap-2 px-2 items-center"
              >
                <div
                  className="h-4 rounded-md flex-1 max-w-[--skeleton-width] bg-sidebar-accent-foreground/10"
                  style={{ '--skeleton-width': `${item}%` }}
                />
              </div>
            ))}
          </div>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }

  if (hasEmptyChatHistory) {
    return (
      <SidebarGroup>
        <SidebarGroupContent>
          <div className="px-2 text-zinc-500 w-full flex flex-row justify-center items-center text-sm gap-2">
            Your conversations will appear here once you start chatting!
          </div>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  }

  return (
    <>
      <SidebarGroup>
        <SidebarGroupContent>
          <SidebarMenu>
            {paginatedChatHistories && (
              <div className="flex flex-col gap-6">
                {groupChatsByDate(
                  paginatedChatHistories.flatMap(page => page.chats)
                ).map(({ label, chats }) => (
                  <div key={label}>
                    <div className="px-2 py-1 text-xs text-sidebar-foreground/50">
                      {label}
                    </div>
                    <div className="space-y-1">
                      {chats.map(chat => (
                        <ChatItem
                          key={chat.id}
                          chat={chat}
                          isActive={chat.id === activeChatId}
                          onDelete={setDeleteId}
                          onEditTitle={handleEditTitle}
                          setOpenMobile={setOpenMobile}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SidebarMenu>

          <motion.div
            onViewportEnter={() => {
              if (!isValidating && !hasReachedEnd) {
                setSize(size => size + 1);
              }
            }}
          />

          {hasReachedEnd ? (
            <div className="px-2 text-zinc-500 w-full flex flex-row justify-center items-center text-sm gap-2 mt-8">
              You have reached the end of your chat history.
            </div>
          ) : (
            <div className="p-2 text-zinc-500 dark:text-zinc-400 flex flex-row gap-2 items-center mt-8">
              <div className="animate-spin">
                <LoaderIcon />
              </div>
              <div>Loading Chats...</div>
            </div>
          )}
        </SidebarGroupContent>
      </SidebarGroup>

      <AlertDialog
        open={deleteId !== null}
        onOpenChange={open => {
          if (!open) setDeleteId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently delete your
              chat and remove it from our servers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>
              Continue
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
