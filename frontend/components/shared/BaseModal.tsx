'use client';

import { useEffect, useId, type ReactNode } from 'react';

import { CloseIcon } from '@/components/shared/Icons';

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
    <div className="fixed inset-0 z-[400] flex items-center justify-center bg-board/60 p-3 sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid={testId}
        className="stock max-h-[90dvh] w-full overflow-y-auto p-4 sm:max-w-xl sm:p-6"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl text-print">{title}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="icon-btn -mr-2 -mt-2 shrink-0">
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default BaseModal;
