import { WebLLMChatTransport } from '@/ai-module/webllm-transport';

let titleTransport: WebLLMChatTransport | null = null;

export function getTitleTransport(): WebLLMChatTransport {
  titleTransport ??= new WebLLMChatTransport();
  return titleTransport;
}
