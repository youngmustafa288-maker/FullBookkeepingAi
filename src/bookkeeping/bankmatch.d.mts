import type {BankRow,BookState,Document} from './engine.mjs'
export function words(s:string):string[]
export function nameScore(party:string,text:string):number
export type BankMatch={kind:'cash';doc:Document}|{kind:'invoice';doc:Document}|{kind:'none';reason:string}
export function findMatch(state:BookState,row:BankRow):BankMatch
export function hasPendingProposal(state:BookState,row:BankRow):boolean
export function paymentProposal(state:BookState,row:BankRow,invoice:Document):{message:string;extracted_fields:Record<string,string>;confidence:number;warnings:string[];missing_evidence:string[];blocked:boolean;actions:{type:string;payload:Record<string,unknown>}[];source:{evidence:string;filename:string;mimeType:string}}
