/** PAXI dark-gold Lucky Draw: restrained ticket engraving reinforces verified credits, never reward authority. */
import React from 'react';

interface LuckyTicketGlyphProps {
  className?: string;
  title?: string;
}

export const LuckyTicketGlyph: React.FC<LuckyTicketGlyphProps> = ({ className = 'h-10 w-14', title = 'Lucky Draw ticket' }) => (
  <svg className={className} viewBox="0 0 96 64" fill="none" role="img" aria-label={title}>
    <defs>
      <linearGradient id="paxi-ticket-fill" x1="10" y1="8" x2="88" y2="58" gradientUnits="userSpaceOnUse">
        <stop stopColor="#F8D87B" />
        <stop offset="0.48" stopColor="#D3982B" />
        <stop offset="1" stopColor="#8A5718" />
      </linearGradient>
      <linearGradient id="paxi-ticket-ink" x1="20" y1="10" x2="80" y2="58" gradientUnits="userSpaceOnUse">
        <stop stopColor="#171225" />
        <stop offset="1" stopColor="#29203A" />
      </linearGradient>
    </defs>
    <path d="M8 16.5C12.8 16.5 16.5 12.8 16.5 8H79.5C79.5 12.8 83.2 16.5 88 16.5V47.5C83.2 47.5 79.5 51.2 79.5 56H16.5C16.5 51.2 12.8 47.5 8 47.5V16.5Z" fill="url(#paxi-ticket-fill)" stroke="#FFE9AB" strokeWidth="1.5" />
    <path d="M17 16H79" stroke="#FFF2C5" strokeOpacity=".5" strokeDasharray="3 3" />
    <path d="M17 48H79" stroke="#6F4212" strokeOpacity=".55" strokeDasharray="3 3" />
    <rect x="22" y="21" width="52" height="22" rx="7" fill="url(#paxi-ticket-ink)" stroke="#FFF1B2" strokeOpacity=".5" />
    <path d="M37 31.9L42.3 37.2L59.5 25" stroke="#F8D87B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="18" cy="32" r="2.5" fill="#6B4315" />
    <circle cx="78" cy="32" r="2.5" fill="#6B4315" />
  </svg>
);

export default LuckyTicketGlyph;
