import React from 'react';

export type BrandKey =
  | 'whatsapp'
  | 'meta'
  | 'instagram'
  | 'facebook'
  | 'threads'
  | 'telegram'
  | 'discord'
  | 'github'
  | 'mercadopago'
  | 'pix'
  | 'apple'
  | 'google'
  | 'paypal'
  | 'stripe'
  | 'asaas'
  | '21st'
  | 'rust';

export function BrandMark({
  brand,
  name,
  size = 20,
  className = '',
}: {
  brand?: BrandKey | string;
  name?: BrandKey | string;
  size?: number;
  className?: string;
}) {
  const key = brand ?? name ?? 'rust';
  const common = { width: size, height: size, viewBox: '0 0 24 24', className, 'aria-hidden': true as const };

  switch (key) {
    case 'whatsapp':
      return (
        <svg {...common} fill="none">
          <circle cx="12" cy="12" r="11" fill="#25D366" />
          <path
            d="M16.9 14.3c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.6.1-.2.2-.6.8-.8.9-.1.2-.3.2-.5.1-.3-.1-1.1-.4-2.1-1.3-.8-.7-1.3-1.5-1.5-1.8-.1-.3 0-.4.1-.5.1-.1.3-.3.4-.4.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5-.1-.1-.6-1.3-.8-1.8-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.3.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.8 2.9 4.5 4 .6.3 1.1.4 1.5.5.6.2 1.2.2 1.6.1.5-.1 1.4-.6 1.6-1.1.2-.6.2-1 .1-1.1-.1-.1-.2-.2-.5-.3z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'meta':
      return (
        <svg {...common} fill="none">
          <path
            d="M6.6 17.5c-2.3 0-3.6-1.6-3.6-4.1 0-3 1.7-6.4 4.3-6.4 1.6 0 2.9 1.1 4.7 3.8 1.8-2.7 3.1-3.8 4.7-3.8 2.6 0 4.3 3.4 4.3 6.4 0 2.5-1.3 4.1-3.6 4.1-1.7 0-3-1-4.8-3.7l-.6-.9-.6.9c-1.8 2.7-3.1 3.7-4.8 3.7zm.6-8.4c-1.2 0-2.2 2-2.2 4.3 0 1.4.6 2 1.6 2 1 0 1.9-.9 3.6-3.5l.6-.9-.6-.9c-1.3-1.9-2.1-2-3-2zm9.6 0c-.9 0-1.7.1-3 2l-.6.9.6.9c1.7 2.6 2.6 3.5 3.6 3.5 1 0 1.6-.6 1.6-2 0-2.3-1-4.3-2.2-4.3z"
            fill="#0081FB"
          />
        </svg>
      );
    case 'instagram':
      return (
        <svg {...common} fill="none">
          <defs>
            <linearGradient id="igGrad" x1="2" y1="22" x2="22" y2="2" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#F58529" />
              <stop offset="50%" stopColor="#DD2A7B" />
              <stop offset="100%" stopColor="#515BD4" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igGrad)" />
          <circle cx="12" cy="12" r="4.2" stroke="#FFFFFF" strokeWidth="1.9" />
          <circle cx="17.2" cy="6.8" r="1.15" fill="#FFFFFF" />
        </svg>
      );
    case 'facebook':
      return (
        <svg {...common} fill="none">
          <circle cx="12" cy="12" r="11" fill="#1877F2" />
          <path
            d="M15.2 12.6l.4-2.8h-2.7V8c0-.8.4-1.5 1.6-1.5h1.2V4.1s-1.1-.2-2.2-.2c-2.2 0-3.7 1.4-3.7 3.8v2.1H7.3v2.8h2.5v6.8c.5.1 1 .1 1.6.1s1.1 0 1.6-.1v-6.8h2.2z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'threads':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#111111" stroke="#3F3F46" strokeWidth="1" />
          <path
            d="M15.6 11.4c-.2-.1-.4-.2-.6-.3-.3-2.3-1.6-3.7-3.9-3.7-1.4 0-2.6.6-3.3 1.7l1.3.9c.5-.8 1.2-1.1 2-1.1 1.3 0 2.1.7 2.3 1.9-.7-.2-1.5-.3-2.3-.2-2.2.1-3.6 1.4-3.5 3.1.1 1.6 1.4 2.8 3.2 2.7 1.6-.1 2.7-.8 3.2-2.1.7.4 1.1 1 1.1 1.9 0 1.5-1.3 2.7-3.3 2.7-2.7 0-4.6-2-4.6-5s2-5.1 4.8-5.1c1.7 0 3 .7 3.7 1.7l1.3-.9C17 7.9 15.1 7 12.8 7 8.9 7 6.2 9.8 6.2 13.8c0 4 2.7 6.8 6.4 6.8 3 0 5.1-1.9 5.1-4.6 0-1.9-.9-3.5-2.1-4.6zm-4.5 3.9c-.9 0-1.6-.5-1.6-1.3 0-.9.8-1.4 2-1.4.6 0 1.2.1 1.8.2-.2 1.6-1.1 2.5-2.2 2.5z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'telegram':
      return (
        <svg {...common} fill="none">
          <circle cx="12" cy="12" r="11" fill="#26A5E4" />
          <path
            d="M17.3 7.5L6.2 11.8c-.8.3-.8.8-.1 1l2.8.9 6.6-4.1c.3-.2.6-.1.4.1l-5.3 4.8-.2 3c.3 0 .4-.1.6-.3l1.4-1.4 2.9 2.1c.5.3.9.1 1.1-.5l1.9-8.9c.2-.8-.3-1.2-.9-1z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'discord':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#5865F2" />
          <path
            d="M16.7 8.4a11 11 0 00-2.7-.8l-.4.7a9.7 9.7 0 00-3.2 0l-.4-.7a11 11 0 00-2.7.8C5.6 10.9 5.2 13.3 5.4 15.7c1.1.8 2.2 1.3 3.3 1.7l.7-1.1c-.4-.2-.8-.4-1.1-.6l.3-.2c2 .9 4.3.9 6.3 0l.3.2c-.4.2-.8.4-1.1.6l.7 1.1c1.1-.4 2.2-.9 3.3-1.7.3-2.8-.4-5.2-1.4-7.3zM10 14.2c-.6 0-1.1-.6-1.1-1.3s.5-1.3 1.1-1.3 1.1.6 1.1 1.3-.5 1.3-1.1 1.3zm4 0c-.6 0-1.1-.6-1.1-1.3s.5-1.3 1.1-1.3 1.1.6 1.1 1.3-.5 1.3-1.1 1.3z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'github':
      return (
        <svg {...common} fill="none">
          <circle cx="12" cy="12" r="10.5" fill="#18181B" stroke="#3F3F46" strokeWidth="1" />
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M12 4.5a7.5 7.5 0 00-2.37 14.62c.38.07.52-.16.52-.36v-1.28c-2.1.46-2.54-1.01-2.54-1.01-.34-.87-.84-1.1-.84-1.1-.68-.47.05-.46.05-.46.76.05 1.16.78 1.16.78.67 1.15 1.76.82 2.19.63.07-.49.26-.82.48-1.01-1.68-.19-3.44-.84-3.44-3.73 0-.82.3-1.5.78-2.03-.08-.19-.34-.96.07-2 0 0 .64-.2 2.08.78a7.2 7.2 0 013.78 0c1.44-.98 2.08-.78 2.08-.78.41 1.04.15 1.81.07 2 .49.53.78 1.21.78 2.03 0 2.9-1.76 3.54-3.45 3.73.27.23.51.69.51 1.39v2.06c0 .2.14.43.52.36A7.5 7.5 0 0012 4.5z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'mercadopago':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#009EE3" />
          <path
            d="M6.2 12.2c1.1-1.9 3.1-3 5.8-3s4.7 1.1 5.8 3c-1.1 1.9-3.1 3-5.8 3s-4.7-1.1-5.8-3zm5.8 1.6c1.5 0 2.8-.6 3.6-1.6-.8-1-2.1-1.6-3.6-1.6s-2.8.6-3.6 1.6c.8 1 2.1 1.6 3.6 1.6z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'pix':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#32BCAD" fillOpacity="0.18" stroke="#32BCAD" strokeWidth="1.2" />
          <path
            d="M12 6.2l3.1 3.1-3.1 3.1-3.1-3.1L12 6.2zm-5.8 5.8l2.5-2.5 2.5 2.5-2.5 2.5L6.2 12zm11.6 0l-2.5 2.5-2.5-2.5 2.5-2.5 2.5 2.5zM12 17.8l-3.1-3.1 3.1-3.1 3.1 3.1L12 17.8z"
            fill="#32BCAD"
          />
        </svg>
      );
    case 'apple':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#18181B" stroke="#3F3F46" strokeWidth="1" />
          <path
            d="M14.7 12.5c0-1.6 1.3-2.4 1.4-2.5-.8-1.1-2-1.3-2.4-1.3-1-.1-2 .6-2.5.6-.5 0-1.3-.6-2.2-.6-1.1 0-2.2.7-2.8 1.7-1.2 2.1-.3 5.2.9 6.9.6.8 1.3 1.8 2.2 1.7.9 0 1.2-.6 2.3-.6s1.4.6 2.3.6c1 0 1.6-.8 2.2-1.7.7-1 .9-1.9.9-2-.1 0-2.3-.9-2.3-2.8zM13.1 7.6c.5-.6.8-1.4.7-2.2-.7 0-1.6.5-2.1 1.1-.4.5-.8 1.3-.7 2.1.8.1 1.6-.4 2.1-1z"
            fill="#FFFFFF"
          />
        </svg>
      );
    case 'google':
      return (
        <svg {...common} fill="none">
          <circle cx="12" cy="12" r="10.5" fill="#FFFFFF" />
          <path d="M18.6 12.2c0-.5 0-.9-.1-1.3H12v2.6h3.7c-.2.9-.7 1.6-1.4 2.1v1.7h2.3c1.3-1.2 2-3 2-5.1z" fill="#4285F4" />
          <path d="M12 19c1.9 0 3.4-.6 4.6-1.7l-2.3-1.7c-.6.4-1.4.7-2.3.7-1.8 0-3.3-1.2-3.8-2.8H5.8v1.8C7 17.5 9.3 19 12 19z" fill="#34A853" />
          <path d="M8.2 13.5c-.1-.4-.2-.9-.2-1.5s.1-1.1.2-1.5V8.7H5.8C5.3 9.7 5 10.8 5 12s.3 2.3.8 3.3l2.4-1.8z" fill="#FBBC05" />
          <path d="M12 7.7c1 0 1.9.3 2.6 1l2-2C15.4 5.6 13.8 5 12 5 9.3 5 7 6.5 5.8 8.7l2.4 1.8c.5-1.6 2-2.8 3.8-2.8z" fill="#EA4335" />
        </svg>
      );
    case 'paypal':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#003087" />
          <path
            d="M15.8 7.6c-.4-.6-1.3-1-2.6-1H9.3c-.3 0-.5.2-.6.5L7.1 17c0 .2.1.4.4.4h2.1l.5-3.4-.1.1c.1-.3.3-.5.6-.5h1.2c2.4 0 4.3-1 4.9-3.8.2-.9.1-1.7-.9-2.2z"
            fill="#FFFFFF"
          />
          <path
            d="M16.2 9.9c-.5 2.4-2.2 3.3-4.6 3.3h-1l-.7 4.2c0 .2.1.4.3.4h1.9c.3 0 .5-.2.5-.4l.4-2.4c.1-.2.3-.4.5-.4h.6c2.1 0 3.7-.9 4.2-3.4.2-.8.1-1.5-.3-2-.5.2-1 .5-1.8.7z"
            fill="#009CDE"
          />
        </svg>
      );
    case 'stripe':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#0A2540" />
          <path
            d="M11.6 9.8c0-.6.5-.9 1.3-.9 1.1 0 2.5.3 3.6.9V6.9c-1.2-.5-2.4-.7-3.6-.7-2.9 0-4.9 1.5-4.9 4.1 0 4 5.5 3.4 5.5 5.1 0 .7-.6 1-1.5 1-1.3 0-3-.5-4.3-1.3v3c1.4.6 2.9.9 4.3.9 3 0 5.1-1.5 5.1-4.1-.1-4.3-5.5-3.6-5.5-5.1z"
            fill="#00D4B6"
          />
        </svg>
      );
    case 'asaas':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#0030B9" />
          <path d="M12 6.5L17.2 17H14.5l-.9-2H10.4l-.9 2H6.8L12 6.5zm0 4.3l-1 2.3h2l-1-2.3z" fill="#FFFFFF" />
        </svg>
      );
    case '21st':
      return (
        <svg {...common} fill="none">
          <rect x="2" y="2" width="20" height="20" rx="6" fill="#090D16" stroke="#10B981" strokeWidth="1.2" />
          <path d="M6.5 9.5a2.5 2.5 0 014.8 1c0 1.4-1.2 2.2-2.8 3.2L6.8 15h4.5M14 8.5l1.5-1.3V16" stroke="#10B981" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'rust':
    default:
      return (
        <svg {...common} fill="none">
          <circle cx="12" cy="12" r="10" fill="#1C1917" stroke="#F97316" strokeWidth="1.4" />
          <path
            d="M8 16V8h4.2c1.8 0 3 .9 3 2.5 0 1.1-.6 1.9-1.6 2.3l2 3.2h-2.3l-1.7-2.9h-1.5V16H8zm2.1-4.5h1.9c.7 0 1.2-.3 1.2-.9s-.5-.9-1.2-.9h-1.9v1.8z"
            fill="#F97316"
          />
        </svg>
      );
  }
}
