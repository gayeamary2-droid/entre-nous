import React, { useState } from 'react';
import { AlertCircle, Info, User } from 'lucide-react';
import { isSafeMediaUrl } from '../../services/mediaHelpers';

export const BrandLogo: React.FC<{ size?: 'sm' | 'md' | 'lg' }> = ({ size = 'md' }) => {
  const iconSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const textSize =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl sm:text-3xl' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <svg
        viewBox="0 0 40 40"
        className={`${iconSize} shrink-0`}
        fill="none"
        aria-hidden="true"
      >
        <circle cx="15" cy="20" r="10.5" fill="#E86452" fillOpacity="0.92" />
        <circle cx="25" cy="20" r="10.5" fill="#4A1C33" fillOpacity="0.88" />
        <path
          d="M20 12.2 C22.4 14.5, 22.4 25.5, 20 27.8 C17.6 25.5, 17.6 14.5, 20 12.2 Z"
          fill="#FDF8F5"
        />
      </svg>
      <span className={`font-display font-semibold tracking-tight text-[#26141F] ${textSize}`}>
        Entre Nous
      </span>
    </div>
  );
};

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
}) => {
  const [failed, setFailed] = useState(false);
  const safe = isSafeMediaUrl(src, true);

  if (!safe || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#FDECE9] to-[#F1E2E8] text-[#4A1C33] p-4 ${className}`}
        role="img"
        aria-label={alt}
      >
        <User className="w-10 h-10 opacity-60 mb-2" />
        {fallbackLabel && (
          <span className="text-sm font-medium text-center text-[#4A1C33]/80">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export const ErrorAlert: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="rounded-2xl border border-[#C93B2B]/25 bg-[#FDECE9] px-4 py-3 text-sm text-[#7D1F16] flex items-start gap-3"
  >
    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-[#C93B2B]" />
    <div className="flex-1 space-y-2">
      <p className="leading-relaxed">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="text-xs font-semibold underline underline-offset-2 text-[#7D1F16] hover:text-[#4A1C33] min-h-[36px] inline-flex items-center"
        >
          Réessayer
        </button>
      )}
    </div>
  </div>
);

export const HonestyNotice: React.FC<{
  title: string;
  children: React.ReactNode;
}> = ({ title, children }) => (
  <div className="rounded-2xl border border-[#EADFD9] bg-[#F7EFEA] px-4 py-3 text-xs sm:text-sm text-[#4A1C33] flex items-start gap-3">
    <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#E86452]" />
    <div className="leading-relaxed">
      <p className="font-semibold text-[#26141F]">{title}</p>
      <div className="text-[#6E5361] mt-0.5">{children}</div>
    </div>
  </div>
);
