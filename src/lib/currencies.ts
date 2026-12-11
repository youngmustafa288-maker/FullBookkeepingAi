/** Currencies a client can use. All have 2 decimal places, which the bookkeeping engine assumes. */
export const currencies = [
 {code:'MYR',name:'Malaysian ringgit'},
 {code:'SGD',name:'Singapore dollar'},
 {code:'USD',name:'US dollar'},
 {code:'CAD',name:'Canadian dollar'},
 {code:'AUD',name:'Australian dollar'},
 {code:'NZD',name:'New Zealand dollar'},
 {code:'GBP',name:'British pound'},
 {code:'EUR',name:'Euro'},
 {code:'HKD',name:'Hong Kong dollar'},
 {code:'CNY',name:'Chinese yuan'},
 {code:'THB',name:'Thai baht'},
 {code:'IDR',name:'Indonesian rupiah'},
 {code:'PHP',name:'Philippine peso'},
 {code:'INR',name:'Indian rupee'},
 {code:'BND',name:'Brunei dollar'},
 {code:'AED',name:'UAE dirham'},
] as const
