import assert from 'node:assert/strict';
import { simulateInstitutionalDecemberProportion as simulate, calculateScheduledDecemberCharge, INSTITUTIONAL_RECESS_END, INSTITUTIONAL_RETURN_DATE } from '../utils/institutionalDecember2026';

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

assert.equal(INSTITUTIONAL_RECESS_END,'2027-01-03');
assert.equal(INSTITUTIONAL_RETURN_DATE,'2027-01-04');
assert.equal(calculateScheduledDecemberCharge({...input,classes:[
 {date:'2026-12-03',status:'completed'},
 {date:'2026-12-10',status:'scheduled'},
 {date:'2026-12-17',status:'scheduled'},
 {date:'2026-12-24',status:'scheduled'},
]}).finalPrice,87.5);
assert.equal(calculateScheduledDecemberCharge({...input,classes:[]}).reason,'missing_schedule');
assert.equal(simulate({...input,competence:'2027-01'}).applicable,false);
