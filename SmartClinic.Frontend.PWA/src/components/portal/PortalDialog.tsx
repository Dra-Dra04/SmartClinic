import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function PortalDialog({title, closeLabel, onClose, children}: {
  title: string; closeLabel: string; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.documentElement.style.overflow;
    dialog.showModal();
    document.documentElement.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.documentElement.style.overflow = previous;
    };
  }, []);

  return <dialog ref={ref} aria-label={title} onCancel={onClose}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    className="m-auto w-[calc(100%_-_2rem)] max-w-2xl overflow-hidden rounded-2xl border-0 bg-white p-0 text-left text-slate-900 shadow-2xl backdrop:bg-slate-900/60">
    <div className="flex max-h-[85dvh] flex-col">
      <header className="flex shrink-0 items-start justify-between gap-4 px-5 pt-5 pb-4 sm:px-6 sm:pt-6">
        <h3 className="text-xl font-bold break-words">{title}</h3>
        <button type="button" aria-label={closeLabel} onClick={onClose} className="shrink-0 rounded-full bg-slate-100 p-2 hover:bg-slate-200"><X className="size-4" /></button>
      </header>
      <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-6 sm:px-6">{children}</div>
    </div>
  </dialog>;
}
