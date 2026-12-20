import { cn } from '@/utils/cn';
import React from 'react';

import { filledIconMap, iconMap } from './icon-map';
import { IconProps } from './types';
import { iconVariants } from './variants';

/**
 * A customizable icon component that renders react-icons with consistent styling.
 *
 * @component
 * @param {Object} props - The component props
 * @param {string | React.ComponentType} props.icon - The icon name (string) or react-icons component to render
 * @param {'xs' | 'sm' | 'md' | 'lg' | 'xl'} [props.size='md'] - The size of the icon
 * @param {'primary' | 'accent' | 'black' | 'white' | 'success' | 'warning' | 'neutral' | 'error' | 'inherit'} [props.color='inherit'] - The color of the icon
 * @param {boolean} [props.filled=false] - Use the filled variant of a named icon when it has one (`filledIconMap`)
 * @param {string} [props.className] - Additional CSS classes
 *
 * @returns {JSX.Element} The icon component
 *
 * @example
 * // Using icon name
 * <Icon icon="profile" size="lg" color="primary" />
 *
 * @example
 * // Using a component from the map (features cannot import icon packages)
 * import { iconMap } from './icon-map';
 * <Icon icon={iconMap.profile} size="sm" color="neutral" />
 */
export const Icon = React.forwardRef<SVGSVGElement, IconProps>(
  ({ icon, size, color, filled = false, className, ...props }, ref) => {
    const IconComponent =
      typeof icon === 'string'
        ? ((filled ? filledIconMap[icon] : undefined) ?? iconMap[icon])
        : icon;

    if (!IconComponent) {
      console.warn(`Icon "${icon}" not found in icon map`);
      return null;
    }

    return (
      <IconComponent
        ref={ref}
        className={cn(iconVariants({ size, color }), className)}
        {...props}
      />
    );
  },
);

Icon.displayName = 'Icon';
