"use client";
export default function OfflinePage() {
  return <main style={{minHeight:"100svh",display:"grid",placeItems:"center",padding:24,background:"#F8F4EF",color:"#28151D",fontFamily:"system-ui,sans-serif"}}>
    <section style={{width:"min(100%,440px)",textAlign:"center",background:"#fff",border:"1px solid #eadfe3",borderRadius:22,padding:"34px 26px",boxShadow:"0 18px 50px #210b1210"}}>
      <div style={{width:58,height:58,display:"grid",placeItems:"center",margin:"0 auto 18px",borderRadius:18,background:"#401522",color:"#fff",fontSize:28,fontWeight:800}}>t.</div>
      <p style={{color:"#A62D49",fontSize:11,fontWeight:800,letterSpacing:2}}>TAPMENU OFFLINE</p>
      <h1 style={{margin:"8px 0",fontSize:26}}>You’re temporarily offline</h1>
      <p style={{color:"#786A70",lineHeight:1.7,fontSize:14}}>Reconnect to the internet to load menus, orders and live restaurant data. Tap retry when your connection is back.</p>
      <button onClick={() => window.location.reload()} style={{marginTop:12,border:0,borderRadius:10,padding:"12px 18px",background:"#401522",color:"#fff",fontWeight:700}}>Retry connection</button>
    </section>
  </main>;
}