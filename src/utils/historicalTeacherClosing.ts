/** Seleciona baixas de mensalidade por competência sem excluir matrículas inativadas depois.
 * A competência é a do lançamento ("11/2026"), não o estado atual do aluno.
 * Não cria nem modifica lançamentos financeiros.
 */
export function getCompletedCompetenceIncome<T extends {
  type: string;
  status: string;
  description: string;
  amount: number;
}>(transactions: T[], month: number, year: number): T[] {
  const target = `${String(month).padStart(2, '0')}/${year}`;
  return transactions.filter(t =>
    t.type === 'income' &&
    t.status === 'completed' &&
    typeof t.description === 'string' &&
    t.description.includes(target)
  );
}

/** Lista pagamentos de matrículas identificáveis para conferir fechamento histórico.
 * A situação atual do aluno/matrícula deliberadamente não participa do filtro.
 */
export function getHistoricalEnrollmentPaymentIds<
  T extends { type: string; status: string; description: string; amount: number },
>(transactions: T[], month: number, year: number): string[] {
  const ids = new Set<string>();
  for (const t of getCompletedCompetenceIncome(transactions, month, year)) {
    const match = t.description.match(/^Mensalidade \| ([^|]+) \|/);
    if (match) ids.add(match[1].trim());
  }
  return [...ids];
}
