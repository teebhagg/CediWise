import { GlassView } from '@/components/GlassView';
import { radius, smoothCorners } from '@/constants/radius';
import { Card as HeroCard } from 'heroui-native';
import { ReactNode } from 'react';
import { ViewProps } from 'react-native';
import { twMerge } from 'tailwind-merge';

/** Meaning of the card, expressed as its fill and hairline. */
const toneClass = {
  default: 'bg-[rgba(18,22,33,0.9)] border-white/5',
  accent: 'bg-emerald-500/10 border-emerald-500/20',
  info: 'bg-sky-500/10 border-sky-500/25',
  warning: 'bg-amber-500/10 border-amber-500/25',
  danger: 'bg-red-500/10 border-red-500/30',
} as const;

/** The only paddings a card may use. */
const paddingClass = {
  /** Cards that stand alone in a screen. */
  md: 'p-5',
  /** Rows, tiles and inline notices. */
  sm: 'p-4',
  /** Content that runs edge to edge (tables, swipe rows, media). */
  none: 'p-0',
} as const;

export type CardTone = keyof typeof toneClass;
export type CardPadding = keyof typeof paddingClass;

export type CardProps = ViewProps & {
  children: ReactNode;
  className?: string;
  tone?: CardTone;
  padding?: CardPadding;
  blurred?: boolean;
};

const cardRadius = { borderRadius: radius.card, ...smoothCorners };

/**
 * The single card surface for the app, built on HeroNative `Card`.
 * Pick a `tone` and `padding`; use `className`/`style` for layout only.
 * For a tappable card, wrap it in a `Pressable`.
 */
export function Card({
  children,
  style,
  className,
  tone = 'default',
  padding = 'md',
  blurred = false,
  ...rest
}: CardProps) {
  const content = (
    <HeroCard
      variant="tertiary"
      {...rest}
      className={twMerge('border', toneClass[tone], paddingClass[padding], className)}
      style={[cardRadius, style]}
    >
      {children}
    </HeroCard>
  );

  if (!blurred) {
    return content;
  }

  return (
    <GlassView intensity={30} tint="dark" className="overflow-hidden" style={cardRadius}>
      {content}
    </GlassView>
  );
}
