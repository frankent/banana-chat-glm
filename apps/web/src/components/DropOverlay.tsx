import { useChatText } from '../lib/use-chat-text';
import { Icon } from './Visual';

/**
 * FR-WEB-DND — the drop-zone overlay for an active Files drag.
 * `pointer-events: none` keeps the overlay from stealing the drag and
 * causing dragleave loops; the chat surface underneath owns the session.
 */
export function DropOverlay({ roomName, count }: { roomName: string; count: number | null }) {
  const { text } = useChatText();
  return (
    <div className="bc-drop-overlay" data-testid="drop-overlay" data-count={count ?? undefined} aria-hidden="true">
      <div className="bc-drop-card">
        <span className="bc-drop-icon">
          <Icon name="files" size={44} />
          {count !== null && count > 0 && <span className="bc-drop-count">{count}</span>}
        </span>
        <strong className="bc-drop-title">{text('chat.dnd.title')}</strong>
        <span className="bc-drop-subtitle">{text('chat.dnd.subtitle').replace('{room}', roomName)}</span>
        <span className="bc-drop-types">{text('chat.dnd.types')}</span>
      </div>
    </div>
  );
}
