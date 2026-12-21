import { matchPath } from 'react-router';
import { BASE_URL } from '@/constants/constants';

const chatUrlChange = 'openllm:chat-url-change';

export function replaceChatUrl(chatId: string) {
  // Keep the current chat mounted instead of navigating through React Router.
  window.history.replaceState({}, '', `${BASE_URL}/chat/${chatId}`);
  window.dispatchEvent(new Event(chatUrlChange));
}

export function subscribeToChatUrl(onChange: () => void) {
  window.addEventListener(chatUrlChange, onChange);
  return () => window.removeEventListener(chatUrlChange, onChange);
}

export function getChatIdFromUrl() {
  return matchPath(`${BASE_URL}/chat/:id`, window.location.pathname)?.params.id;
}
