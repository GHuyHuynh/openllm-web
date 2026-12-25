import { db } from '@/lib/db/schema';
import { createUserId, type UserId } from '@/lib/ids';

export async function deleteUserAndReinitialize(): Promise<UserId> {
  await db.user.clear();
  await db.chat.clear();
  await db.message.clear();

  return await initializeUser();
}

export async function initializeUser(): Promise<UserId> {
  const existingUserId = await getUserId();
  if (existingUserId) return existingUserId;

  const userId = createUserId();
  await db.user.add({ id: userId });
  return userId;
}

export async function getUserId(): Promise<UserId | null> {
  const [user] = await db.user.toArray();
  return user?.id ?? null;
}
