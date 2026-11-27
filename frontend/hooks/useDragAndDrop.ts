'use client';

import { useCallback, useRef, useState, type DragEvent } from 'react';

import { useAuth } from '@/context/AuthContext';
import { apiClient } from '@/lib/apiClient';
import type { Card, Column } from '@/lib/types';
import { useErrorHandler } from './useErrorHandler';

const ORDER_STEP = 1024;

/** FLOAT order: midpoint between neighbours, or an end of the list. Always > 0. */
export function computeOrder(cards: Card[], beforeCardId: string | null): number {
  const sorted = [...cards].sort((a, b) => a.order - b.order);
  if (beforeCardId === null) return sorted.length ? sorted[sorted.length - 1].order + ORDER_STEP : ORDER_STEP;
  const index = sorted.findIndex((card) => card.id === beforeCardId);
  if (index === -1) return sorted.length ? sorted[sorted.length - 1].order + ORDER_STEP : ORDER_STEP;
  const next = sorted[index].order;
  const previous = index > 0 ? sorted[index - 1].order : 0;
  return (previous + next) / 2;
}

function moveInState(columns: Column[], cardId: string, toColumnId: string, order: number): Column[] {
  const moving = columns.flatMap((column) => column.cards).find((card) => card.id === cardId);
  if (!moving) return columns;
  return columns.map((column) => {
    const rest = column.cards.filter((card) => card.id !== cardId);
    if (column.id !== toColumnId) return { ...column, cards: rest };
    const moved = { ...moving, column_id: toColumnId, order };
    return { ...column, cards: [...rest, moved].sort((a, b) => a.order - b.order) };
  });
}

interface DragAndDrop {
  columns: Column[];
  setColumns: React.Dispatch<React.SetStateAction<Column[]>>;
  draggingCardId: string | null;
  moveCard: (cardId: string, toColumnId: string, beforeCardId: string | null) => Promise<void>;
  onDragStart: (event: DragEvent, cardId: string) => void;
  onDragEnd: () => void;
  onDragOver: (event: DragEvent) => void;
  onDrop: (event: DragEvent, toColumnId: string, beforeCardId?: string | null) => void;
}

/**
 * Native HTML5 drag and drop. Optimistic: state changes first, PATCH
 * /api/cards/<id>/position confirms, and the previous state is restored on error.
 */
export function useDragAndDrop(initialColumns: Column[]): DragAndDrop {
  const { token } = useAuth();
  const handleError = useErrorHandler();
  const [columns, setColumns] = useState<Column[]>(initialColumns);
  const [draggingCardId, setDraggingCardId] = useState<string | null>(null);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;

  const moveCard = useCallback(async (cardId: string, toColumnId: string, beforeCardId: string | null) => {
    const previous = columnsRef.current; // snapshot for revert
    const target = previous.find((column) => column.id === toColumnId);
    if (!target) return;
    const order = computeOrder(target.cards.filter((card) => card.id !== cardId), beforeCardId === cardId ? null : beforeCardId);
    setColumns(moveInState(previous, cardId, toColumnId, order)); // optimistic update
    try {
      await apiClient(`/api/cards/${cardId}/position`, { method: 'PATCH', token, body: { column_id: toColumnId, order } });
    } catch (error) {
      setColumns(previous); // revert to the original position
      handleError(error);
    }
  }, [token, handleError]);

  const onDragStart = useCallback((event: DragEvent, cardId: string) => {
    event.dataTransfer.setData('text/plain', cardId);
    event.dataTransfer.effectAllowed = 'move';
    setDraggingCardId(cardId);
  }, []);

  const onDragEnd = useCallback(() => setDraggingCardId(null), []);
  const onDragOver = useCallback((event: DragEvent) => event.preventDefault(), []);

  const onDrop = useCallback((event: DragEvent, toColumnId: string, beforeCardId: string | null = null) => {
    event.preventDefault();
    event.stopPropagation();
    const cardId = event.dataTransfer.getData('text/plain') || draggingCardId;
    setDraggingCardId(null);
    if (cardId) void moveCard(cardId, toColumnId, beforeCardId);
  }, [draggingCardId, moveCard]);

  return { columns, setColumns, draggingCardId, moveCard, onDragStart, onDragEnd, onDragOver, onDrop };
}
