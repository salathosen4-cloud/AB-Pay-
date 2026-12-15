import React from 'react';

interface ABBrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  inverted?: boolean;
}

export const ABBrandMark: React.FC<ABBrandMarkProps> = ({
  size = 'md',
  inverted = false,
}) => {
  const dims =
    size === 'lg'
      ? 'w-12 h-12 rounded-2xl text-xl'
      : size === 'sm'
      ? 'w-8 h-8 rounded-lg text-xs'
      : 'w-9 h-9 rounded-xl text-sm';

  return (
    <div
      className={`${dims} relative inline-flex items-center justify-center font-display font-extrabold tracking-tight select-none shrink-0 ${
        inverted
          ? 'bg-white text-rose-600 shadow-sm'
          : 'bg-rose-600 text-white shadow-sm shadow-rose-600/20'
      }`}
      aria-hidden="true"
    >
      <span>AB</span>
    </div>
  );
};
