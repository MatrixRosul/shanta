import { motion, type HTMLMotionProps } from 'motion/react'
import type { ReactNode } from 'react'

type Variant = 'primary' | 'ghost' | 'soft' | 'danger'

const styles: Record<Variant, string> = {
  primary:
    'text-accent-fg font-extrabold bg-[linear-gradient(180deg,var(--color-accent-hi)_0%,var(--color-accent)_55%,var(--color-accent-lo)_100%)] shadow-[0_1px_0_color-mix(in_srgb,var(--color-haze)_45%,transparent)_inset,0_14px_30px_-14px_var(--color-accent)] disabled:opacity-40 disabled:saturate-50',
  soft: 'text-fg font-bold bg-chip border border-line/10 hover:bg-haze/[0.16] disabled:opacity-40',
  ghost: 'text-fg/80 font-bold hover:text-fg hover:bg-haze/[0.07] disabled:opacity-40',
  danger: 'text-loss font-bold bg-loss/12 border border-loss/25 hover:bg-loss/20',
}

interface Props extends Omit<HTMLMotionProps<'button'>, 'children'> {
  variant?: Variant
  size?: 'md' | 'lg' | 'sm' | 'icon'
  children?: ReactNode
}

const sizes = {
  sm: 'h-9 px-3 text-sm rounded-xl gap-1.5',
  md: 'h-11 px-4 text-[15px] rounded-btn gap-2',
  lg: 'h-14 px-6 text-base rounded-btn gap-2.5',
  icon: 'h-11 w-11 rounded-full',
}

export function Button({ variant = 'soft', size = 'md', className = '', children, ...rest }: Props) {
  return (
    <motion.button
      whileTap={rest.disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 600, damping: 30 }}
      className={`relative inline-flex select-none items-center justify-center whitespace-nowrap transition-colors ${sizes[size]} ${styles[variant]} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  )
}
