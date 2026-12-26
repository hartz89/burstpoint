import { useSyncExternalStore } from 'react';
import { oneOf, proof } from 'burstpoint';
const props = { n: oneOf(1) };
export const script = proof('script', { props, render: () => <Script /> });
const query = '(min-width: 700px)';
function Script() {
  const wide = useSyncExternalStore((f) => { const m = matchMedia(query); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(query).matches);
  return <p>{wide ? 'Wide' : 'Narrow'}</p>;
}
