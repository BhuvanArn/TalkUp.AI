import { IconName } from './icon-map';

export type IconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type IconColor =
  | 'primary'
  | 'accent'
  | 'black'
  | 'white'
  | 'success'
  | 'warning'
  | 'neutral'
  | 'error'
  | 'inherit';

export interface IconProps extends React.SVGAttributes<SVGElement> {
  icon: IconName | React.ComponentType<React.SVGProps<SVGSVGElement>>;
  size?: IconSize;
  color?: IconColor;
  /** Use the filled variant of a named icon, when `filledIconMap` has one. */
  filled?: boolean;
  className?: string;
}
