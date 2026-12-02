import assert from 'node:assert/strict';
import { getRealizedMonthlyIncome } from '../utils/realizedMonthlyIncome';

const income=(id:string,date:string,amount:number,description?:string)=>({
  id,date,amount,type:'income' as const,status:'completed' as const,description,
});
const rows=[
  income('out','2026-10-30',32564.49),
  income('nov-a','2026-11-03',20000),
  income('nov-b','2026-11-25',13948.50),
  income('nov-b','2026-11-25',13948.50), // duplicate of same transaction
  income('dez-ref-nov','2026-12-02',800),
  {...income('pending','2026-11-11',200),status:'pending' as const},
  {...income('expense','2026-11-20',100),type:'expense' as const},
];
assert.equal(getRealizedMonthlyIncome(rows,'2026-06'),0);
assert.equal(getRealizedMonthlyIncome(rows,'2026-10'),32564.49);
assert.equal(getRealizedMonthlyIncome(rows,'2026-11'),33948.50);
assert.equal(getRealizedMonthlyIncome(rows,'2026-12'),800);
console.log('OK: recebimentos por data, novembro completo, sem duplicidade ou valores inventados.');
