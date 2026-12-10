import React from 'react';
import clsx from 'clsx';

interface SkeletonLoaderProps extends React.HTMLAttributes<HTMLDivElement> {
  count?: number;
  variant?: 'card' | 'line' | 'circle' | 'text';
  height?: string;
  width?: string;
}

export const SkeletonLoader = React.forwardRef<HTMLDivElement, SkeletonLoaderProps>(
  ({ count = 1, variant = 'card', height = 'h-12', width = 'w-full', className, ...props }, ref) => {
    const skeletons = Array.from({ length: count });

    const variantStyles = {
      card: `${height} ${width} rounded-2xl`,
      line: `${height} ${width} rounded-xl`,
      circle: 'h-12 w-12 rounded-full',
      text: `${height} ${width} rounded-md`,
    };

    return (
      <div ref={ref} className={clsx('space-y-3', className)} {...props}>
        {skeletons.map((_, i) => (
          <div
            key={i}
            className={clsx(
              'animate-shimmer bg-surface',
              variantStyles[variant]
            )}
          />
        ))}
      </div>
    );
  }
);

SkeletonLoader.displayName = 'SkeletonLoader';
