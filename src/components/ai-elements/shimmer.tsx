import React from 'react';
import { cn } from '@/lib/utils';

interface ShimmerProps extends React.HTMLAttributes<HTMLSpanElement> {
  children: React.ReactNode;
  as?: 'span' | 'p' | 'div';
}

export const Shimmer: React.FC<ShimmerProps> = ({
  children,
  className,
  as: Comp = 'span',
  ...props
}) => (
  <Comp
    data-slot="ai-shimmer"
    className={cn('ai-shimmer inline-block font-medium', className)}
    {...props}
  >
    {children}
  </Comp>
);
