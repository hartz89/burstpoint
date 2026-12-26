// Made-up data, all of it short and tidy, as sample data tends to be.
export type Order = { id: string; customer: { name: string; city: string }; item: string; total: string; status: 'Packed' | 'Firing' | 'Shipped' | 'On hold' };
export const orders: Order[] = [
  { id: 'KC-2041', customer: { name: 'Mara Lind', city: 'Oslo' }, item: 'Speckled bowls, set of 6', total: '$184.00', status: 'Firing' },
  { id: 'KC-2040', customer: { name: 'Café Nord', city: 'Bergen' }, item: 'Espresso cups × 48', total: '$912.00', status: 'Packed' },
  { id: 'KC-2039', customer: { name: 'Theo Park', city: 'Leeds' }, item: 'Tall vase, ash glaze', total: '$96.00', status: 'Shipped' },
  { id: 'KC-2038', customer: { name: 'Ines Roca', city: 'Porto' }, item: 'Dinner plates × 8', total: '$240.00', status: 'On hold' },
  { id: 'KC-2037', customer: { name: 'Sam Okoro', city: 'Ghent' }, item: 'Planter, large', total: '$78.00', status: 'Shipped' },
];
export const stats = [{ label: 'Open orders', value: '27' }, { label: 'This month', value: '$8,420' }, { label: 'In the kiln', value: '112' }, { label: 'Late', value: '3' }];
export const batches = [{ glaze: 'Ash', temp: '1,240°', ready: 'Tomorrow' }, { glaze: 'Speckle', temp: '1,220°', ready: 'Friday' }, { glaze: 'Celadon', temp: '1,280°', ready: 'Monday' }];
export const user = { name: 'Ada Berg', studio: 'Kiln & Co.' };
