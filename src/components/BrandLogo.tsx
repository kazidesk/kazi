import React from 'react';

interface BrandLogoProps {
  className?: string;
  size?: number;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ className = '', size = 28 }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    width={size}
    height={size}
    fill="none"
    aria-hidden="true"
    className={`shrink-0 rounded-md shadow-xs ${className}`}
  >
    <rect width="512" height="512" rx="112" fill="#0F172A" />
    <rect x="56" y="56" width="400" height="400" rx="84" fill="#1E293B" />
    <path
      d="M168 148H220V244L308 148H370L270 256L374 364H308L220 268V364H168V148Z"
      fill="#F8FAFC"
    />
    <rect x="168" y="388" width="204" height="20" rx="10" fill="#3B82F6" />
  </svg>
);
