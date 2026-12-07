import React from 'react';
import SvgIcon, { SvgIconProps } from '@mui/material/SvgIcon';

export type BudgetNestWebVariant = 'duotone' | 'outlined' | 'filled';

export interface BudgetNestMuiIconProps extends Omit<SvgIconProps, 'variant'> {
  variant?: BudgetNestWebVariant;
}

/**
 * Native Material UI (MUI) SvgIcon wrapper for BudgetNest.
 * Supports all standard MUI props: `fontSize`, `color`, `sx`, etc.
 */
export function BudgetNestMuiIcon({
  variant = 'duotone',
  ...props
}: BudgetNestMuiIconProps) {
  if (variant === 'filled') {
    return (
      <SvgIcon viewBox="0 0 24 24" {...props}>
        <path d="M18 4C14.69 4 12 6.69 12 10V12H14C17.31 12 20 9.31 20 6V4H18Z" />
        <path d="M7 6H5V7C5 9.76 7.24 12 10 12H12V11C12 8.24 9.76 6 7 6Z" />
        <path d="M11 10H13V16H11V10Z" />
        <path d="M4 14C4 18.42 7.58 21 12 21C16.42 21 20 18.42 20 14H18C18 17.15 15.45 19 12 19C8.55 19 6 17.15 6 14H4Z" />
        <path
          d="M7.5 15.5C8.8 17.2 10.3 18 12 18C13.7 18 15.2 17.2 16.5 15.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </SvgIcon>
    );
  }

  return (
    <SvgIcon viewBox="0 0 24 24" {...props}>
      <path
        d="M12 10C12 6.68629 14.6863 4 18 4H20V6C20 9.31371 17.3137 12 14 12H12V10Z"
        fill={variant === 'duotone' ? '#789B82' : 'none'}
        fillOpacity={variant === 'duotone' ? 0.35 : 0}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 11C12 8.23858 9.76142 6 7 6H5V7C5 9.76142 7.23858 12 10 12H12V11Z"
        fill={variant === 'duotone' ? '#789B82' : 'none'}
        fillOpacity={variant === 'duotone' ? 0.35 : 0}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 10V15.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M4 14C4 18.4183 7.58172 21 12 21C16.4183 21 20 18.4183 20 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.5 15.2C8.8 16.9 10.3 17.7 12 17.7C13.7 17.7 15.2 16.9 16.5 15.2"
        fill="none"
        stroke={variant === 'duotone' ? '#789B82' : 'currentColor'}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </SvgIcon>
  );
}
