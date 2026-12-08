"use client";
import AuthGate,{useAuthSession} from "@/components/AuthGate";
import {useCallback,useEffect,useState} from "react";
import {collection,getDocs,query,where,doc,updateDoc,setDoc} from "firebase/firestore";
import {initializeApp,getApps} from "firebase/app";
import {getAuth,createUserWithEmailAndPassword,deleteUser,sendPasswordResetEmail,signOut} from "firebase/auth";
import {firebaseApp,firestore} from "@/lib/firebase";
import {LogOut,RefreshCw,Building2,Users,BarChart3,Utensils,Receipt,ShieldCheck,Plus,Power,KeyRound,Save,ArrowLeft,Store} from "lucide-react";

type BranchRow={id:string;name:string;branchCode?:string;active?:boolean};
type StaffRow={uid:string;displayName?:string;email?:string;role:string;branchId:string;active:boolean};
type MenuRow={id:string;name:string;category?:string;price:number;available?:boolean;branchId:string};
type DataRow={id:string;[key:string]:any};
const branchNames:Record<string,string>={"village-kitchen-1":"Village Kitchen 1","village-kitchen-2":"Village Kitchen 2"};
const provisioningApp=getApps().find(app=>app.name==="staff-provisioning")||initializeApp(firebaseApp.options,"staff-provisioning");
const provisioningAuth=getAuth(provisioningApp);
const money=(n:number)=>"₦"+Math.round(n||0).toLocaleString("en-NG");
const panel:React.CSSProperties={background:"#111713",border:"1px solid #26352b",borderRadius:15,padding:18};
const field:React.CSSProperties={width:"100%",minHeight:44,padding:"10px 12px",borderRadius:9,border:"1px solid #35453a",background:"#0b100d",color:"#fff",boxSizing:"border-box"};
const primary:React.CSSProperties={background:"#a4e6ae",color:"#102016",border:0,borderRadius:9,padding:"11px 14px",fontWeight:700,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:7};
const secondary:React.CSSProperties={background:"#1a241d",color:"#f3f7f4",border:"1px solid #35453a",borderRadius:9,padding:"10px 12px",cursor:"pointer",display:"inline-flex",alignItems:"center",gap:7};
function DirectorWorkspace(){
 const {profile,user,logout}=useAuthSession();
 const [branches,setBranches]=useState<BranchRow[]>([]);
 const [selected,setSelected]=useState("");
 const [section,setSection]=useState<"overview"|"staff"|"menu"|"sales"|"expenses">("overview");
 const [staff,setStaff]=useState<StaffRow[]>([]);
 const [menu,setMenu]=useState<MenuRow[]>([]);
 const [orders,setOrders]=useState<DataRow[]>([]);
 const [expenses,setExpenses]=useState<DataRow[]>([]);
 const [inventory,setInventory]=useState<DataRow[]>([]);
 const [loading,setLoading]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [showCreate,setShowCreate]=useState(false);
 const [draft,setDraft]=useState({displayName:"",email:"",role:"Waiter",temporaryPin:""});
 const [pinReset,setPinReset]=useState<{uid:string;pin:string}|null>(null);
 const [saving,setSaving]=useState(false);
 const [priceDraft,setPriceDraft]=useState<Record<string,string>>({});
 const branch=branches.find(b=>b.id===selected);
 const api=useCallback(async(path:string,init:RequestInit={})=>{
  const token=await user!.getIdToken();
  const response=await fetch(path,{...init,headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,...init.headers}});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Request failed.");return data;
 },[user]);
 const loadBranches=useCallback(async()=>{
  setLoading(true);setError("");
  try{const snap=await getDocs(collection(firestore,"branches"));const list=snap.docs.map(d=>({id:d.id,...d.data()} as BranchRow));setBranches(list);if(!selected&&list.length)setSelected(list[0].id);}
  catch{setError("Could not load restaurant branches. Check Director Firestore access.");}
  finally{setLoading(false);}
 },[selected]);
 const loadBranch=useCallback(async(id:string)=>{
  if(!id)return;setLoading(true);setError("");
  try{
   const [staffSnap,menuSnap,ordersSnap,expensesSnap,inventorySnap]=await Promise.all([
    getDocs(query(collection(firestore,"users"),where("branchId","==",id))),
    getDocs(query(collection(firestore,"menuItems"),where("branchId","==",id))),
    getDocs(query(collection(firestore,"orders"),where("branchId","==",id))),
    getDocs(query(collection(firestore,"expenses"),where("branchId","==",id))),
    getDocs(query(collection(firestore,"inventory"),where("branchId","==",id)))
   ]);
   setStaff(staffSnap.docs.map(d=>({uid:d.id,...d.data()} as StaffRow)).filter(person=>["Manager","Waiter"].includes(person.role)));
   setMenu(menuSnap.docs.map(d=>({id:d.id,...d.data()} as MenuRow)));
   setOrders(ordersSnap.docs.map(d=>({id:d.id,...d.data()} as DataRow)));
   setExpenses(expensesSnap.docs.map(d=>({id:d.id,...d.data()} as DataRow)));
   setInventory(inventorySnap.docs.map(d=>({id:d.id,...d.data()} as DataRow)));
   setPriceDraft(Object.fromEntries(menuSnap.docs.map(d=>[d.id,String(d.data().price??0)])));
  }catch(e){setError(e instanceof Error?e.message:"Could not load restaurant data.");}
  finally{setLoading(false);}
 },[api]);
 useEffect(()=>{void loadBranches();},[loadBranches]);
 useEffect(()=>{if(selected)void loadBranch(selected);},[selected,loadBranch]);
 const paidOrders=orders.filter(o=>o.payment==="Paid"&&o.status!=="Cancelled");
 const sales=paidOrders.reduce((s,o)=>s+Number(o.amount??o.total??o.totalAmount??0),0);
 const expenseTotal=expenses.reduce((s,e)=>s+Number(e.amount??0),0);
 const today=new Date().toISOString().slice(0,10);
 const todaySales=paidOrders.filter(o=>String(o.createdAt||o.date||"").slice(0,10)===today).reduce((s,o)=>s+Number(o.amount??o.total??o.totalAmount??0),0);
 async function createStaff(e:React.FormEvent){e.preventDefault();if(!selected)return;setSaving(true);setError("");let createdUser:import("firebase/auth").User|null=null;try{
  if(!/^\\d{6}$/.test(draft.temporaryPin))throw new Error("Enter a six-digit temporary PIN.");
  const credential=await createUserWithEmailAndPassword(provisioningAuth,draft.email.trim().toLowerCase(),draft.temporaryPin);createdUser=credential.user;
  await setDoc(doc(firestore,"users",credential.user.uid),{email:draft.email.trim().toLowerCase(),displayName:draft.displayName.trim(),role:draft.role,branchId:selected,active:true,mustChangePin:true,createdAt:new Date().toISOString()});
  await signOut(provisioningAuth);setNotice("Staff account created. Share the temporary six-digit PIN privately; staff must change it at first sign-in.");setDraft({displayName:"",email:"",role:"Waiter",temporaryPin:""});setShowCreate(false);await loadBranch(selected);
 }catch(e){if(createdUser)await deleteUser(createdUser).catch(()=>undefined);setError(e instanceof Error?e.message:"Could not create staff account.");}finally{setSaving(false);}}
 async function staffAction(uid:string,action:string){setSaving(true);setError("");try{const ref=doc(firestore,"users",uid);if(action==="deactivate"||action==="activate"){await updateDoc(ref,{active:action==="activate"});setNotice(action==="activate"?"Staff account activated.":"Staff account deactivated. They will be blocked at their next sign-in.");}else if(action==="reset-pin"){const person=staff.find(s=>s.uid===uid);if(!person?.email)throw new Error("Staff email address is missing.");await sendPasswordResetEmail(provisioningAuth,person.email);setNotice("Password reset email sent. Staff can use it to set a new six-digit PIN.");}setPinReset(null);await loadBranch(selected);}catch(e){setError(e instanceof Error?e.message:"Staff update failed.");}finally{setSaving(false);}}
 async function savePrice(item:MenuRow){setSaving(true);setError("");try{const price=Number(priceDraft[item.id]);if(!Number.isFinite(price)||price<0)throw new Error("Enter a valid price.");await updateDoc(doc(firestore,"menuItems",item.id),{price,updatedAt:new Date().toISOString(),updatedBy:user!.uid});setMenu(p=>p.map(m=>m.id===item.id?{...m,price}:m));setNotice("Price updated for "+item.name+".");}catch(e){setError(e instanceof Error?e.message:"Price update failed. Check the menu document branch permissions.");}finally{setSaving(false);}}
 const nav=[{id:"overview",label:"Overview",icon:BarChart3},{id:"staff",label:"Staff",icon:Users},{id:"menu",label:"Menu & prices",icon:Utensils},{id:"sales",label:"Sales",icon:Store},{id:"expenses",label:"Expenses & stock",icon:Receipt}] as const;
 return <main style={{minHeight:"100vh",background:"#080b09",color:"#f3f7f4",fontFamily:"Arial,sans-serif",padding:18}}>
  <header style={{maxWidth:1120,margin:"0 auto",display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,borderBottom:"1px solid #26352b",paddingBottom:16}}>
   <div><div style={{color:"#a4e6ae",fontSize:11,letterSpacing:2,fontWeight:700}}>VILLAGE KITCHEN · DIRECTOR</div><h1 style={{margin:"7px 0 0",fontSize:25}}>Director dashboard</h1></div>
   <button onClick={logout} style={secondary}><LogOut size={16}/> Sign out</button>
  </header>
  <section style={{maxWidth:1120,margin:"22px auto"}}>
   <p style={{color:"#aab7ad"}}>Welcome, {profile.displayName||"Director"}. Select a restaurant to manage its staff, menu, prices and available records.</p>
   {!selected?<div style={{...panel,marginTop:18}}>{loading?"Loading restaurants…":"No restaurant branches found in Firestore."}</div>:<>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",margin:"20px 0"}}>
     <div style={{display:"flex",gap:10,alignItems:"center"}}><Building2 color="#a4e6ae"/><select aria-label="Select restaurant" value={selected} onChange={e=>setSelected(e.target.value)} style={{...field,minWidth:220}}>{branches.map(b=><option key={b.id} value={b.id}>{b.name||branchNames[b.id]||b.id}</option>)}</select></div>
     <button onClick={()=>void loadBranch(selected)} style={secondary}><RefreshCw size={15}/> Refresh restaurant data</button>
    </div>
    <nav style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:18}}>{nav.map(n=>{const Icon=n.icon;return <button key={n.id} onClick={()=>setSection(n.id)} style={{...(section===n.id?primary:secondary),padding:"10px 13px"}}><Icon size={15}/>{n.label}</button>})}</nav>
    {error&&<div role="alert" style={{...panel,borderColor:"#7d403c",color:"#ffaaa4",marginBottom:14}}>{error}</div>}
    {notice&&<div role="status" style={{...panel,color:"#a4e6ae",marginBottom:14}}>{notice}</div>}
    {loading&&<p style={{color:"#aab7ad"}}>Refreshing restaurant records…</p>}
    {section==="overview"&&<><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
      {[["Today's recorded sales",money(todaySales)],["All recorded paid sales",money(sales)],["Recorded expenses",money(expenseTotal)],["Staff accounts",String(staff.length)]].map(([label,value])=><article key={label} style={panel}><div style={{color:"#aab7ad",fontSize:12}}>{label}</div><div style={{fontSize:24,fontWeight:700,marginTop:10}}>{value}</div></article>)}
     </div><div style={{...panel,marginTop:14,lineHeight:1.7,color:"#aab7ad"}}><ShieldCheck color="#a4e6ae" size={18}/> These figures are calculated from records currently present in the online Firestore collections. The staff POS is not yet connected to the central Wi-Fi server, so these figures are not a complete live sales report until that later stage is built.</div></>}
    {section==="staff"&&<div style={panel}>
     <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h2 style={{margin:"0 0 5px"}}>Staff accounts</h2><p style={{margin:0,color:"#aab7ad",fontSize:13}}>Accounts assigned to {branch?.name||branchNames[selected]||selected}</p></div><button style={primary} onClick={()=>setShowCreate(v=>!v)}><Plus size={16}/> Add staff</button></div>
     {showCreate&&<form onSubmit={createStaff} style={{marginTop:18,padding:15,border:"1px solid #35453a",borderRadius:12,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
      <label style={{fontSize:12,color:"#aab7ad"}}>Full name<input required value={draft.displayName} onChange={e=>setDraft(p=>({...p,displayName:e.target.value}))} style={{...field,marginTop:6}}/></label>
      <label style={{fontSize:12,color:"#aab7ad"}}>Email address<input required type="email" value={draft.email} onChange={e=>setDraft(p=>({...p,email:e.target.value}))} style={{...field,marginTop:6}}/></label>
      <label style={{fontSize:12,color:"#aab7ad"}}>Role<select value={draft.role} onChange={e=>setDraft(p=>({...p,role:e.target.value}))} style={{...field,marginTop:6}}><option>Waiter</option><option>Manager</option></select></label>
      <label style={{fontSize:12,color:"#aab7ad"}}>Temporary six-digit PIN<input required inputMode="numeric" type="password" maxLength={6} value={draft.temporaryPin} onChange={e=>setDraft(p=>({...p,temporaryPin:e.target.value.replace(/\D/g,"").slice(0,6)}))} style={{...field,marginTop:6}}/></label>
      <div style={{gridColumn:"1/-1",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><button disabled={saving} style={primary}>{saving?"Creating…":"Create staff account"}</button><span style={{fontSize:12,color:"#aab7ad"}}>Staff must change this PIN on first sign-in. Share it privately.</span></div>
     </form>}
     <div style={{overflowX:"auto",marginTop:18}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["STAFF","EMAIL","ROLE","STATUS","ACTIONS"].map(x=><th key={x} style={{textAlign:"left",padding:11,borderBottom:"1px solid #35453a",color:"#aab7ad"}}>{x}</th>)}</tr></thead><tbody>{staff.map(s=><tr key={s.uid}><td style={{padding:11,borderBottom:"1px solid #26352b"}}>{s.displayName||"Staff member"}</td><td style={{padding:11,borderBottom:"1px solid #26352b"}}>{s.email}</td><td style={{padding:11,borderBottom:"1px solid #26352b"}}>{s.role}</td><td style={{padding:11,borderBottom:"1px solid #26352b",color:s.active?"#a4e6ae":"#ffaaa4"}}>{s.active?"Active":"Inactive"}</td><td style={{padding:11,borderBottom:"1px solid #26352b"}}><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button style={secondary} onClick={()=>void staffAction(s.uid,"reset-pin")}><KeyRound size={14}/> Send PIN reset email</button><button style={secondary} onClick={()=>void staffAction(s.uid,s.active?"deactivate":"activate")}><Power size={14}/>{s.active?"Disable":"Enable"}</button></div></td></tr>)}</tbody></table>{!staff.length&&<p style={{color:"#aab7ad",padding:10}}>No staff accounts assigned to this restaurant yet.</p>}</div>
     {pinReset&&<div style={{marginTop:14,padding:14,border:"1px solid #52634f",borderRadius:10}}><b>Set a temporary PIN</b><input aria-label="New temporary PIN" inputMode="numeric" type="password" maxLength={6} value={pinReset.pin} onChange={e=>setPinReset(p=>p?{...p,pin:e.target.value.replace(/\D/g,"").slice(0,6)}:p)} style={{...field,margin:"10px 0"}}/><div style={{display:"flex",gap:8}}><button style={primary} disabled={saving||pinReset.pin.length!==6} onClick={()=>void staffAction(pinReset.uid,"reset-pin",pinReset.pin)}>Reset PIN</button><button style={secondary} onClick={()=>setPinReset(null)}>Cancel</button></div></div>}
    </div>}
    {section==="menu"&&<div style={panel}><h2 style={{marginTop:0}}>Menu and price control</h2><p style={{color:"#aab7ad",fontSize:13}}>Edit online menu records for this restaurant. Existing staff-device menu data is not yet synchronised.</p><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["ITEM","CATEGORY","PRICE (₦)","SAVE"].map(x=><th key={x} style={{textAlign:"left",padding:10,borderBottom:"1px solid #35453a",color:"#aab7ad"}}>{x}</th>)}</tr></thead><tbody>{menu.map(m=><tr key={m.id}><td style={{padding:10,borderBottom:"1px solid #26352b"}}>{m.name}</td><td style={{padding:10,borderBottom:"1px solid #26352b"}}>{m.category||"—"}</td><td style={{padding:10,borderBottom:"1px solid #26352b"}}><input aria-label={"Price for "+m.name} inputMode="decimal" value={priceDraft[m.id]??""} onChange={e=>setPriceDraft(p=>({...p,[m.id]:e.target.value}))} style={{...field,maxWidth:150}}/></td><td style={{padding:10,borderBottom:"1px solid #26352b"}}><button style={secondary} disabled={saving} onClick={()=>void savePrice(m)}><Save size={14}/> Save</button></td></tr>)}</tbody></table>{!menu.length&&<p style={{color:"#aab7ad",padding:10}}>No online menu records found for this branch yet.</p>}</div></div>}
    {section==="sales"&&<div style={panel}><h2 style={{marginTop:0}}>Sales records</h2><p style={{color:"#aab7ad",fontSize:13}}>Paid orders currently stored online for this branch.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginBottom:16}}><div style={panel}><span style={{color:"#aab7ad",fontSize:12}}>All recorded paid sales</span><h2>{money(sales)}</h2></div><div style={panel}><span style={{color:"#aab7ad",fontSize:12}}>Paid orders</span><h2>{paidOrders.length}</h2></div></div><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["ORDER","DATE","STATUS","PAYMENT","AMOUNT"].map(x=><th key={x} style={{textAlign:"left",padding:10,borderBottom:"1px solid #35453a",color:"#aab7ad"}}>{x}</th>)}</tr></thead><tbody>{orders.map(o=><tr key={o.id}><td style={{padding:10,borderBottom:"1px solid #26352b"}}>{o.id}</td><td style={{padding:10,borderBottom:"1px solid #26352b"}}>{String(o.createdAt||o.date||"—").slice(0,19)}</td><td style={{padding:10,borderBottom:"1px solid #26352b"}}>{o.status||"—"}</td><td style={{padding:10,borderBottom:"1px solid #26352b"}}>{o.payment||"—"}</td><td style={{padding:10,borderBottom:"1px solid #26352b"}}>{money(Number(o.amount??o.total??o.totalAmount??0))}</td></tr>)}</tbody></table>{!orders.length&&<p style={{color:"#aab7ad",padding:10}}>No online order records found.</p>}</div></div>}
    {section==="expenses"&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:12}}><div style={panel}><h2 style={{marginTop:0}}>Expenses</h2><h2>{money(expenseTotal)}</h2>{expenses.map(e=><p key={e.id} style={{borderBottom:"1px solid #26352b",paddingBottom:8}}>{e.title||e.description||"Expense"} · {money(Number(e.amount||0))}</p>)}{!expenses.length&&<p style={{color:"#aab7ad"}}>No online expense records found.</p>}</div><div style={panel}><h2 style={{marginTop:0}}>Inventory</h2><h2>{inventory.length} items</h2>{inventory.map(i=><p key={i.id} style={{borderBottom:"1px solid #26352b",paddingBottom:8}}>{i.name||"Stock item"} · {i.qty??i.quantity??"—"} {i.unit||""}</p>)}{!inventory.length&&<p style={{color:"#aab7ad"}}>No online inventory records found.</p>}</div></div>}
   </>}
   <div style={{marginTop:20,color:"#829187",fontSize:11,lineHeight:1.6}}>Director access is separate and online-only. Staff permissions and branch assignments are checked against Firebase profiles. Central Wi-Fi ordering, offline branch sync and Bluetooth printing remain in the next project stage.</div>
  </section>
 </main>;
}
export default function DirectorPage(){return <AuthGate allowedRoles={["Director"]}><DirectorWorkspace/></AuthGate>;}
