import * as React from 'react';
import { CheckIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CheckboxProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onChange'> {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
}

export const Checkbox = React.forwardRef<HTMLButtonElement, CheckboxProps>(
  ({ checked = false, onCheckedChange, disabled, className, ...props }, ref) => (
    <button
      ref={ref}
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      data-slot="checkbox"
      data-state={checked ? 'checked' : 'unchecked'}
      onClick={() => !disabled && onCheckedChange?.(!checked)}
      className={cn(
        'border-input focus-visible:border-ring focus-visible:ring-ring/50 inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border shadow-xs transition-all outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50',
        checked
          ? 'border-brand bg-brand text-brand-foreground'
          : 'bg-background dark:bg-input/30 hover:border-foreground/40',
        className
      )}
      {...props}
    >
      {checked && <CheckIcon className="size-3 stroke-[2.75]" />}
    </button>
  )
);
Checkbox.displayName = 'Checkbox';
