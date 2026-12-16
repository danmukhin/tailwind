import { Loader2, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';

/**
 * One button for the whole app, styled as flight-deck keys (decided 2026-12-02): square corners,
 * mono capitals, a thin ink outline. Variants primary (jade, the main action) / secondary
 * (outlined) / dark (filled ink) / ghost; sizes sm 32px / md 40px / lg 48px, and every state:
 * hover, pressed, focus-visible ring, disabled, loading.
 */
export type ButtonVariant = 'primary' | 'secondary' | 'dark' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-jade text-on-jade hover:bg-jade-dark active:bg-jade-dark',
  secondary: 'bg-paper text-ink ring-1 ring-inset ring-ink hover:bg-cloud-100 active:bg-cloud-200',
  // In the dark theme a mid-grey key with white text: a white one glared on the graphite page, a dark one
  // hardly stood out (the user, 2026-12-16: "dark mode needs more contrast in the buttons").
  dark: 'bg-ink text-paper hover:bg-ink-hover active:bg-ink-press dark:bg-[#5B5F6B] dark:text-white dark:hover:bg-[#686C79] dark:active:bg-[#4F535E]',
  ghost: 'bg-transparent text-ink-muted hover:bg-cloud-100 hover:text-ink active:bg-cloud-200',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-xs',
  md: 'h-10 gap-2 px-4 text-xs',
  lg: 'h-12 gap-2 px-6 text-sm',
};

const ICON: Record<ButtonSize, number> = { sm: 16, md: 18, lg: 20 };

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = '') {
  return [
    'inline-flex select-none items-center justify-center rounded-[3px] font-mono uppercase tracking-[0.04em]',
    // Pressed: a quick dip as well as the colour, so a tap reads instantly on a phone.
    'transition-[color,background-color,box-shadow,transform] duration-100 ease-out active:scale-[0.97]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-cloud',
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
          <span className="font-sans text-xs font-medium normal-case tracking-normal opacity-80">{sublabel}</span>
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
 * Pick one of a few options: one joined bar of keys in an ink outline, the selected one filled ink.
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
    // Phones: the full width, tabs sharing it, so every one is in view (a hidden-scrollbar row cut
    // the last tabs off, 2026-12-13). Wider screens: as wide as the labels.
    <div role="radiogroup" aria-label={label} className="flex w-full max-w-full overflow-x-auto rounded-[3px] ring-1 ring-inset ring-ink no-scrollbar sm:inline-flex sm:w-auto">
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`inline-flex min-w-fit flex-1 select-none items-center justify-center whitespace-nowrap font-mono text-[11px] uppercase tracking-[0.02em] transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-jade sm:flex-none sm:text-xs sm:tracking-[0.04em] ${
              size === 'sm' ? 'h-8 px-1.5 sm:px-3' : 'h-10 px-2 sm:px-4'
            } ${i > 0 ? 'border-l border-ink' : ''} ${active ? 'bg-ink text-paper dark:bg-[#5B5F6B] dark:text-white' : 'bg-paper text-ink hover:bg-cloud-100'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
