// The dashboard's icons as React elements: the same <svg> markup as lib/icons.ts (so the same CSS applies).
import { P } from '../lib/icons.ts';

export function Icon({ name, size = 16, className = '' }: { name: string; size?: number; className?: string }) {
  return (
    <svg className={`ic ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={P[name] ?? P.sparkle} />
    </svg>
  );
}

/** FlashForward's mark (the two chevrons). */
export function Mark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`mark ${className}`} width={size} height={size} viewBox="0 0 1024 1024" aria-hidden="true">
      <rect width="1024" height="1024" rx="224" fill="#17171F" />
      <g fill="none" stroke="#FF8B6B" strokeWidth="80" strokeLinecap="round" strokeLinejoin="round"><path d="M296 300 L508 512 L296 724" /><path d="M520 300 L732 512 L520 724" /></g>
    </svg>
  );
}
