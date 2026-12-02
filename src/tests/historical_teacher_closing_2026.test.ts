import assert from 'node:assert/strict';
import { getCompletedCompetenceIncome, getHistoricalEnrollmentPaymentIds } from '../utils/historicalTeacherClosing';

const target = [
  // Jônatas, Jean: matrícula inativada após novembro
  {id:'j',type:'income',status:'completed',description:'Mensalidade | f7b34ced-be38-4ec3-a123-06422c0c65f1 | 11/2026 | Jônatas Abreu Ferreira de Souza',amount:170},
  // Lucimeire, Raphael: matrícula inativada após novembro
  {id:'l',type:'income',status:'completed',description:'Mensalidade | 3d21ce95-ba2c-427f-a994-534de38ec813 | 11/2026 | Lucimeire Adriano Costa Galdino de Menezes',amount:300},
  // João Victor, Rodrigo: aluno e matrícula inativados
  {id:'v',type:'income',status:'completed',description:'Mensalidade | f3853bea-8fa6-4be8-830a-4abb1b858f58 | 11/2026 | João Victor da Silva Siqueira',amount:170},
  // Jamily, Priscila: matrícula ativa e novembro pago
  {id:'m',type:'income',status:'completed',description:'Mensalidade | 680e8f1b-71a4-4a91-8a77-35374adcaa5e | 11/2026 | Jamily da Silva Genuino',amount:170},
  {id:'other',type:'income',status:'completed',description:'Mensalidade | outro | 12/2026 | Outro',amount:999},
  {id:'pending',type:'income',status:'pending',description:'Mensalidade | outro | 11/2026 | Pendente',amount:999},
];
const november=getCompletedCompetenceIncome(target,11,2026);
assert.equal(november.length,4);
assert.equal(november.reduce((sum,t)=>sum+t.amount,0),810);
assert.deepEqual(new Set(getHistoricalEnrollmentPaymentIds(target,11,2026)),new Set([
 'f7b34ced-be38-4ec3-a123-06422c0c65f1',
 '3d21ce95-ba2c-427f-a994-534de38ec813',
 'f3853bea-8fa6-4be8-830a-4abb1b858f58',
 '680e8f1b-71a4-4a91-8a77-35374adcaa5e'
]));
assert.equal(getCompletedCompetenceIncome(target,12,2026).length,1);
console.log('OK: novembro contempla Jônatas, Lucimeire, João Victor e Jamily sem alterar baixas.');
