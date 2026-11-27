'use client';

import { useEffect, useId, type ReactNode } from 'react';

interface BaseModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}

function BaseModal({ title, onClose, children, testId }: BaseModalProps) {
  const titleId = useId();

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className="max-h-[90vh] w-full overflow-y-auto rounded-xl bg-white p-4 shadow-xl sm:max-w-lg sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold text-slate-800">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default BaseModal;
