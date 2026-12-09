import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
export async function GET(){try{await requireSession(["Director"]);return NextResponse.json({branches:[{id:"village-kitchen-1",name:"Village Kitchen 1",active:true},{id:"village-kitchen-2",name:"Village Kitchen 2",active:true}]});}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Director access required."},{status:401});}}
