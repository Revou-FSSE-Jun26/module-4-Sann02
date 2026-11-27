'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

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
      <input
        id="card-search"
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search cards…"
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
      />
      <details className="mt-1 text-xs text-slate-600">
        <summary className="cursor-pointer">Filters</summary>
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-md bg-white p-2 shadow ring-1 ring-slate-200">
          <label className="col-span-2 flex items-center gap-2">
            <input type="checkbox" checked={onlyMine} onChange={(event) => setOnlyMine(event.target.checked)} /> Assigned to me
          </label>
          <label className="col-span-2">Label
            <input value={label} onChange={(event) => setLabel(event.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" />
          </label>
          <label>Due from
            <input type="date" value={dueFrom} onChange={(event) => setDueFrom(event.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" />
          </label>
          <label>Due to
            <input type="date" value={dueTo} onChange={(event) => setDueTo(event.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1" />
          </label>
        </div>
      </details>
      {hasSearched && (
        <ul data-testid="search-results" className="absolute left-0 right-0 z-40 mt-1 max-h-72 overflow-y-auto rounded-md bg-white shadow-lg ring-1 ring-slate-200">
          {results.length === 0 && <li className="p-3 text-sm text-slate-500">No cards found</li>}
          {results.map((card) => (
            <li key={card.id}>
              <Link href={`/boards/${card.board_id}`} className="block px-3 py-2 text-sm hover:bg-slate-50">
                <span className="font-medium text-slate-800">{card.title}</span>
                <span className="block text-xs text-slate-500">{card.board_name} · {card.column_name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default SearchBar;
