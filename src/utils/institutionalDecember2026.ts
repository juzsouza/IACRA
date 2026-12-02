/**
 * Simulação isolada do recesso institucional de dezembro/2026.
 * Não grava valores nem altera calendário, créditos ou pagamentos.
 * A janela de recesso e as aulas faturáveis devem ser confirmadas pela secretaria.
 * Coral tem regra própria e não pode passar por este cálculo.
 */
export const INSTITUTIONAL_DECEMBER_COMPETENCE = '2026-12' as const;

export type DecemberCategory = 'individual' | 'group' | 'choir';
export type DecemberProportionalInput = {
  competence: string;
  category: DecemberCategory;
  monthlyFee: number;
  contractedLessons: number;
  chargeableLessons: number;
  /** Identificador do vínculo financeiro conferido na agenda, não apenas do professor. */
  sourceId: string;
  /** Impede substituição de competência já paga/congelada/isenta. */
  alreadySettled?: boolean;
};

export type DecemberProportionalResult = {
  applicable: boolean;
  reason?: 'outside_december' | 'choir_separate_rule' | 'protected_history' | 'missing_schedule';
  originalPrice: number;
  finalPrice: number;
  recessDiscount: number;
  contractedLessons: number;
  chargeableLessons: number;
};

const cents = (value: number) => Math.max(0, Math.round(value * 100)) / 100;

export function simulateInstitutionalDecemberProportion(
  input: DecemberProportionalInput
): DecemberProportionalResult {
  const fee = Number(input.monthlyFee);
  if (!Number.isFinite(fee) || fee < 0) throw new Error('Mensalidade inválida');
  if (!input.sourceId?.trim()) throw new Error('É necessário identificar a matrícula ou grupo');
  const originalPrice = cents(fee);
  const fallback = (reason: NonNullable<DecemberProportionalResult['reason']>): DecemberProportionalResult => ({
    applicable: false, reason, originalPrice, finalPrice: originalPrice,
    recessDiscount: 0, contractedLessons: input.contractedLessons,
    chargeableLessons: input.chargeableLessons,
  });
  if (input.competence !== INSTITUTIONAL_DECEMBER_COMPETENCE) return fallback('outside_december');
  if (input.category === 'choir') return fallback('choir_separate_rule');
  if (input.alreadySettled) return fallback('protected_history');

  const total = Number(input.contractedLessons);
  const charged = Number(input.chargeableLessons);
  // Não assumir zero se a agenda estiver vazia ou ainda não validada.
  if (!Number.isInteger(total) || total <= 0 || !Number.isInteger(charged) || charged < 0 || charged > total) {
    return fallback('missing_schedule');
  }
  const finalPrice = cents(Math.round(originalPrice * 100 * charged / total) / 100);
  return {
    applicable: true,
    originalPrice,
    finalPrice,
    recessDiscount: cents(originalPrice - finalPrice),
    contractedLessons: total,
    chargeableLessons: charged,
  };
}

export const INSTITUTIONAL_RECESS_START = '2026-12-10';
export const INSTITUTIONAL_RECESS_END = '2027-01-03';
export const INSTITUTIONAL_RETURN_DATE = '2027-01-04';

export type DecemberScheduledClass = {
  id?: string;
  date: string;
  status: string;
};

/**
 * Conta somente aulas explicitamente vinculadas à matrícula/grupo.
 * A agenda precisa ter ao menos uma aula registrada em dezembro; ausência
 * de dados não é interpretada como isenção.
 */
export function calculateScheduledDecemberCharge(
  input: Omit<DecemberProportionalInput, 'chargeableLessons'> & {classes: DecemberScheduledClass[]}
): DecemberProportionalResult {
  const december = (input.classes || []).filter(c =>
    c.date?.slice(0, 7) === INSTITUTIONAL_DECEMBER_COMPETENCE
  );
  if (input.competence === INSTITUTIONAL_DECEMBER_COMPETENCE &&
      input.category !== 'choir' && !input.alreadySettled && december.length === 0) {
    return {
      applicable:false,reason:'missing_schedule',
      originalPrice:cents(Number(input.monthlyFee)),
      finalPrice:cents(Number(input.monthlyFee)),
      recessDiscount:0,
      contractedLessons:input.contractedLessons,
      chargeableLessons:0,
    };
  }
  const count = december.filter(c =>
    c.date < INSTITUTIONAL_RECESS_START &&
    c.status !== 'cancelled'
  ).length;
  return simulateInstitutionalDecemberProportion({
    ...input,
    chargeableLessons: Math.min(count, input.contractedLessons),
  });
}

/** Aulas quinzenais são primeiro candidatas a reagendamento; semanais têm abatimento. */
export type DecemberBillingFrequency = 'semanal' | 'quinzenal';
export type DecemberBillingPlan = {
  decision: 'integral' | 'abatimento' | 'aguardando_reagendamento' | 'conferencia';
  preview: DecemberProportionalResult;
  pendingLessons: number;
  /** A prévia não pode ser persistida enquanto estiver aguardando reagendamento. */
  canFinalize: boolean;
};

export function planDecemberBillingByFrequency(
  input: Omit<DecemberProportionalInput, 'chargeableLessons' | 'contractedLessons'> & {
    frequency: DecemberBillingFrequency;
    classes: DecemberScheduledClass[];
  }
): DecemberBillingPlan {
  const contractedLessons = input.frequency === 'quinzenal' ? 2 : 4;
  const preview = calculateScheduledDecemberCharge({...input, contractedLessons});
  const pendingLessons = Math.max(0, contractedLessons - preview.chargeableLessons);
  if (!preview.applicable) {
    return {decision:'conferencia',preview,pendingLessons,canFinalize:false};
  }
  if (input.frequency === 'quinzenal' && pendingLessons > 0) {
    return {decision:'aguardando_reagendamento',preview,pendingLessons,canFinalize:false};
  }
  return {
    decision:pendingLessons === 0 ? 'integral' : 'abatimento',
    preview,pendingLessons,canFinalize:true,
  };
}
