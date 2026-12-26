/** Deterministic text of an exact length, so "breaks at 34 characters" can always be replayed. */
export type Profile = { id: string; make: (n: number) => string; rtl?: boolean };

const loop = (s: string) => (n: number) => {
  let out = s;
  while (out.length < n) out += s;
  out = out.slice(0, n);
  // A trailing space has no width. Replace it so that every extra character is a real one.
  return out.endsWith(' ') ? out.slice(0, -1) + 'a' : out;
};

const email = (n: number) => {
  const domain = '@northwind-logistics.example';
  return n > domain.length + 3
    ? loop('alexandria.montgomery-fitzgerald.procurement.')(n - domain.length).replace(/[.-]$/, 'x') + domain
    : loop('a@bc.example')(n);
};

const money = (n: number) => {
  if (n < 5) return '7'.repeat(n);
  let digits = '';
  for (let i = 0; digits.length < n - 4; i++) digits = (i % 4 === 3 ? ',' : '8') + digits;
  return '$' + digits.replace(/^,/, '8') + '.55';
};

const make = (id: string, f: (n: number) => string, rtl?: boolean): Profile =>
  ({ id, make: (n) => (n <= 0 ? '' : f(n)), rtl });

export const profiles = {
  words: make('words', loop('Quarterly revenue review for the regional operations team and partners ')),
  names: make('names', loop('Bartholomew Featherstonehaugh Cholmondeley Montgomery ')),
  german: make('german', loop('Rechnungsempfängeradresse Datenschutzgrundverordnung Geschwindigkeitsbegrenzung ')),
  unbroken: make('unbroken', loop('inv_9f3kQ27xLmB84tRzW0aYcEu5HsPd6VnJ')),
  email: make('email', email),
  money: make('money', money),
  japanese: make('japanese', loop('四半期売上高の地域別業績評価と今後の見通しについて')),
  arabic: make('arabic', loop('مراجعة الإيرادات الفصلية لفريق العمليات الإقليمية والشركاء '), true),
} satisfies Record<string, Profile>;

export type ProfileId = keyof typeof profiles;
