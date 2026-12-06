import type React from 'react'
/** Moving background for the sign-in screen: documents drift up, get scanned by AI and ticked as sorted. Decorative only. */
const docs=[
 {t:'PDF',k:'Supplier bill',p:'Kilang Sabun',a:'7,199.90'},
 {t:'JPG',k:'Cash purchase',p:'Kedai Kopi',a:'86.50'},
 {t:'PDF',k:'Sales invoice',p:'Restoran Selera',a:'1,240.50'},
 {t:'XLSX',k:'Bank statement',p:'22 lines',a:'44,979.20'},
 {t:'PDF',k:'Utility bill',p:'Utiliti Bersatu',a:'612.40'},
 {t:'JPG',k:'Staff claim',p:'Aisyah',a:'160.40'},
 {t:'PDF',k:'Rent',p:'Seri Damai',a:'3,500.00'},
 {t:'PDF',k:'Payment received',p:'Hotel Seri Pantai',a:'5,000.00'},
 {t:'CSV',k:'Bank statement',p:'Nov 2026',a:'48,250.00'},
 {t:'JPG',k:'Parking',p:'Parkir Bandar',a:'12.00'},
 {t:'PDF',k:'Insurance',p:'Perisai',a:'4,800.00'},
 {t:'PDF',k:'Sales invoice',p:'Klinik Sejahtera',a:'2,680.00'},
]
const columns=[0,1,2,3].map(c=>docs.filter((_,i)=>i%4===c))

export function AuthBackdrop(){
 return <div className="ui-authbg" aria-hidden="true">
  <i className="ui-authbg__orb ui-authbg__orb--a"/><i className="ui-authbg__orb ui-authbg__orb--b"/><i className="ui-authbg__orb ui-authbg__orb--c"/>
  <div className="ui-authbg__grid"/>
  {columns.map((col,c)=><div key={c} className={`ui-authbg__col ui-authbg__col--${c}`}>
   <div className="ui-authbg__track" style={{animationDuration:`${38+c*7}s`,animationDelay:`${-c*9}s`}}>
    {[...col,...col,...col,...col].map((d,i)=><div key={i} className="ui-authbg__doc" style={{'--d':`${-((i*3.7+c*2.3)%14)}s`} as React.CSSProperties}>
     <div className="ui-authbg__top"><em>{d.t}</em><span className="ui-authbg__tick">✓</span></div>
     <strong>{d.k}</strong><small>{d.p}</small>
     <span className="ui-authbg__line"/><span className="ui-authbg__line ui-authbg__line--short"/>
     <b>RM {d.a}</b>
     <span className="ui-authbg__scan"/>
    </div>)}
   </div>
  </div>)}
  <div className="ui-authbg__fade"/>
 </div>
}
