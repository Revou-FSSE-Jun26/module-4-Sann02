'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { SearchIcon } from '@/components/shared/Icons';
import { useAuth } from '@/context/AuthContext';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useErrorHandler } from '@/hooks/useErrorHandler';
import { apiClient } from '@/lib/apiClient';
import type { CardSearchResult } from '@/lib/types';

function SearchBar() {
  const { token } = useAuth();
  const handleError = useErrorHandler();
  const [query, setQuery] = useState('');
  const [label, setLabel] = useState('');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const [results, setResults] = useState<CardSearchResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const debouncedQuery = useDebouncedValue(query.trim(), 300);
  const debouncedLabel = useDebouncedValue(label.trim(), 300);

  useEffect(() => {
    const isEmpty = !debouncedQuery && !debouncedLabel && !dueFrom && !dueTo && !onlyMine;
    if (!token || isEmpty) {
      setResults([]);
      setHasSearched(false);
      return undefined;
    }
    const controller = new AbortController();
    apiClient<CardSearchResult[]>('/api/cards', {
      token,
      signal: controller.signal,
      params: { search: debouncedQuery, label: debouncedLabel, due_from: dueFrom, due_to: dueTo, assignee: onlyMine ? 'me' : undefined },
    })
      .then((cards) => {
        setResults(cards);
        setHasSearched(true);
      })
      .catch((error) => {
        if ((error as Error).name !== 'AbortError') handleError(error);
      });
    return () => controller.abort();
  }, [token, debouncedQuery, debouncedLabel, dueFrom, dueTo, onlyMine, handleError]);

  return (
    <div className="relative w-full sm:max-w-sm">
      <label htmlFor="card-search" className="sr-only">Search cards</label>
      <SearchIcon className="pointer-events-none absolute left-3 top-3 text-muted" width={18} height={18} />
      <input
        id="card-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search cards…"
        className="field field-search"
      />
      <details className="absolute right-1 top-1 z-[200] text-sm">
        <summary className="flex min-h-8 cursor-pointer list-none items-center rounded-input px-2 text-ink-2 hover:bg-paper-2 [&::-webkit-details-marker]:hidden">Filters</summary>
        <div className="stock absolute right-0 top-full mt-2 grid w-72 max-w-[85vw] grid-cols-2 gap-3 p-4">
          <label className="col-span-2 flex items-center gap-2 text-ink-2">
            <input type="checkbox" checked={onlyMine} onChange={(event) => setOnlyMine(event.target.checked)} className="size-4 accent-board" /> Assigned to me
          </label>
          <label className="field-label col-span-2">Label
            <input value={label} onChange={(event) => setLabel(event.target.value)} className="field mt-1" />
          </label>
          <label className="field-label">Due from
            <input type="date" value={dueFrom} onChange={(event) => setDueFrom(event.target.value)} className="field mt-1" />
          </label>
          <label className="field-label">Due to
            <input type="date" value={dueTo} onChange={(event) => setDueTo(event.target.value)} className="field mt-1" />
          </label>
        </div>
      </details>
      {hasSearched && (
        <ul data-testid="search-results" className="stock absolute left-0 right-0 z-[100] mt-2 max-h-72 divide-y divide-rule overflow-y-auto">
          {results.length === 0 && <li className="p-3 text-sm text-muted">No cards found</li>}
          {results.map((card) => (
            <li key={card.id}>
              <Link href={`/boards/${card.board_id}`} className="block px-3 py-2 text-sm hover:bg-paper-2">
                <span className="block font-medium text-print">{card.title}</span>
                <span className="block text-xs text-muted">{card.board_name}, {card.column_name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default SearchBar;