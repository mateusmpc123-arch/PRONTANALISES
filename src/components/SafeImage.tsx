import React from 'react';
import { ShieldCheck } from 'lucide-react';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallbackTitle?: string;
}

export function SafeImage({ fallbackTitle, className = '', alt = '', ...props }: SafeImageProps) {
  const [failed, setFailed] = React.useState(false);

  if (failed || !props.src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F2F7F5] text-[#26256C] border border-slate-200 ${className}`}
        role="img"
        aria-label={alt || fallbackTitle || 'Imagem institucional Prontanálises'}
      >
        <ShieldCheck className="w-8 h-8 opacity-60 mb-1" />
        {fallbackTitle ? (
          <span className="text-xs font-medium text-center px-3 text-[#0C171A]/70">{fallbackTitle}</span>
        ) : null}
      </div>
    );
  }

  return (
    <img
      {...props}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
