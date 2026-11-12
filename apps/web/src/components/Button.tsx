import { Loader2, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

/**
 * One button for the whole app: variants (primary / secondary / dark / ghost), sizes
 * sm 32px / md 40px / lg 48px, and every state: hover, pressed, focus-visible ring,
 * disabled, loading. Flat fills; coral is reserved for the main action (catching).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'dark' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-coral text-ink hover:bg-coral-dark active:bg-coral-dark',
  secondary: 'bg-white text-ink ring-1 ring-inset ring-cloud-300 hover:bg-cloud-100 active:bg-cloud-200',
  dark: 'bg-ink text-white hover:bg-ink-hover active:bg-ink-press',
  ghost: 'bg-transparent text-ink-muted hover:bg-cloud-100 hover:text-ink active:bg-cloud-200',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-sm',
  md: 'h-10 gap-2 px-4 text-[15px]',
  lg: 'h-12 gap-2 px-6 text-[17px]',
};

const ICON: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') {
  return [
    'inline-flex select-none items-center justify-center rounded-lg font-display font-semibold',
    'transition-colors duration-100 ease-out',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark focus-visible:ring-offset-2 focus-visible:ring-offset-cloud',
    'disabled:pointer-events-none disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    extra,
  ].join(' ');
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  trailingIcon?: LucideIcon;
  loading?: boolean;
  /** Small secondary line under the label (e.g. "10 XP, 1 lock"). */
  sublabel?: ReactNode;
  block?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = 'primary',
  size = 'md',
  icon: Icon,
  trailingIcon: Trailing,
  loading = false,
  sublabel,
  block = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  const px = ICON[size];
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, `${block ? 'w-full' : ''} ${sublabel ? '!h-auto py-1.5' : ''} ${className}`)}
      {...rest}
    >
      {loading ? <Loader2 size={px} className="animate-spin" aria-hidden /> : Icon && <Icon size={px} strokeWidth={2} aria-hidden />}
      {sublabel ? (
        <span className="flex flex-col items-start leading-tight">
          <span>{children}</span>
          <span className="font-sans text-xs font-medium opacity-80">{sublabel}</span>
        </span>
      ) : (
        children
      )}
      {Trailing && <Trailing size={px} strokeWidth={2} aria-hidden />}
    </button>
  );
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

/**
 * Pick one of a few options. Same look as the main navigation everywhere: plain labels,
 * the selected one in ink with a short rule under it.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`inline-flex max-w-full overflow-x-auto no-scrollbar ${size === 'sm' ? 'gap-4' : 'gap-5'}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative shrink-0 whitespace-nowrap rounded-sm font-medium transition-colors duration-100 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark ${
              size === 'sm' ? 'pb-1 text-sm' : 'pb-1.5 text-[15px]'
            } ${active ? 'text-ink after:bg-ink' : 'text-ink-muted after:bg-transparent hover:text-ink'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
