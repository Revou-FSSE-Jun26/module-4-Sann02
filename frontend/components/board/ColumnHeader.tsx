import BaseBadge from '@/components/shared/BaseBadge';
import { MoreHorizontalIcon, PlusIcon } from '@/components/shared/Icons';

interface ColumnHeaderProps {
  name: string;
  cardCount: number;
  onAddCard: () => void;
  onDeleteColumn: () => void;
}

function statusClass(name: string) {
  const normalized = name.toLowerCase();
  if (/done|complete|closed|resolved/.test(normalized)) return 'column-status-done';
  if (/progress|review|active/.test(normalized)) return 'column-status-active';
  if (/todo|to do|backlog|up next/.test(normalized)) return 'column-status-pending';
  return 'column-status-default';
}

function ColumnHeader({ name, cardCount, onAddCard, onDeleteColumn }: ColumnHeaderProps) {
  return (
    <div className="column-header">
      <span className={`column-status-dot ${statusClass(name)}`} aria-hidden="true" />
      <h2 className="column-title">{name}</h2>
      <BaseBadge color="gray" className="fig column-count">{cardCount}</BaseBadge>
      <button type="button" className="icon-btn column-add-card" aria-label={`Add card to ${name}`} onClick={onAddCard}>
        <PlusIcon width={17} height={17} />
      </button>
      <details className="column-menu">
        <summary className="icon-btn column-menu-trigger" aria-label={`Actions for ${name}`}>
          <MoreHorizontalIcon width={18} height={18} />
        </summary>
        <div className="board-card-menu-panel column-menu-panel">
          <button type="button" className="board-card-menu-delete" onClick={onDeleteColumn}>Delete column</button>
        </div>
      </details>
    </div>
  );
}

export default ColumnHeader;
