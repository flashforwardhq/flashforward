// Small formatting helpers the React screens share.

/** Short time for lists: "17:42" today, "24 Nov" before. */
export const stamp = (d: any) => {
  if (!d) return '';
  const t = new Date(d);
  return t.toDateString() === new Date().toDateString() ? t.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
/** Day and time: "2 Dec, 19:30". */
export const when = (d: any) => (d ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
