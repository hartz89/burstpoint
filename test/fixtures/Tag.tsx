import type { ButtonHTMLAttributes, ReactNode } from 'react';
type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string; size?: 'sm' | 'lg'; selected?: boolean; authorName?: string; count: number; icon: ReactNode; items: string[]; href?: string;
};
export function Tag({ label, size = 'sm', selected, authorName, count }: Props) {
  return <button data-size={size} aria-pressed={selected}>{label} {authorName} {count}</button>;
}
