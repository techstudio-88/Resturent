"use client";

import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import { usePathname,useRouter } from "next/navigation";
import { BellRing,CheckCheck,ClipboardList,CreditCard,Package,RefreshCw,UtensilsCrossed,X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type NotificationRow={id:number;type:string;title:string;body:string;order_id:string|null;created_at:string;target_type:string;target_id:string|null};
type ReadRow={notification_id:number};
type QueryResult<T>={data:T|null;error:{message:string}|null};
type QueryBuilder={
 select:(columns:string)=>QueryBuilder;
 eq:(column:string,value:string|number)=>QueryBuilder;
 order:(column:string,options?:{ascending?:boolean})=>QueryBuilder;
 limit:(count:number)=>Promise<QueryResult<Array<Record<string,unknown>>>>;
 upsert:(values:Record<string,unknown>[],options:{onConflict:string})=>Promise<QueryResult<unknown>>;
};
type RealtimePayload={new?:Record<string,unknown>};
type DynamicClient={
 from:(table:string)=>QueryBuilder;
 channel:(name:string)=>{on:(event:string,filter:Record<string,string>,callback:(payload:RealtimePayload)=>void)=>{subscribe:()=>unknown}};
 removeChannel:(channel:unknown)=>Promise<unknown>;
};
const iconFor=(type:string)=>type.includes("payment")?<CreditCard size={17}/>:type.includes("stock")?<Package size={17}/>:type.includes("order")||type==="new_order"?<UtensilsCrossed size={17}/>:<ClipboardList size={17}/>;
function destination(item:NotificationRow){if(item.order_id&&(item.type==="new_order"||item.type.startsWith("order_")))return "/orders?orderId="+encodeURIComponent(item.order_id);if(item.type==="assist"||item.type==="service_request")return "/service-requests";if(item.type.includes("payment"))return "/cashier";if(item.type.includes("stock"))return "/inventory";return "/workspace";}
export function NotificationCenter(){
 const pathname=usePathname();const router=useRouter();
 const [restaurantId,setRestaurantId]=useState("");const [userId,setUserId]=useState("");
 const [items,setItems]=useState<NotificationRow[]>([]);const [readIds,setReadIds]=useState<number[]>([]);
 const [open,setOpen]=useState(false);const [loading,setLoading]=useState(false);const [toast,setToast]=useState<NotificationRow|null>(null);
 const audioContext=useRef<AudioContext|null>(null);const toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);const panelRoot=useRef<HTMLDivElement|null>(null);
 const sessionUserRef=useRef("");
 const hidden=pathname.startsWith("/track/")||pathname.startsWith("/order/")||pathname.startsWith("/login")||pathname.startsWith("/signup");
 const db=useMemo(()=>{const s=getSupabaseBrowserClient();return s?{supabase:s,dynamic:s as unknown as DynamicClient}:null;},[]);
 const playAlert=useCallback(()=>{try{const AudioContextConstructor=window.AudioContext;if(!audioContext.current)audioContext.current=new AudioContextConstructor();const context=audioContext.current;if(context.state==="suspended")void context.resume();const oscillator=context.createOscillator();const gain=context.createGain();oscillator.type="sine";oscillator.frequency.setValueAtTime(880,context.currentTime);oscillator.frequency.setValueAtTime(1174,context.currentTime+0.09);gain.gain.setValueAtTime(0.0001,context.currentTime);gain.gain.exponentialRampToValueAtTime(0.12,context.currentTime+0.02);gain.gain.exponentialRampToValueAtTime(0.0001,context.currentTime+0.24);oscillator.connect(gain);gain.connect(context.destination);oscillator.start();oscillator.stop(context.currentTime+0.25);}catch{/* Sound is optional when browser audio is unavailable. */}},[]);
 useEffect(()=>{const unlock=()=>{if(!audioContext.current&&"AudioContext" in window)audioContext.current=new AudioContext();if(audioContext.current?.state==="suspended")void audioContext.current.resume();};const dismissOutside=(event:PointerEvent)=>{if(open&&panelRoot.current&&!panelRoot.current.contains(event.target as Node))setOpen(false);};const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")setOpen(false);};window.addEventListener("pointerdown",unlock,{once:true});document.addEventListener("pointerdown",dismissOutside);document.addEventListener("keydown",onKey);return()=>{window.removeEventListener("pointerdown",unlock);document.removeEventListener("pointerdown",dismissOutside);document.removeEventListener("keydown",onKey);if(toastTimer.current)clearTimeout(toastTimer.current);};},[open]);
 const load=useCallback(async()=>{
  if(!db||!restaurantId||!userId)return;
  setLoading(true);
  const [notifications,reads]=await Promise.all([
   db.dynamic.from("notifications").select("id,type,title,body,order_id,created_at,target_type,target_id").eq("restaurant_id",restaurantId).order("created_at",{ascending:false}).limit(50),
   db.dynamic.from("notification_reads").select("notification_id").eq("user_id",userId).limit(500)
  ]);
  if(!notifications.error&&notifications.data)setItems(notifications.data as unknown as NotificationRow[]);
  if(!reads.error&&reads.data)setReadIds((reads.data as unknown as ReadRow[]).map(row=>Number(row.notification_id)));
  setLoading(false);
 },[db,restaurantId,userId]);
 useEffect(()=>{
  if(!db||hidden)return;
  let alive=true;
  const clearSignedOutState=()=>{
   sessionUserRef.current="";
   setUserId("");setRestaurantId("");setItems([]);setReadIds([]);setOpen(false);setToast(null);
   if(toastTimer.current)clearTimeout(toastTimer.current);
  };
  const resolveSession=async(nextUserId:string|null)=>{
   if(!nextUserId){clearSignedOutState();return;}
   if(sessionUserRef.current===nextUserId)return;
   sessionUserRef.current=nextUserId;
   setItems([]);setReadIds([]);setOpen(false);setToast(null);
   setUserId(nextUserId);
   const {data:context,error}=await db.supabase.rpc("get_my_tapmenu_context");
   if(!alive||sessionUserRef.current!==nextUserId)return;
   if(error){setRestaurantId("");return;}
   const memberships=(context as {memberships?:{restaurant_id:string}[]}|null)?.memberships??[];
   setRestaurantId(memberships[0]?.restaurant_id??"");
  };
  const {data:{subscription}}=db.supabase.auth.onAuthStateChange((_event,session)=>{
   window.setTimeout(()=>{if(alive)void resolveSession(session?.user?.id??null);},0);
  });
  void db.supabase.auth.getUser().then(({data})=>{
   if(alive)void resolveSession(data.user?.id??null);
  });
  return()=>{alive=false;subscription.unsubscribe();};
 },[db,hidden]);
 const unread=items.filter(item=>!readIds.includes(item.id));
 async function markRead(item:NotificationRow){if(!db||!userId)return;await db.dynamic.from("notification_reads").upsert([{notification_id:item.id,user_id:userId,read_at:new Date().toISOString()}],{onConflict:"notification_id,user_id"});setReadIds(old=>old.includes(item.id)?old:[...old,item.id]);setOpen(false);setToast(null);router.push(destination(item));}
 async function markAllRead(){if(!db||!userId||!unread.length)return;const rows=unread.map(item=>({notification_id:item.id,user_id:userId,read_at:new Date().toISOString()}));const {error}=await db.dynamic.from("notification_reads").upsert(rows,{onConflict:"notification_id,user_id"});if(!error)setReadIds(old=>[...old,...unread.map(item=>item.id)]);}
 if(hidden||!restaurantId)return null;
 return <div ref={panelRoot} style={{position:"fixed",zIndex:100,bottom:"calc(env(safe-area-inset-bottom, 0px) + 88px)",right:14,fontFamily:"inherit"}}>
  {toast&&<div role="status" aria-live="polite" style={{position:"fixed",bottom:"calc(env(safe-area-inset-bottom, 0px) + 142px)",right:72,width:"min(360px,calc(100vw - 84px))",padding:"13px 14px",borderRadius:17,background:"#fffaf7",border:"1px solid #ead9d7",boxShadow:"0 16px 48px rgba(33,11,18,.22)",display:"flex",gap:11,alignItems:"flex-start",color:"#32151e"}}>
   <span style={{width:35,height:35,flex:"0 0 35px",borderRadius:12,background:"#f5e5e4",color:"#96364c",display:"grid",placeItems:"center"}}>{iconFor(toast.type)}</span>
   <button type="button" onClick={()=>void markRead(toast)} style={{minWidth:0,flex:1,textAlign:"left",border:0,background:"transparent",padding:0,color:"inherit",cursor:"pointer"}}><strong style={{display:"block",fontSize:12.5}}>{toast.title}</strong><span style={{display:"block",fontSize:11.5,color:"#755e61",lineHeight:1.4,marginTop:3}}>{toast.body}</span><small style={{display:"block",fontSize:10,color:"#96364c",marginTop:6}}>Tap to open</small></button>
   <button type="button" aria-label="Dismiss notification" onClick={()=>setToast(null)} style={{border:0,background:"transparent",color:"#765e61",padding:2,cursor:"pointer"}}><X size={16}/></button>
  </div>}
  <button type="button" aria-label={`Notifications, ${unread.length} unread`} aria-expanded={open} onClick={()=>setOpen(value=>!value)} style={{width:44,height:44,borderRadius:16,border:"1px solid rgba(255,255,255,.18)",background:"#2b101a",color:"#fff",boxShadow:"0 8px 24px rgba(25,7,13,.22)",display:"grid",placeItems:"center",position:"relative",cursor:"pointer"}}>
   <BellRing size={19}/>{unread.length>0&&<span style={{position:"absolute",right:-4,top:-4,minWidth:18,height:18,padding:"0 4px",borderRadius:99,background:"#c53d5d",color:"#fff",fontSize:10,fontWeight:800,display:"grid",placeItems:"center"}}>{unread.length>99?"99+":unread.length}</span>}
  </button>
  {open&&<section role="dialog" aria-label="Notifications" style={{position:"fixed",bottom:"calc(env(safe-area-inset-bottom, 0px) + 142px)",top:"auto",right:72,width:"min(380px, calc(100vw - 84px))",maxHeight:"min(56vh,520px)",background:"#fffaf7",border:"1px solid #ead9d7",borderRadius:20,boxShadow:"0 18px 48px rgba(33,11,18,.24)",overflow:"hidden",color:"#32151e"}}>
   <header style={{padding:"16px 17px",display:"flex",alignItems:"center",justifyContent:"space-between",borderBottom:"1px solid #efdfdc"}}>
    <div><strong style={{fontSize:16}}>Notifications</strong><div style={{fontSize:11,color:"#927c7b",marginTop:3}}>{unread.length?unread.length+" unread updates":"You’re all caught up"}</div></div>
    <div style={{display:"flex",gap:7}}><button type="button" title="Mark all as read" onClick={()=>void markAllRead()} disabled={!unread.length} style={{border:0,background:"transparent",color:"#8e344a",padding:7,cursor:"pointer"}}><CheckCheck size={17}/></button><button type="button" title="Close notifications" onClick={()=>setOpen(false)} style={{border:0,background:"transparent",color:"#765e61",padding:7,cursor:"pointer"}}><X size={18}/></button></div>
   </header>
   <div style={{overflowY:"auto",maxHeight:"calc(min(56vh,520px) - 66px)",overscrollBehavior:"contain"}}>
    {loading&&!items.length?<div style={{padding:28,textAlign:"center",color:"#927c7b"}}><RefreshCw size={18}/> Loading alerts…</div>:items.length?items.map(item=>{const isUnread=!readIds.includes(item.id);return <button type="button" key={item.id} onClick={()=>void markRead(item)} style={{width:"100%",border:0,borderBottom:"1px solid #f0e4e1",background:isUnread?"#fff1f0":"transparent",padding:"13px 16px",display:"flex",gap:12,textAlign:"left",cursor:"pointer",color:"#32151e"}}>
     <span style={{width:36,height:36,flex:"0 0 36px",borderRadius:12,background:"#f5e5e4",color:"#96364c",display:"grid",placeItems:"center"}}>{iconFor(item.type)}</span>
     <span style={{minWidth:0,flex:1}}><span style={{display:"flex",gap:8,alignItems:"center"}}><strong style={{fontSize:12.5,lineHeight:1.35}}>{item.title}</strong>{isUnread&&<i style={{width:7,height:7,borderRadius:9,background:"#c53d5d",flex:"0 0 7px"}}/>}</span><span style={{display:"block",fontSize:11.5,color:"#755e61",lineHeight:1.45,marginTop:3}}>{item.body}</span><span style={{display:"block",fontSize:10,color:"#a18d8c",marginTop:5}}>{new Date(item.created_at).toLocaleString("en-IN",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}</span></span>
    </button>; }):<div style={{padding:30,textAlign:"center",color:"#927c7b"}}><BellRing size={24}/><p style={{fontSize:13,marginTop:10}}>No notifications yet. New orders and workspace updates will appear here.</p></div>}
   </div>
  </section>}
 </div>;
}
