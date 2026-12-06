/** Month-end checks in plain words, with where to fix each one. */
export function plainCheck(id:string,label:string):{text:string;go?:string}{
 const p=(x:string)=>id===x||id.startsWith(x+'-')
 if(p('cutoff'))return {text:'This month is not over yet'}
 if(p('sequence'))return {text:'Close the earlier months first'}
 if(p('cases'))return {text:'Finish the items in the Inbox',go:'inbox'}
 if(p('documents'))return {text:'Approve every document in the Inbox',go:'inbox'}
 if(p('claims'))return {text:'Sort out goods and credit claims',go:'inbox'}
 if(p('sources'))return {text:'Some documents have no journal yet',go:'inbox'}
 if(p('unmatched-bank'))return {text:'Match the bank statement lines',go:'bank'}
 if(p('bank-evidence'))return {text:"Upload this month's bank statement",go:'bank'}
 if(p('bank')||p('cash'))return {text:'Check the bank against the books',go:'bank'}
 if(p('opening'))return {text:'Add opening balances',go:'setup'}
 if(p('ledger'))return {text:'Books do not balance yet (usually opening balances are missing)',go:'setup'}
 if(p('adjustments'))return {text:'Check accruals, depreciation and other month-end entries',go:'here'}
 if(/receivable|customer/i.test(label))return {text:'Link the trade debtors account',go:'setup'}
 if(/payable|supplier/i.test(label))return {text:'Link the trade creditors account',go:'setup'}
 return {text:label}
}

