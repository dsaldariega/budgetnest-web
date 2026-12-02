export type MinorUnits = number;
export const MONEY_SCALE = 100;
export function toMinorUnits(value: number | string): MinorUnits { const text=String(value).trim(); if (!/^-?\d+(?:\.\d{1,2})?$/.test(text)) throw new Error(`Invalid money amount: ${value}`); const negative=text.startsWith("-"); const unsigned=negative?text.slice(1):text; const [whole,fraction=""]=unsigned.split("."); const cents=Number(whole)*MONEY_SCALE+Number((fraction+"00").slice(0,2)); return negative ? -cents : cents; }
export function fromMinorUnits(value: MinorUnits): number { return value/100; }
export function addMoney(...values: MinorUnits[]): MinorUnits { return values.reduce((sum,value)=>sum+value,0); }
export function subtractMoney(left: MinorUnits,right: MinorUnits): MinorUnits { return left-right; }
export function multiplyMoney(value: MinorUnits,factor: number): MinorUnits { if(!Number.isFinite(factor)) throw new Error("Money multiplier must be finite."); return Math.round(value*factor); }
export function roundMoney(value:number):number{return Math.round((value+Number.EPSILON)*100)/100;}
