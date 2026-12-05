import React, { useEffect, useState } from 'react';
import { extractDomain } from '../utils/urlAndBookmarks';

interface SiteFaviconProps {
  title: string;
  url: string;
  iconUrl?: string;
  sizeClass?: string;
  textClass?: string;
  roundedClass?: string;
}

export const SiteFavicon: React.FC<SiteFaviconProps> = ({
  title,
  url,
  iconUrl,
  sizeClass = 'w-5 h-5',
  textClass = 'text-[11px]',
  roundedClass = 'rounded-md',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl, url]);

  const validSrc = iconUrl && (iconUrl.startsWith('https://') || iconUrl.startsWith('http://'))
    ? iconUrl
    : '';

  if (validSrc && !failed) {
    return (
      <img
        src={validSrc}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className={`${sizeClass} ${roundedClass} object-contain shrink-0`}
      />
    );
  }

  const domain = extractDomain(url);
  const letter = (title.trim()[0] || domain[0] || '?').toUpperCase();

  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} ${roundedClass} ${textClass} shrink-0 inline-flex items-center justify-center font-semibold bg-white/[0.08] text-zinc-300 border border-white/[0.08] select-none`}
    >
      {letter}
    </span>
  );
};
