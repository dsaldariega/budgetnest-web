export type LoanInterestType = "flat_rate" | "reducing_balance";
export interface LoanCalculationInput { principal:number; monthlyInterestRate:number; termMonths:number; interestType:LoanInterestType; startDate:string; }
export interface LoanPaymentInput { amount:number; paymentDate:string; }
export interface LoanPaymentForCalculation extends LoanPaymentInput { id:string; principalPaid:number; interestPaid:number; allocationMethod:"manual"|"automatic"; createdAt:string; }
export interface LoanPaymentState { outstandingPrincipal:number; accruedInterest:number; flatInterestAccrued:number; totalInterestPaid:number; lastPaymentDate:string; }
export function roundLoanMoney(value:number){return Math.round((value+Number.EPSILON)*100)/100;}
export function calculateLoanDueDate(startDate:string,months:number){const [year,month,day]=startDate.split("-").map(Number);const targetMonth=month-1+months;const targetYear=year+Math.floor(targetMonth/12);const normalizedMonth=targetMonth%12;const lastDay=new Date(Date.UTC(targetYear,normalizedMonth+1,0)).getUTCDate();return [targetYear,String(normalizedMonth+1).padStart(2,"0"),String(Math.min(day,lastDay)).padStart(2,"0")].join("-");}
function monthsBetween(from:string,to:string){const start=Date.parse(from+"T00:00:00.000Z"),end=Date.parse(to+"T00:00:00.000Z");if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return 0;const [startYear,startMonth,startDay]=from.split("-").map(Number);const monthOffset=(offset:number)=>{const targetMonth=startMonth-1+offset;const year=startYear+Math.floor(targetMonth/12);const month=targetMonth%12;const lastDay=new Date(Date.UTC(year,month+1,0)).getUTCDate();return Date.UTC(year,month,Math.min(startDay,lastDay));};const target=new Date(end);let wholeMonths=(target.getUTCFullYear()-startYear)*12+(target.getUTCMonth()+1-startMonth);let anchor=monthOffset(wholeMonths);if(anchor>end)wholeMonths-=1;anchor=monthOffset(wholeMonths);const nextAnchor=monthOffset(wholeMonths+1);return Math.max(0,wholeMonths+(end-anchor)/(nextAnchor-anchor));}
export function calculateLoanPaymentState(loan:LoanCalculationInput,payments:LoanPaymentForCalculation[],recalculateAutomatic=false):LoanPaymentState{let outstandingPrincipal=roundLoanMoney(loan.principal),accruedInterest=0,flatInterestAccrued=0,totalInterestPaid=0,accrualDate=loan.startDate;const monthlyRate=loan.monthlyInterestRate/100,totalFlatInterest=roundLoanMoney(loan.principal*monthlyRate*loan.termMonths);for(const payment of [...payments].sort((a,b)=>a.paymentDate.localeCompare(b.paymentDate)||a.createdAt.localeCompare(b.createdAt))){if(payment.paymentDate<loan.startDate)throw new Error("A payment date cannot be before the loan start date.");const elapsed=monthsBetween(accrualDate,payment.paymentDate);if(loan.interestType==="flat_rate"){flatInterestAccrued=roundLoanMoney(Math.min(totalFlatInterest,flatInterestAccrued+loan.principal*monthlyRate*elapsed));accruedInterest=roundLoanMoney(Math.max(0,flatInterestAccrued-totalInterestPaid));}else accruedInterest=roundLoanMoney(accruedInterest+outstandingPrincipal*monthlyRate*elapsed);let interestPaid=roundLoanMoney(payment.interestPaid),principalPaid=roundLoanMoney(payment.principalPaid);if(recalculateAutomatic&&payment.allocationMethod==="automatic"){const amount=roundLoanMoney(payment.amount);interestPaid=roundLoanMoney(Math.min(amount,accruedInterest));principalPaid=roundLoanMoney(Math.min(Math.max(0,amount-interestPaid),outstandingPrincipal));if(loan.interestType==="flat_rate"){const futureInterest=Math.max(0,totalFlatInterest-totalInterestPaid-accruedInterest);interestPaid=roundLoanMoney(interestPaid+Math.min(Math.max(0,amount-interestPaid-principalPaid),futureInterest));}if(amount>interestPaid+principalPaid+0.009)throw new Error("Payment exceeds the remaining loan obligation.");}totalInterestPaid=roundLoanMoney(totalInterestPaid+interestPaid);accruedInterest=roundLoanMoney(Math.max(0,accruedInterest-interestPaid));outstandingPrincipal=roundLoanMoney(Math.max(0,outstandingPrincipal-principalPaid));accrualDate=payment.paymentDate;}return{outstandingPrincipal,accruedInterest,flatInterestAccrued,totalInterestPaid,lastPaymentDate:accrualDate};}

export interface LoanPaymentPreview {
  accruedInterestDue: number;
  principalPaid: number;
  interestPaid: number;
  remainingPrincipal: number;
  maxPayable: number;
  futureInterestPaid: number;
}
export function calculateMonthlyLoanEstimate(principal:number,monthlyRatePercent:number,months:number,interestType:LoanInterestType):number {
  if(!Number.isFinite(principal)||principal<0||!Number.isFinite(monthlyRatePercent)||monthlyRatePercent<0||!Number.isInteger(months)||months<0) return 0;
  if(months===0)return 0;
  const rate=monthlyRatePercent/100;
  if(interestType==="flat_rate")return roundLoanMoney((principal+principal*rate*months)/months);
  return rate===0?principal/months:principal*rate/(1-Math.pow(1+rate,-months));
}
export function calculateLoanPaymentPreview(
  loan:LoanCalculationInput,
  state:LoanPaymentState,
  payment:LoanPaymentInput,
):LoanPaymentPreview {
  if(payment.paymentDate<loan.startDate)throw new Error("Payment date cannot be before the loan start date.");
  if(payment.paymentDate<state.lastPaymentDate)throw new Error("Payment date cannot be earlier than the previous payment.");
  if(!Number.isFinite(payment.amount)||payment.amount<0)throw new Error("Payment amount must be zero or greater.");
  const months=monthsBetween(state.lastPaymentDate,payment.paymentDate);
  const monthlyRate=loan.monthlyInterestRate/100;
  const isFlat=loan.interestType==="flat_rate";
  const totalFlatInterest=roundLoanMoney(loan.principal*monthlyRate*loan.termMonths);
  const flatInterestAccrued=isFlat
    ?roundLoanMoney(Math.min(totalFlatInterest,state.flatInterestAccrued+loan.principal*monthlyRate*months))
    :state.flatInterestAccrued;
  const accruedInterestDue=isFlat
    ?roundLoanMoney(Math.max(0,flatInterestAccrued-state.totalInterestPaid))
    :roundLoanMoney(state.accruedInterest+state.outstandingPrincipal*monthlyRate*months);
  const amount=roundLoanMoney(payment.amount);
  const principalPaid=roundLoanMoney(Math.min(Math.max(0,amount-accruedInterestDue),state.outstandingPrincipal));
  const futureFlatInterest=isFlat?Math.max(0,totalFlatInterest-state.totalInterestPaid-accruedInterestDue):0;
  const futureInterestPaid=roundLoanMoney(Math.min(Math.max(0,amount-accruedInterestDue-principalPaid),futureFlatInterest));
  const interestPaid=roundLoanMoney(Math.min(amount,accruedInterestDue)+futureInterestPaid);
  const maxPayable=isFlat
    ?roundLoanMoney(state.outstandingPrincipal+Math.max(0,totalFlatInterest-state.totalInterestPaid))
    :roundLoanMoney(state.outstandingPrincipal+accruedInterestDue);
  return {
    accruedInterestDue,principalPaid,interestPaid,
    remainingPrincipal:roundLoanMoney(Math.max(0,state.outstandingPrincipal-principalPaid)),
    maxPayable,futureInterestPaid,
  };
}
export function allocateLoanPayment(loan:LoanCalculationInput,state:LoanPaymentState,payment:LoanPaymentInput){
 const preview=calculateLoanPaymentPreview(loan,state,payment);
 if(payment.amount>preview.maxPayable+0.009)throw new Error("Payment cannot exceed the remaining loan obligation.");
 return{principalPaid:preview.principalPaid,interestPaid:preview.interestPaid};
}
export function loanIsPaid(loan:LoanCalculationInput,state:LoanPaymentState){const flatInterestRemaining=loan.interestType==="flat_rate"?Math.max(0,roundLoanMoney(loan.principal*loan.monthlyInterestRate/100*loan.termMonths)-state.totalInterestPaid):state.accruedInterest;return state.outstandingPrincipal<=0.009&&flatInterestRemaining<=0.009;}