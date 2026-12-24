// A made-up person, so there's something to show until setup exists (step 5).
// Never put real pay or bills here: this file is saved in the project's history.
import { newState } from './money.js';

export const today = { paycheck: 140_000, date: '2027-01-01', nextPayday: '2027-01-15' };

export const state = newState({
  usualPaycheck: 140_000,
  foodAndGas: 26_000,
  schedule: { everyDays: 14 },
  savings: 18_000,
  bills: [
    { id: 'rent', name: 'Rent', amount: 70_000, dueDay: 5 },
    { id: 'phone', name: 'Phone', amount: 5_000, dueDay: 15 },
    { id: 'car', name: 'Car repair', amount: 131_000, date: '2027-01-20' },
  ],
  debts: [{ id: 'card', name: 'Credit card', balance: 90_000, rate: 24.9 }],
});
