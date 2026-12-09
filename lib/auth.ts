import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { query } from "@/lib/db";

export type ManagerPermissions = { menuAdd?:boolean; menuEdit?:boolean; menuPrice?:boolean; menuRemove?:boolean; menuAvailability?:boolean; inventoryAdjust?:boolean };
export type SessionUser = { id:string; email:string; displayName:string; role:"Director"|"Manager"|"Waiter"; branchId:string|null; mustChangePin:boolean; permissions?:ManagerPermissions };
const COOKIE = "vk_session";
const TTL = 60 * 60 * 12;
function secret(){const s=process.env.AUTH_SECRET;if(!s||s.length<32)throw new Error("AUTH_SECRET must be configured with at least 32 characters.");return s;}
function sign(value:string){return createHmac("sha256",secret()).update(value).digest("base64url");}
export function createSessionToken(user:SessionUser){const payload=Buffer.from(JSON.stringify({...user,exp:Math.floor(Date.now()/1000)+TTL})).toString("base64url");return payload+"."+sign(payload);}
export function verifySessionToken(token:string):SessionUser|null{
 try{const [payload,signature]=token.split(".");if(!payload||!signature)return null;const expected=Buffer.from(sign(payload));const actual=Buffer.from(signature);if(expected.length!==actual.length||!timingSafeEqual(expected,actual))return null;const data=JSON.parse(Buffer.from(payload,"base64url").toString());if(data.exp<Date.now()/1000)return null;return data as SessionUser;}catch{return null;}
}
export async function setSessionCookie(token:string){const jar=await cookies();jar.set(COOKIE,token,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:TTL});}
export async function clearSessionCookie(){const jar=await cookies();jar.delete(COOKIE);}
export async function getSession():Promise<SessionUser|null>{const jar=await cookies();const token=jar.get(COOKIE)?.value;return token?verifySessionToken(token):null;}
export async function requireSession(roles?:SessionUser["role"][]){const session=await getSession();if(!session)throw new Error("Please sign in again.");const result=await query("SELECT active,role,branch_id,email,display_name,must_change_pin,permissions FROM vk_users WHERE id=$1",[session.id]);const row=result.rows[0];if(!row?.active)throw new Error("This account is inactive.");const role=String(row.role) as SessionUser["role"];if(role!==session.role)throw new Error("Your account permissions changed. Sign in again.");if(roles&&!roles.includes(role))throw new Error("You do not have permission to perform this action.");return {...session,email:String(row.email),displayName:String(row.display_name),role,branchId:row.branch_id==null?null:String(row.branch_id),mustChangePin:Boolean(row.must_change_pin),permissions:(row.permissions||{}) as ManagerPermissions};}
export function publicUser(row:any):SessionUser{return{id:String(row.id),email:row.email,displayName:row.display_name,role:row.role,branchId:row.branch_id,mustChangePin:Boolean(row.must_change_pin),permissions:(row.permissions||{}) as ManagerPermissions};}
