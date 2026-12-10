import { NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin/session";
import { getSalesforceClient } from "@/lib/salesforce/client";
import { probeSalesforceAccess } from "@/lib/salesforce/probe";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

/** Runs after Settings has already rendered so a large report cannot block navigation. */
export async function GET() {
  if (!(await hasAdminSession())) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const client = await getSalesforceClient();
  if (!client) {
    return NextResponse.json({ connected: false });
  }

  try {
    const probe = await probeSalesforceAccess(client);
    return NextResponse.json({ connected: true, probe });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Salesforce check failed.";
    console.error("[salesforce/probe]", message);
    return NextResponse.json({ connected: true, error: message }, { status: 500 });
  }
}
