import { createContext, useContext } from 'react';
import { ChatSDKError } from '@/lib/errors';
import type { UserId } from '@/lib/ids';

export const UserContext = createContext<UserId | null>(null);

export function useUserId() {
  const context = useContext(UserContext);
  if (!context) {
    throw new ChatSDKError({
      type: 'bad_request',
      surface: 'auth',
      cause: 'useUserId must be used within a UserProvider',
    });
  }
  return context;
}
