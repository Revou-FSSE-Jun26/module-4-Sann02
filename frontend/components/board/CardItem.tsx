'use client';

import type { DragEvent, MouseEvent } from 'react';

import BaseBadge from '@/components/shared/BaseBadge';
import { CalendarIcon, CheckIcon, MoreHorizontalIcon } from '@/components/shared/Icons';
import type { Card } from '@/lib/types';

interface CardItemProps {
  card: Card;
  isDragging: boolean;
  onCardOpen: (card: Card) => void;
  onCardDelete: (cardId: string) => void;
  onDragStart: (event: DragEvent, cardId: string) => void;
  onDragEnd: () => void;
  onDrop: (event: DragEvent, columnId: string, beforeCardId: string) => void;
}

function CardItem({ card, isDragging, onCardOpen, onCardDelete, onDragStart, onDragEnd, onDrop }: CardItemProps) {
  const normalizedLabel = card.label?.trim().toLowerCase() ?? '';
  const priority = /^(low|medium|high)( priority)?$/.test(normalizedLabel) ? normalizedLabel.replace(/ priority$/, '') : null;
  const labelColor = priority === 'high' ? 'red' : priority === 'medium' ? 'amber' : 'gray';

  function closeMenu(event: MouseEvent<HTMLButtonElement>) {
    event.currentTarget.closest('details')?.removeAttribute('open');
  }

  return (
    <article
      draggable
      data-testid={`card-${card.id}`}
      data-column-id={card.column_id}
      data-dragging={isDragging}
      data-completed={Boolean(card.completed_at)}
      onDragStart={(event) => {
        if (event.target instanceof HTMLElement && event.target.closest('button, summary')) {
          event.preventDefault();
          return;
        }
        onDragStart(event, card.id);
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => onDrop(event, card.column_id, card.id)}
      className="stock board-card cursor-grab active:cursor-grabbing"
    >
      <span className={`board-card-check${card.completed_at ? ' is-checked' : ''}`} role="img" aria-label={card.completed_at ? 'Completed' : 'Not completed'}>
        {card.completed_at && <CheckIcon width={14} height={14} />}
      </span>
      <div className="board-card-content">
        <div className="board-card-heading">
          <button type="button" onClick={() => onCardOpen(card)} className="board-card-open">
            <span className="board-card-title">{card.title}</span>
          </button>
          <details className="board-card-menu">
            <summary className="icon-btn board-card-menu-trigger" aria-label={`Actions for ${card.title}`}>
              <MoreHorizontalIcon width={18} height={18} />
            </summary>
            <div className="board-card-menu-panel">
              <button type="button" onClick={(event) => { closeMenu(event); onCardOpen(card); }}>Edit details</button>
              <button type="button" className="board-card-menu-delete" onClick={(event) => { closeMenu(event); onCardDelete(card.id); }}>Delete task</button>
            </div>
          </details>
        </div>
        {card.description && <p className="board-card-description">{card.description}</p>}
        {(card.label || card.completed_at || card.due_date) && (
          <div className="board-card-meta">
            {card.label && <BaseBadge color={labelColor}>{priority ? `${priority[0]?.toUpperCase()}${priority.slice(1)} priority` : card.label}</BaseBadge>}
            {card.completed_at && <BaseBadge color="green">Done</BaseBadge>}
            {card.due_date && (
              <span className="board-card-due">
                <CalendarIcon width={15} height={15} />
                <time dateTime={card.due_date}>{card.due_date}</time>
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}

export default CardItem;
