import type { Transaction } from '../store';

/** Receita efetivamente recebida por mês de pagamento, não por competência descrita. */
export function getRealizedMonthlyIncome(
  transactions: Pick<Transaction, 'id' | 'type' | 'status' | 'date' | 'amount'>[],
  competence: string
): number {
  const seenIds = new Set<string>();
  let cents = 0;
  for (const row of transactions) {
    if (row.type !== 'income' || row.status !== 'completed') continue;
    // A data registrada do pagamento é a fonte para receita realizada.
    if (typeof row.date !== 'string' || row.date.slice(0, 7) !== competence) continue;
    if (seenIds.has(row.id)) continue;
    seenIds.add(row.id);
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) continue;
    cents += Math.round(amount * 100);
  }
  return cents / 100;
}
