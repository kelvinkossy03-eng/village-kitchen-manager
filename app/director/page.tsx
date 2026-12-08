"use client";
import AuthGate,{useAuthSession} from "@/components/AuthGate";
import {useEffect,useState} from "react";
import {collection,getDocs} from "firebase/firestore";
import {firestore} from "@/lib/firebase";
import {LogOut,RefreshCw,Building2,ShieldCheck} from "lucide-react";

type BranchRow={id:string;name:string;branchCode?:string;active?:boolean};
function DirectorWorkspace(){
 const {profile,logout}=useAuthSession();
 const [branches,setBranches]=useState<BranchRow[]>([]);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 async function refresh(){
  setLoading(true);setError("");
  try{const snap=await getDocs(collection(firestore,"branches"));setBranches(snap.docs.map(d=>({id:d.id,...d.data()} as BranchRow)));}
  catch{setError("Could not load branch information. Check your internet connection and Director Firestore permissions.");}
  finally{setLoading(false);}
 }
 useEffect(()=>{void refresh();},[]);
 return <main style={{minHeight:"100vh",background:"#080b09",color:"#f3f7f4",fontFamily:"Arial,sans-serif",padding:24}}>
  <header style={{maxWidth:1000,margin:"0 auto",display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,borderBottom:"1px solid #26352b",paddingBottom:18}}>
   <div><div style={{color:"#a4e6ae",fontSize:11,letterSpacing:2,fontWeight:700}}>VILLAGE KITCHEN · DIRECTOR</div><h1 style={{margin:"8px 0 0",fontSize:26}}>Director dashboard</h1></div>
   <button onClick={logout} style={{background:"#18221b",color:"#fff",border:"1px solid #344438",borderRadius:10,padding:"10px 13px",display:"flex",gap:8,alignItems:"center"}}><LogOut size={16}/> Sign out</button>
  </header>
  <section style={{maxWidth:1000,margin:"26px auto"}}>
   <p style={{color:"#aab7ad"}}>Welcome, {profile.displayName||"Director"}. This dashboard is separate from the installable Manager/Waiter staff app and requires an internet connection.</p>
   <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",margin:"26px 0 14px"}}><h2 style={{fontSize:18}}>Your branches</h2><button onClick={()=>void refresh()} style={{background:"#a4e6ae",color:"#102016",border:0,borderRadius:9,padding:"9px 12px",display:"flex",gap:7,alignItems:"center",fontWeight:700}}><RefreshCw size={15}/> Refresh</button></div>
   {loading?<p style={{color:"#aab7ad"}}>Loading branches…</p>:error?<p role="alert" style={{color:"#ffaaa4"}}>{error}</p>:<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))",gap:14}}>
    {branches.map(b=><article key={b.id} style={{background:"#111713",border:"1px solid #26352b",borderRadius:15,padding:18}}>
     <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}><Building2 color="#a4e6ae"/><span style={{fontSize:11,color:b.active===false?"#ffaaa4":"#a4e6ae"}}>{b.active===false?"Inactive":"Active"}</span></div>
     <h3 style={{fontSize:18,margin:"18px 0 5px"}}>{b.name||b.id}</h3><p style={{margin:0,color:"#aab7ad",fontSize:12}}>{b.branchCode||b.id}</p>
    </article>)}
   </div>}
   <div style={{marginTop:24,padding:15,border:"1px solid #39463d",borderRadius:12,color:"#aab7ad",fontSize:12,lineHeight:1.6,display:"flex",gap:10}}><ShieldCheck size={18} color="#a4e6ae" style={{flexShrink:0}}/>Director sign-in is isolated from the staff app. Branch access is read from Firebase. Detailed live sales, staff provisioning and consolidated reporting still require their database workflows to be connected.</div>
  </section>
 </main>;
}
export default function DirectorPage(){return <AuthGate allowedRoles={["Director"]}><DirectorWorkspace/></AuthGate>;}
