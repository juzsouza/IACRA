import assert from 'node:assert/strict';
import { simulateInstitutionalDecemberProportion as simulate, calculateScheduledDecemberCharge, INSTITUTIONAL_RECESS_END, INSTITUTIONAL_RETURN_DATE, planDecemberBillingByFrequency } from '../utils/institutionalDecember2026';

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

const twoBeforeRecess = [
  {id:'q1',date:'2026-12-02',status:'scheduled'},
  {id:'q2',date:'2026-12-09',status:'scheduled'},
  {id:'q3',date:'2026-12-16',status:'scheduled'},
];
const quinzenalFull = planDecemberBillingByFrequency({
 competence:'2026-12',category:'individual',monthlyFee:280,
 sourceId:'enrollment-quinzenal',frequency:'quinzenal',classes:twoBeforeRecess,
});
assert.equal(quinzenalFull.decision,'integral');
assert.equal(quinzenalFull.preview.finalPrice,280);
assert.equal(quinzenalFull.canFinalize,true);
const quinzenalPending = planDecemberBillingByFrequency({
 competence:'2026-12',category:'individual',monthlyFee:280,
 sourceId:'enrollment-quinzenal',frequency:'quinzenal',classes:twoBeforeRecess.slice(0,1),
});
assert.equal(quinzenalPending.decision,'aguardando_reagendamento');
assert.equal(quinzenalPending.pendingLessons,1);
assert.equal(quinzenalPending.canFinalize,false);
const semanal = planDecemberBillingByFrequency({
 competence:'2026-12',category:'individual',monthlyFee:350,
 sourceId:'enrollment-semanal',frequency:'semanal',
 classes:[{date:'2026-12-03',status:'completed'},{date:'2026-12-10',status:'scheduled'}],
});
assert.equal(semanal.decision,'abatimento');
assert.equal(semanal.preview.finalPrice,87.5);
assert.equal(semanal.canFinalize,true);
assert.equal(planDecemberBillingByFrequency({
 competence:'2027-01',category:'individual',monthlyFee:350,
 sourceId:'enrollment-semanal',frequency:'semanal',classes:twoBeforeRecess,
}).canFinalize,false);
console.log('OK quinzenal integral se duas aulas, bloqueio se faltar reposicao, semanal proporcional');
