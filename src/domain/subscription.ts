export type SubscriptionFrequency = "weekly" | "monthly" | "quarterly" | "yearly";
export function addSubscriptionBillingPeriod(value:string,frequency:SubscriptionFrequency){
 const [year,month,day]=value.split("-").map(Number); const date=new Date(Date.UTC(year,month-1,day));
 if(frequency==="weekly") date.setUTCDate(date.getUTCDate()+7);
 else { const months=frequency==="monthly"?1:frequency==="quarterly"?3:12; const targetMonth=date.getUTCMonth()+months; const lastDay=new Date(Date.UTC(date.getUTCFullYear(),targetMonth+1,0)).getUTCDate(); date.setUTCDate(1); date.setUTCMonth(targetMonth); date.setUTCDate(Math.min(day,lastDay)); }
 return date.toISOString().slice(0,10);
}