"use client";
import AuthGate,{useAuthSession} from "@/components/AuthGate";
import {useCallback,useEffect,useState} from "react";
import {LogOut,RefreshCw,Building2,Users,BarChart3,Utensils,Receipt,ShieldCheck,Plus,Power,KeyRound,Save,ArrowLeft,Store} from "lucide-react";

type BranchRow={id:string;name:string;branchCode?:string;active?:boolean};
type StaffRow={uid:string;displayName?:string;email?:string;role:string;branchId:string;active:boolean;permissions?:{menuAdd?:boolean;menuEdit?:boolean;menuPrice?:boolean;menuRemove?:boolean;menuAvailability?:boolean;inventoryAdjust?:boolean}};
type MenuRow={id:string;name:string;category?:string;price:number;available?:boolean;branchId:string;trackStock?:boolean;stockQty?:number;reorderQty?:number};
type DataRow={id:string;[key:string]:any};
const branchNames:Record<string,string>={"village-kitchen-1":"Village Kitchen 1","village-kitchen-2":"Village Kitchen 2"};
const money=(n:number)=>"₦"+Math.round(n||0).toLocaleString("en-NG");
const panel:React.CSSProperties={background:"#1b1e1c",border:"1px solid #343a36",borderRadius:16,padding:18};
const field:React.CSSProperties={width:"100%",minHeight:44,padding:"10px 12px",borderRadius:9,border:"1px solid #383e3a",background:"#202321",color:"#f1f4f1",boxSizing:"border-box"};
const primary:React.CSSProperties={background:"#08c65a",color:"#07150c",border:0,borderRadius:9,padding:"11px 14px",fontWeight:700,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:7};
const secondary:React.CSSProperties={background:"#202321",color:"#e6ece7",border:"1px solid #383e3a",borderRadius:9,padding:"10px 12px",cursor:"pointer",display:"inline-flex",alignItems:"center",gap:7};
function DirectorWorkspace(){
 const {profile,logout}=useAuthSession();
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
 const [groupPriceDraft,setGroupPriceDraft]=useState<Record<string,string>>({});
 const branch=branches.find(b=>b.id===selected);
 const api=useCallback(async(path:string,init:RequestInit={})=>{
  const response=await fetch(path,{...init,credentials:"same-origin",headers:{"Content-Type":"application/json",...init.headers}});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Request failed.");return data;
 },[]);
 const loadBranches=useCallback(async()=>{
  setLoading(true);setError("");
  try{const data=await api("/api/director/branches");const list=data.branches as BranchRow[];setBranches(list);if(!selected&&list.length)setSelected(list[0].id);}
  catch(e){setError(e instanceof Error?e.message:"Could not load restaurant branches from Neon.");}
  finally{setLoading(false);}
 },[selected,api]);
 const loadBranch=useCallback(async(id:string)=>{
  if(!id)return;setLoading(true);setError("");
  try{const data=await api("/api/director/workspace?branchId="+encodeURIComponent(id));setStaff(data.staff||[]);setMenu(data.menu||[]);setOrders(data.orders||[]);setExpenses(data.expenses||[]);setInventory(data.inventory||[]);setPriceDraft(Object.fromEntries((data.menu||[]).map((item:MenuRow)=>[item.id,String(item.price??0)])));setGroupPriceDraft(Object.fromEntries(Object.entries(data.categoryPrices||{}).map(([k,v])=>[k,String(v)])));}
  catch(e){setError(e instanceof Error?e.message:"Could not load restaurant data from Neon.");}
  finally{setLoading(false);}
 },[api]);
 useEffect(()=>{void loadBranches();},[loadBranches]);
 useEffect(()=>{if(selected)void loadBranch(selected);},[selected,loadBranch]);
 const paidOrders=orders.filter(o=>o.payment==="Paid"&&o.status!=="Cancelled");
 const sales=paidOrders.reduce((s,o)=>s+Number(o.amount??o.total??o.totalAmount??0),0);
 const expenseTotal=expenses.reduce((s,e)=>s+Number(e.amount??0),0);
 const today=new Date().toISOString().slice(0,10);
 const todaySales=paidOrders.filter(o=>String(o.createdAt||o.date||"").slice(0,10)===today).reduce((s,o)=>s+Number(o.amount??o.total??o.totalAmount??0),0);
 async function createStaff(e:React.FormEvent){
  e.preventDefault();if(!selected)return;setSaving(true);setError("");
  try{
   if(!/^\d{6}$/.test(draft.temporaryPin))throw new Error("Enter a six-digit temporary PIN.");
   const result=await api("/api/director/staff",{method:"POST",body:JSON.stringify({...draft,branchId:selected})});
   setNotice(result.message||"Staff account created. Share the temporary PIN privately; staff must change it at first sign-in.");
   setDraft({displayName:"",email:"",role:"Waiter",temporaryPin:""});setShowCreate(false);await loadBranch(selected);
  }catch(e){setError(e instanceof Error?e.message:"Could not create staff account.");}
  finally{setSaving(false);}
 }
 async function staffAction(uid:string,action:string){
  setSaving(true);setError("");
  try{
   let temporaryPin="";
   if(action==="reset-pin"){
    const entered=window.prompt("Enter a new temporary six-digit PIN for this staff member:");
    if(entered===null)return;
    temporaryPin=entered.trim();
    if(!/^\d{6}$/.test(temporaryPin))throw new Error("Enter exactly six digits.");
   }
   const result=await api("/api/director/staff",{method:"PATCH",body:JSON.stringify({uid,action,temporaryPin})});
   setNotice(result.message||"Staff account updated.");setPinReset(null);await loadBranch(selected);
  }catch(e){setError(e instanceof Error?e.message:"Staff update failed.");}
  finally{setSaving(false);}
 }
 async function updateManagerPermission(staffer:StaffRow,key:string,value:boolean){
  setSaving(true);setError("");
  try{
   const permissions={...(staffer.permissions||{}),[key]:value};
   const result=await api("/api/director/staff",{method:"PATCH",body:JSON.stringify({uid:staffer.uid,action:"permissions",permissions})});
   setStaff(p=>p.map(x=>x.uid===staffer.uid?{...x,permissions}:x));
   setNotice(result.message||"Manager permissions updated.");
  }catch(e){setError(e instanceof Error?e.message:"Could not update Manager permissions.");}
  finally{setSaving(false);}
 }
 async function saveGroupPrice(category:string){setSaving(true);setError("");try{const price=Number(groupPriceDraft[category]);if(!Number.isFinite(price)||price<0)throw new Error("Enter a valid group price.");await api("/api/director/workspace",{method:"PATCH",body:JSON.stringify({branchId:selected,category,price})});setMenu(items=>items.map(m=>m.category?.toLowerCase()===category.toLowerCase()?{...m,price}:m));setNotice(category+" price applied to every item in the group.");}catch(e){setError(e instanceof Error?e.message:"Could not update group price.");}finally{setSaving(false);}}
 async function savePrice(item:MenuRow){setSaving(true);setError("");try{const price=Number(priceDraft[item.id]);if(!Number.isFinite(price)||price<0)throw new Error("Enter a valid price.");await api("/api/director/workspace",{method:"PATCH",body:JSON.stringify({branchId:selected,itemId:item.id,price})});setMenu(p=>p.map(m=>m.id===item.id?{...m,price}:m));setNotice("Price updated for "+item.name+".");}catch(e){setError(e instanceof Error?e.message:"Price update failed.");}finally{setSaving(false);}}
 const nav=[{id:"overview",label:"Overview",icon:BarChart3},{id:"staff",label:"Staff",icon:Users},{id:"menu",label:"Menu & prices",icon:Utensils},{id:"sales",label:"Sales",icon:Store},{id:"expenses",label:"Expenses & stock",icon:Receipt}] as const;
 return <main style={{minHeight:"100vh",background:"#101110",color:"#f1f4f1",fontFamily:"Arial,sans-serif",padding:18}}>
  <header style={{maxWidth:1120,margin:"0 auto",display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,borderBottom:"1px solid #343a36",paddingBottom:16}}>
   <div><div style={{color:"#58df89",fontSize:11,letterSpacing:2,fontWeight:700}}>VILLAGE KITCHEN · DIRECTOR</div><h1 style={{margin:"7px 0 0",fontSize:25}}>Director dashboard</h1></div>
   <button onClick={logout} style={secondary}><LogOut size={16}/> Sign out</button>
  </header>
  <section style={{maxWidth:1120,margin:"22px auto"}}>
   <p style={{color:"#a2aaa5"}}>Welcome, {profile.displayName||"Director"}. Select a restaurant to manage its staff, menu, prices and available records.</p>
   {!selected?<div style={{...panel,marginTop:18}}>{loading?"Loading restaurants…":"No restaurant branches are configured in Neon."}</div>:<>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap",margin:"20px 0"}}>
     <div style={{display:"flex",gap:10,alignItems:"center"}}><Building2 color="#12865c"/><select aria-label="Select restaurant" value={selected} onChange={e=>setSelected(e.target.value)} style={{...field,minWidth:220}}>{branches.map(b=><option key={b.id} value={b.id}>{b.name||branchNames[b.id]||b.id}</option>)}</select></div>
     <button onClick={()=>void loadBranch(selected)} style={secondary}><RefreshCw size={15}/> Refresh restaurant data</button>
    </div>
    <nav style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:18}}>{nav.map(n=>{const Icon=n.icon;return <button key={n.id} onClick={()=>setSection(n.id)} style={{...(section===n.id?primary:secondary),padding:"10px 13px"}}><Icon size={15}/>{n.label}</button>})}</nav>
    {error&&<div role="alert" style={{...panel,borderColor:"#7d403c",color:"#ffaaa4",marginBottom:14}}>{error}</div>}
    {notice&&<div role="status" style={{...panel,color:"#12865c",marginBottom:14}}>{notice}</div>}
    {loading&&<p style={{color:"#718078"}}>Refreshing restaurant records…</p>}
    {section==="overview"&&<><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12}}>
      {[["Today's recorded sales",money(todaySales)],["All recorded paid sales",money(sales)],["Recorded expenses",money(expenseTotal)],["Staff accounts",String(staff.length)]].map(([label,value])=><article key={label} style={panel}><div style={{color:"#718078",fontSize:12}}>{label}</div><div style={{fontSize:24,fontWeight:700,marginTop:10}}>{value}</div></article>)}
     </div><div style={{...panel,marginTop:14,lineHeight:1.7,color:"#718078"}}><ShieldCheck color="#12865c" size={18}/> These figures are calculated from records currently present in the Neon PostgreSQL. The staff POS is not yet connected to the central Wi-Fi server, so these figures are not a complete live sales report until that later stage is built.</div></>}
    {section==="staff"&&<div style={panel}>
     <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10,flexWrap:"wrap"}}><div><h2 style={{margin:"0 0 5px"}}>Staff accounts</h2><p style={{margin:0,color:"#718078",fontSize:13}}>Accounts assigned to {branch?.name||branchNames[selected]||selected}</p></div><button style={primary} onClick={()=>setShowCreate(v=>!v)}><Plus size={16}/> Add staff</button></div>
     {showCreate&&<form onSubmit={createStaff} style={{marginTop:18,padding:15,border:"1px solid #383e3a",borderRadius:12,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
      <label style={{fontSize:12,color:"#718078"}}>Full name<input required value={draft.displayName} onChange={e=>setDraft(p=>({...p,displayName:e.target.value}))} style={{...field,marginTop:6}}/></label>
      <label style={{fontSize:12,color:"#718078"}}>Email address<input required type="email" value={draft.email} onChange={e=>setDraft(p=>({...p,email:e.target.value}))} style={{...field,marginTop:6}}/></label>
      <label style={{fontSize:12,color:"#718078"}}>Role<select value={draft.role} onChange={e=>setDraft(p=>({...p,role:e.target.value}))} style={{...field,marginTop:6}}><option>Waiter</option><option>Manager</option></select></label>
      <label style={{fontSize:12,color:"#718078"}}>Temporary six-digit PIN<input required inputMode="numeric" type="password" maxLength={6} value={draft.temporaryPin} onChange={e=>setDraft(p=>({...p,temporaryPin:e.target.value.replace(/\D/g,"").slice(0,6)}))} style={{...field,marginTop:6}}/></label>
      <div style={{gridColumn:"1/-1",display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><button disabled={saving} style={primary}>{saving?"Creating…":"Create staff account"}</button><span style={{fontSize:12,color:"#718078"}}>Staff must change this PIN on first sign-in. Share it privately.</span></div>
     </form>}
     <div style={{overflowX:"auto",marginTop:18}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["STAFF","EMAIL","ROLE","MANAGER PERMISSIONS","STATUS","ACTIONS"].map(x=><th key={x} style={{textAlign:"left",padding:11,borderBottom:"1px solid #dce6df",color:"#718078"}}>{x}</th>)}</tr></thead><tbody>{staff.map(s=><tr key={s.uid}><td style={{padding:11,borderBottom:"1px solid #e4ebe6"}}>{s.displayName||"Staff member"}</td><td style={{padding:11,borderBottom:"1px solid #e4ebe6"}}>{s.email}</td><td style={{padding:11,borderBottom:"1px solid #e4ebe6"}}>{s.role}</td><td style={{padding:11,borderBottom:"1px solid #e4ebe6",minWidth:260}}>{s.role==="Manager"?<div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(110px,1fr))",gap:7}}>{[["menuAdd","Add items"],["menuEdit","Edit items"],["menuPrice","Change prices"],["menuRemove","Remove items"],["menuAvailability","Availability"],["inventoryAdjust","Adjust stock"]].map(([key,label])=><label key={key} style={{display:"flex",gap:5,alignItems:"center",fontSize:11,color:"#718078"}}><input type="checkbox" checked={Boolean(s.permissions?.[key as keyof NonNullable<StaffRow["permissions"]>])} disabled={saving||!s.active} onChange={e=>void updateManagerPermission(s,key,e.target.checked)}/>{label}</label>)}</div>:<span style={{color:"#829187"}}>Waiter access only</span>}</td><td style={{padding:11,borderBottom:"1px solid #e4ebe6",color:s.active?"#12865c":"#ffaaa4"}}>{s.active?"Active":"Inactive"}</td><td style={{padding:11,borderBottom:"1px solid #e4ebe6"}}><div style={{display:"flex",gap:6,flexWrap:"wrap"}}><button style={secondary} onClick={()=>void staffAction(s.uid,"reset-pin")}><KeyRound size={14}/> Reset PIN</button><button style={secondary} onClick={()=>void staffAction(s.uid,s.active?"deactivate":"activate")}><Power size={14}/>{s.active?"Disable":"Enable"}</button></div></td></tr>)}</tbody></table>{!staff.length&&<p style={{color:"#718078",padding:10}}>No staff accounts assigned to this restaurant yet.</p>}</div>

    </div>}
    {section==="menu"&&<div style={panel}><h2 style={{marginTop:0}}>Menu and price control</h2><p style={{color:"#718078",fontSize:13}}>Set one price for an entire food group, then override individual special items below. Drinks are managed by the bar category.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:10,margin:"14px 0"}}>{Array.from(new Set(["Soup","Swallow","Protein","Rice","Drinks",...menu.map(m=>m.category||"Other")])).map(category=><div key={category} style={{border:"1px solid #dce6df",borderRadius:10,padding:12}}><label style={{fontSize:12,color:"#718078"}}>{category} group price<input inputMode="decimal" value={groupPriceDraft[category]??""} onChange={e=>setGroupPriceDraft(v=>({...v,[category]:e.target.value}))} placeholder="Enter one price" style={{...field,marginTop:6}}/></label><button style={{...secondary,marginTop:8}} disabled={saving} onClick={()=>void saveGroupPrice(category)}>Apply to group</button></div>)}</div><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["ITEM","CATEGORY","PRICE (₦)","SAVE"].map(x=><th key={x} style={{textAlign:"left",padding:10,borderBottom:"1px solid #dce6df",color:"#718078"}}>{x}</th>)}</tr></thead><tbody>{menu.map(m=><tr key={m.id}><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}>{m.name}</td><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}>{m.category||"—"}{m.trackStock&&<div style={{fontSize:11,color:Number(m.stockQty||0)<=Number(m.reorderQty||0)?"#ffaaa4":"#718078"}}>Stock {m.stockQty??0} · alert at {m.reorderQty??0}</div>}</td><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}><input aria-label={"Price for "+m.name} inputMode="decimal" value={priceDraft[m.id]??""} onChange={e=>setPriceDraft(p=>({...p,[m.id]:e.target.value}))} style={{...field,maxWidth:150}}/></td><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}><button style={secondary} disabled={saving} onClick={()=>void savePrice(m)}><Save size={14}/> Save</button></td></tr>)}</tbody></table>{!menu.length&&<p style={{color:"#718078",padding:10}}>No online menu records found for this branch yet.</p>}</div></div>}
    {section==="sales"&&<div style={panel}><h2 style={{marginTop:0}}>Sales records</h2><p style={{color:"#718078",fontSize:13}}>Paid orders currently stored online for this branch.</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginBottom:16}}><div style={panel}><span style={{color:"#718078",fontSize:12}}>All recorded paid sales</span><h2>{money(sales)}</h2></div><div style={panel}><span style={{color:"#718078",fontSize:12}}>Paid orders</span><h2>{paidOrders.length}</h2></div></div><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}><thead><tr>{["ORDER","DATE","STATUS","PAYMENT","AMOUNT"].map(x=><th key={x} style={{textAlign:"left",padding:10,borderBottom:"1px solid #dce6df",color:"#718078"}}>{x}</th>)}</tr></thead><tbody>{orders.map(o=><tr key={o.id}><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}>{o.id}</td><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}>{String(o.createdAt||o.date||"—").slice(0,19)}</td><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}>{o.status||"—"}</td><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}>{o.payment||"—"}</td><td style={{padding:10,borderBottom:"1px solid #e4ebe6"}}>{money(Number(o.amount??o.total??o.totalAmount??0))}</td></tr>)}</tbody></table>{!orders.length&&<p style={{color:"#718078",padding:10}}>No online order records found.</p>}</div></div>}
    {section==="expenses"&&<div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:12}}><div style={panel}><h2 style={{marginTop:0}}>Expenses</h2><h2>{money(expenseTotal)}</h2>{expenses.map(e=><p key={e.id} style={{borderBottom:"1px solid #e4ebe6",paddingBottom:8}}>{e.title||e.description||"Expense"} · {money(Number(e.amount||0))}</p>)}{!expenses.length&&<p style={{color:"#718078"}}>No online expense records found.</p>}</div><div style={panel}><h2 style={{marginTop:0}}>Inventory</h2><h2>{inventory.length} items</h2>{inventory.map(i=><p key={i.id} style={{borderBottom:"1px solid #e4ebe6",paddingBottom:8}}>{i.name||"Stock item"} · {i.qty??i.quantity??"—"} {i.unit||""}</p>)}{!inventory.length&&<p style={{color:"#718078"}}>No online inventory records found.</p>}</div></div>}
   </>}
   <div style={{...panel,marginTop:14}}><h3 style={{marginTop:0}}>Low-stock menu alerts</h3>{menu.filter(m=>m.trackStock&&Number(m.stockQty??0)<=Number(m.reorderQty??0)).length?menu.filter(m=>m.trackStock&&Number(m.stockQty??0)<=Number(m.reorderQty??0)).map(m=><div key={m.id} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"9px 0",borderBottom:"1px solid #e4ebe6"}}><b>{m.name}</b><span style={{color:"#ffaaa4"}}>{m.stockQty??0} remaining · alert at {m.reorderQty??0}</span></div>):<p style={{color:"#718078"}}>No tracked menu items are currently at their low-stock level.</p>}</div><div style={{marginTop:20,color:"#829187",fontSize:11,lineHeight:1.6}}>Director access is separate and online-only. Staff permissions and branch assignments are checked against Neon-backed accounts. Central Wi-Fi ordering, offline branch sync and Bluetooth printing remain in the next project stage.</div>
  </section>
 </main>;
}
export default function DirectorPage(){return <AuthGate allowedRoles={["Director"]}><DirectorWorkspace/></AuthGate>;}
