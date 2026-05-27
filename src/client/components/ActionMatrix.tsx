type Action = 'keep' | 'filter' | 'flag';

type Props = {
  onAction: (action: Action) => void;
  onOpen: () => void;
  disabled: boolean;
};

export function ActionMatrix({ onAction, onOpen, disabled }: Props) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      <Button
        label="✓ Keep"
        title="Mark as not-a-problem"
        onClick={() => onAction('keep')}
        disabled={disabled}
        className="bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white"
      />
      <Button
        label="✕ Remove"
        title="Remove the comment and log an audit note"
        onClick={() => onAction('filter')}
        disabled={disabled}
        className="bg-rose-600 hover:bg-rose-700 active:bg-rose-800 text-white"
      />
      <Button
        label="⚑ Flag"
        title="Keep the comment but write a SPAM_WARNING mod note"
        onClick={() => onAction('flag')}
        disabled={disabled}
        className="bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white"
      />
      <Button
        label="↗ Open"
        title="Open this comment on Reddit"
        onClick={onOpen}
        disabled={disabled}
        className="bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-900 dark:text-zinc-100"
      />
    </div>
  );
}

function Button({
  label,
  onClick,
  disabled,
  className,
  title,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  className: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? ''}
      className={`rounded-md px-3 py-1.5 text-sm font-medium transition disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
    >
      {label}
    </button>
  );
}
