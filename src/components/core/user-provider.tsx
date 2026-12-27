import type { ReactNode } from 'react';
import useSWR from 'swr';
import { UserContext } from '@/hooks/use-user-id';
import { initializeUser } from '@/services/user-service';

export function UserProvider({ children }: { children: ReactNode }) {
  const { data: userId } = useSWR('user', initializeUser, {
    suspense: true,
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateOnMount: false,
    revalidateIfStale: false,
  });

  return <UserContext.Provider value={userId}>{children}</UserContext.Provider>;
}
