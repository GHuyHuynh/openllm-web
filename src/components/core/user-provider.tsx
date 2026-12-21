import type { ReactNode } from 'react';
import { useUser } from '@/hooks/use-user';
import { UserContext } from '@/hooks/use-user-id';

export function UserProvider({ children }: { children: ReactNode }) {
  const userId = useUser();

  return <UserContext.Provider value={userId}>{children}</UserContext.Provider>;
}
