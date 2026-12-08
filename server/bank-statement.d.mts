export interface StatementRow{sourceId:string;date:string;amount:number;reference:string}
export interface Statement{currency:string;opening:number;closing:number;rows:StatementRow[];warnings:string[];accountNo:string;bank:string}
export function parseStatement(text:string):Statement|null
export function bankGlCode(chart:{code:string;name:string;type:string}[],bankName:string,accountNo?:string,filed?:Record<string,string[]>):string
export function pickBankAccount(chart:{code:string;name:string;type:string}[],bankName:string,accountNo?:string,filed?:Record<string,string[]>):{code:string;problem:string}
