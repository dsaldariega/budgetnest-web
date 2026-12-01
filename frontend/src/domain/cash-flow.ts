export type CashFlowKind = "income" | "expense" | "transfer";
export interface CashFlowEntry { id:string; type:CashFlowKind; amount:number; transferGroupId?:string|null; transferDirection?:"in"|"out"|null; accountId:string; }
export interface CashFlowTotals { inflow:number; outflow:number; net:number; }
/** Internal transfers are excluded from real cash-flow totals. */
export function calculateCashFlow(entries:CashFlowEntry[]):CashFlowTotals { let inflow=0,outflow=0; for(const entry of entries){if(entry.type==="transfer")continue;if(entry.type==="income")inflow+=entry.amount;if(entry.type==="expense")outflow+=entry.amount;} return {inflow:round(inflow),outflow:round(outflow),net:round(inflow-outflow)}; }
function round(value:number){return Math.round((value+Number.EPSILON)*100)/100;}
