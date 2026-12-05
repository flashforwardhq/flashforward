/* eslint-disable @typescript-eslint/no-explicit-any */


export const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
export const esc = (s: string) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
export const nl = (s: string) => esc(s).replace(/\n/g, '<br>');
export const rich = (s: string) => nl(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>');
export const clock = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const rid = (p: string) => p + Math.random().toString(36).slice(2, 10);

// The FlashForward mark from the website: two chevrons on a dark rounded square.
export const mark = (size = 24, cls = '') => `<svg class="mark ${cls}" width="${size}" height="${size}" viewBox="0 0 1024 1024" aria-hidden="true"><rect width="1024" height="1024" rx="224" fill="#17171F"/><g fill="none" stroke="#FF8B6B" stroke-width="80" stroke-linecap="round" stroke-linejoin="round"><path d="M296 300 L508 512 L296 724"/><path d="M520 300 L732 512 L520 724"/></g></svg>`;
