import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { ensureSchema } from "@/lib/schema";
import { requireSession } from "@/lib/auth";

// Keep the Director workspace API on the Git-connected deployment path.
// Group pricing and stock thresholds are shared by the Director and branch POS.
const valid=["village-kitchen-1","village-kitchen-2"];
const starterMenu=[
 {id:"vk1",name:"Abi soup",category:"Soup",price:3500,available:true},
 {id:"vk2",name:"Meat soup",category:"Soup",price:3500,available:true},
 {id:"vk3",name:"Oha soup",category:"Soup",price:3500,available:true},
 {id:"vk4",name:"Melon soup",category:"Soup",price:3500,available:true},
 {id:"vk5",name:"Vegetable soup",category:"Soup",price:3500,available:true},
 {id:"vk6",name:"Afang soup",category:"Soup",price:3500,available:true},
 {id:"vk7",name:"Bitterleaf soup",category:"Soup",price:3500,available:true},
 {id:"vk8",name:"Uziza soup",category:"Soup",price:3500,available:true},
 {id:"vk9",name:"White soup with chicken",category:"Soup",price:3500,available:true},
 {id:"vk10",name:"White soup with goat meat",category:"Soup",price:3500,available:true},
 {id:"vk11",name:"White soup with fresh fish",category:"Soup",price:3500,available:true},
 {id:"vk12",name:"Okra soup",category:"Soup",price:3500,available:true},
 {id:"vk13",name:"Beef",category:"Protein",price:1000,available:true},
 {id:"vk14",name:"Shaki",category:"Protein",price:1000,available:true},
 {id:"vk15",name:"Goat meat",category:"Protein",price:1000,available:true},
 {id:"vk16",name:"Mozu pipe dry fish",category:"Protein",price:0,available:true},
 {id:"vk17",name:"Dry fish",category:"Protein",price:0,available:true},
 {id:"vk18",name:"Fresh fish",category:"Protein",price:6000,available:true},
 {id:"vk19",name:"Cow head",category:"Protein",price:5500,available:true},
 {id:"vk20",name:"Cow leg",category:"Protein",price:5500,available:true},
 {id:"vk21",name:"Fufu",category:"Swallow",price:0,available:true},
 {id:"vk22",name:"Garri",category:"Swallow",price:0,available:true},
 {id:"vk23",name:"Semo",category:"Swallow",price:0,available:true},
 {id:"vk24",name:"Agidi",category:"Swallow",price:0,available:true},
 {id:"vk25",name:"Ofada rice",category:"Rice",price:30000,available:true},
 {id:"vk26",name:"Rice",category:"Rice",price:500,available:true}
];

export async function GET(request:Request){
 try{
  await ensureSchema();
  await requireSession(["Director"]);
  const branchId=new URL(request.url).searchParams.get("branchId")||"";
  if(!valid.includes(branchId))return NextResponse.json({error:"Invalid branch."},{status:400});

  // Seed the built-in starter menu only when a branch has no menu records.
  // Existing menu entries and all other workspace data remain untouched.
  await query(
   `UPDATE vk_workspaces
    SET data=jsonb_set(data,'{menu}',$1::jsonb,TRUE),updated_at=NOW()
    WHERE branch_id=$2
      AND (jsonb_typeof(data->'menu') IS DISTINCT FROM 'array'
           OR jsonb_array_length(CASE WHEN jsonb_typeof(data->'menu')='array' THEN data->'menu' ELSE '[]'::jsonb END)=0)`,
   [JSON.stringify(starterMenu),branchId]
  );

  const [w,u]=await Promise.all([
   query("SELECT data,updated_at FROM vk_workspaces WHERE branch_id=$1",[branchId]),
   query("SELECT id,email,display_name,role,branch_id,active,must_change_pin,created_at,last_login_at FROM vk_users WHERE branch_id=$1 AND role IN ('Manager','Waiter') ORDER BY created_at DESC",[branchId])
  ]);
  const data=(w.rows[0]?.data||{}) as Record<string,any>;
  return NextResponse.json({
   staff:u.rows.map(x=>({uid:x.id,email:x.email,displayName:x.display_name,role:x.role,branchId:x.branch_id,active:x.active,mustChangePin:x.must_change_pin,lastLoginAt:x.last_login_at})),
   menu:(Array.isArray(data.menu)?data.menu:[]).map((x:any)=>({...x,branchId})),
   categoryPrices:data.categoryPrices||{},
   orders:(data.orders||[]).map((x:any)=>({...x,branchId})),
   expenses:(data.expenses||[]).map((x:any)=>({...x,branchId})),
   inventory:(data.stock||[]).map((x:any)=>({...x,branchId})),
   updatedAt:w.rows[0]?.updated_at||null
  });
 }catch(e){
  return NextResponse.json({error:e instanceof Error?e.message:"Could not load branch records."},{status:401});
 }
}

export async function PATCH(request:Request){
 try{
  await ensureSchema();
  const director=await requireSession(["Director"]);
  const body=await request.json();
  const branchId=String(body.branchId||""),itemId=String(body.itemId||""),category=String(body.category||"").trim();
  const price=Number(body.price);
  if(!valid.includes(branchId)||(!itemId&&!category)||!Number.isFinite(price)||price<0)return NextResponse.json({error:"Invalid menu price update."},{status:400});
  const r=await query("SELECT data FROM vk_workspaces WHERE branch_id=$1",[branchId]);
  const data=(r.rows[0]?.data||{}) as Record<string,any>;
  const menu=Array.isArray(data.menu)?data.menu:[];
  if(category){const matches=menu.filter((x:any)=>String(x.category||"").toLowerCase()===category.toLowerCase());if(!matches.length)return NextResponse.json({error:"No menu items found in this category yet."},{status:404});for(const item of matches){item.price=price;item.updatedAt=new Date().toISOString();}data.categoryPrices={...(data.categoryPrices||{}),[category]:price};}else{const item=menu.find((x:any)=>String(x.id)===itemId);if(!item)return NextResponse.json({error:"Menu item not found in this branch."},{status:404});item.price=price;item.updatedAt=new Date().toISOString();}
  data.menu=menu;
  await query("UPDATE vk_workspaces SET data=$1::jsonb,updated_at=NOW(),updated_by=$2 WHERE branch_id=$3",[JSON.stringify(data),director.id,branchId]);
  await query("INSERT INTO vk_audit_logs(actor_id,action,branch_id,details) VALUES($1,'menu.price_updated',$2,$3::jsonb)",[director.id,branchId,JSON.stringify({itemId:itemId||null,category:category||null,price})]);
  return NextResponse.json({ok:true,message:category?"Group price applied.":"Price updated."});
 }catch(e){
  return NextResponse.json({error:e instanceof Error?e.message:"Could not update menu price."},{status:401});
 }
}
