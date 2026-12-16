export function Switch({ on, labelledBy, onClick, disabled }: { on: boolean; labelledBy: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-labelledby={labelledBy} onClick={onClick} disabled={disabled}
      className={`relative inline-flex h-7 w-12 flex-shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vsb-400 focus-visible:ring-offset-2 focus-visible:ring-offset-ink disabled:opacity-60 ${on ? 'bg-vsb-600' : 'bg-ink-500'}`}>
      <span className={`inline-block h-5 w-5 rounded-full bg-chalk transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  );
}
