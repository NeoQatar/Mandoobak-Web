"use client";

import React from 'react';
import * as icons from 'lucide-react';

type IconName = keyof typeof icons;

interface DynamicIconProps extends React.HTMLAttributes<SVGElement> {
  iconName: string;
}

export const DynamicIcon = ({ iconName, ...props }: DynamicIconProps) => {
  const candidate = icons[iconName as IconName];
  const LucideIcon = candidate && typeof candidate === 'object' && '$$typeof' in candidate
    ? candidate as unknown as icons.LucideIcon
    : undefined;

  if (!LucideIcon) {
    return <icons.HelpCircle {...props} />; // Fallback icon
  }

  return <LucideIcon {...props} />;
};
