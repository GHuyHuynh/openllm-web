import { use, type ReactNode } from 'react';
import { UserContext } from '@/hooks/use-user-id';
import type { UserId } from '@/lib/ids';
import { initializeUser } from '@/services/user-service';

let userIdRequest: Promise<UserId> | null = null;

// React only lets a component suspend on a promise that survives re-renders.
function requestUserId() {
  userIdRequest ??= initializeUser().catch((error: unknown) => {
    userIdRequest = null;
    throw error;
  });
  return userIdRequest;
}

export function UserProvider({ children }: { children: ReactNode }) {
  const userId = use(requestUserId());

  return <UserContext.Provider value={userId}>{children}</UserContext.Provider>;
}
