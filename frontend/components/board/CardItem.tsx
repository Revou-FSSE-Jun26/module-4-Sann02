'use client';

import type { DragEvent } from 'react';

import BaseBadge from '@/components/shared/BaseBadge';
import type { Card } from '@/lib/types';

interface CardItemProps {
  card: Card;
  isDragging: boolean;
  onCardOpen: (card: Card) => void;
  onDragStart: (event: DragEvent, cardId: string) => void;
  onDragEnd: () => void;
  onDrop: (event: DragEvent, columnId: string, beforeCardId: string) => void;
}

function CardItem({ card, isDragging, onCardOpen, onDragStart, onDragEnd, onDrop }: CardItemProps) {
  return (
    <article
      draggable
      data-testid={`card-${card.id}`}
      data-column-id={card.column_id}
      onDragStart={(event) => onDragStart(event, card.id)}
      onDragEnd={onDragEnd}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => onDrop(event, card.column_id, card.id)}
      className={`cursor-grab rounded-md bg-white p-3 shadow-sm ring-1 ring-slate-200 ${isDragging ? 'opacity-40' : ''}`}
    >
      <button type="button" onClick={() => onCardOpen(card)} className="block w-full text-left text-sm font-medium text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
        {card.title}
      </button>
      <div className="mt-2 flex flex-wrap gap-1">
        {card.label && <BaseBadge color="amber">{card.label}</BaseBadge>}
        {card.due_date && <BaseBadge color="gray">Due {card.due_date}</BaseBadge>}
        {card.completed_at && <BaseBadge color="green">Done</BaseBadge>}
      </div>
    </article>
  );
}

export default CardItem;
