import { Loader2, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

/**
 * One button for the whole app, per the design-system skill's button spec:
 * variants (primary / secondary / dark / ghost), sizes sm 32px / md 40px / lg 48px,
 * and every state: hover (darker), active (pressed: the lip disappears and the face
 * drops 3px), focus-visible ring, disabled, loading.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'dark' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-coral text-ink shadow-lip-coral hover:bg-coral-light active:bg-coral-dark',
  secondary: 'bg-white text-ink shadow-lip-white ring-1 ring-inset ring-cloud-200 hover:bg-cloud active:bg-cloud-100',
  dark: 'bg-ink text-white shadow-lip-ink hover:bg-ink-hover active:bg-ink-press',
  ghost: 'bg-transparent text-ink-muted hover:bg-cloud-100 hover:text-ink active:bg-cloud-200',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-sm',
  md: 'h-10 gap-2 px-4 text-sm',
  lg: 'h-12 gap-2 px-6 text-base',
};

const ICON: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

/** Tactile press: lip variants drop 3px and lose their lip while held. */
const PRESS = 'active:translate-y-[3px] active:shadow-lip-none';

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') {
  return [
    'inline-flex select-none items-center justify-center rounded-xl font-display font-semibold',
    'transition-[background-color,transform,box-shadow] duration-100 ease-out',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark focus-visible:ring-offset-2 focus-visible:ring-offset-cloud',
    'disabled:pointer-events-none disabled:opacity-50',
    VARIANTS[variant],
    SIZES[size],
    variant === 'ghost' ? '' : PRESS,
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
      {loading ? <Loader2 size={px} className="animate-spin" aria-hidden /> : Icon && <Icon size={px} strokeWidth={2.25} aria-hidden />}
      {sublabel ? (
        <span className="flex flex-col items-start leading-tight">
          <span>{children}</span>
          <span className="text-xs font-medium opacity-75">{sublabel}</span>
        </span>
      ) : (
        children
      )}
      {Trailing && <Trailing size={px} strokeWidth={2.25} aria-hidden />}
    </button>
  );
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

/** Segmented control: a track with one raised, selected segment. */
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
    <div role="radiogroup" aria-label={label} className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-cloud-100 p-1">
      {options.map((o) => {
        const active = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg font-display font-semibold transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral-dark ${
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-sm'
            } ${active ? 'bg-white text-ink shadow-lip-white' : 'text-ink-muted hover:text-ink'}`}
          >
            {Icon && <Icon size={size === 'sm' ? 14 : 16} strokeWidth={2.25} className={active ? 'text-coral-dark' : ''} aria-hidden />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
