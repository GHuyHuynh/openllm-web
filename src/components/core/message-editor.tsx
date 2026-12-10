import { Button } from '@/components/ui/button';
import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Textarea } from '@/components/ui/textarea';
import type { ChatMessage } from '@/lib/types';
import { getTextFromMessage } from '@/lib/utils';

/**
 * Replaces `message` with `text`, drops every message after it and asks the
 * model for a new response. Resolves to false if the edit could not start.
 */
export type EditMessage = (
  message: ChatMessage,
  text: string
) => Promise<boolean>;

export type MessageEditorProps = {
  message: ChatMessage;
  setMode: Dispatch<SetStateAction<'view' | 'edit'>>;
  editMessage: EditMessage;
};

export function MessageEditor({
  message,
  setMode,
  editMessage,
}: MessageEditorProps) {
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [draftContent, setDraftContent] = useState<string>(
    getTextFromMessage(message)
  );
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      adjustHeight();
      textarea.focus();
      textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }
  }, []);

  const adjustHeight = () => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight + 2}px`;
    }
  };

  const handleInput = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    setDraftContent(event.target.value);
    adjustHeight();
  };

  const trimmedDraft = draftContent.trim();

  const handleSubmit = async () => {
    if (!trimmedDraft || isSubmitting) return;

    setIsSubmitting(true);
    const started = await editMessage(message, trimmedDraft);
    setIsSubmitting(false);

    if (started) {
      setMode('view');
    }
  };

  return (
    <div className="flex flex-col gap-2 w-full">
      <Textarea
        data-testid="message-editor"
        ref={textareaRef}
        className="bg-transparent outline-none overflow-hidden resize-none !text-base rounded-xl w-full"
        value={draftContent}
        onChange={handleInput}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.preventDefault();
            setMode('view');
          } else if (
            event.key === 'Enter' &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            void handleSubmit();
          }
        }}
      />

      <div className="flex flex-row gap-2 justify-end">
        <Button
          variant="outline"
          className="h-fit py-2 px-3"
          disabled={isSubmitting}
          onClick={() => {
            setMode('view');
          }}
        >
          Cancel
        </Button>
        <Button
          data-testid="message-editor-send-button"
          variant="default"
          className="h-fit py-2 px-3"
          disabled={isSubmitting || !trimmedDraft}
          onClick={() => void handleSubmit()}
        >
          {isSubmitting ? 'Sending...' : 'Send'}
        </Button>
      </div>
    </div>
  );
}
