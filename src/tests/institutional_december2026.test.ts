import assert from 'node:assert/strict';
import { simulateInstitutionalDecemberProportion as simulate } from '../utils/institutionalDecember2026';

const input = { competence:'2026-12',category:'individual' as const,
  monthlyFee:350,contractedLessons:4,chargeableLessons:2,sourceId:'enrollment-1' };
assert.deepEqual(
  {finalPrice:simulate(input).finalPrice,recessDiscount:simulate(input).recessDiscount},
  {finalPrice:175,recessDiscount:175}
);
assert.equal(simulate({...input,chargeableLessons:3}).finalPrice,262.50);
assert.equal(simulate({...input,chargeableLessons:0}).finalPrice,0);
assert.equal(simulate({...input,chargeableLessons:4}).finalPrice,350);
assert.equal(simulate({...input,monthlyFee:280,contractedLessons:2,chargeableLessons:1}).finalPrice,140);
assert.equal(simulate({...input,category:'group',monthlyFee:210,contractedLessons:4,chargeableLessons:1}).finalPrice,52.50);
assert.equal(simulate({...input,category:'choir'}).reason,'choir_separate_rule');
assert.equal(simulate({...input,alreadySettled:true}).reason,'protected_history');
assert.equal(simulate({...input,competence:'2027-01'}).reason,'outside_december');
assert.equal(simulate({...input,contractedLessons:0}).reason,'missing_schedule');
assert.equal(simulate({...input,chargeableLessons:5}).reason,'missing_schedule');
console.log('OK simulador isolado: individual, grupo, mensalidade quinzenal, coral separado e histórico protegido');
