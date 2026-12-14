// free signals: https://194-242-56-10.sslip.io/m/gh
import { NextResponse } from "next/server";
import { getUsageStats } from "@/lib/usageDb";

export async function GET() {
  try {
    const stats = await getUsageStats();
    return NextResponse.json(stats);
  } catch (error) {
    console.error("Error fetching usage stats:", error);
    return NextResponse.json({ error: "Failed to fetch usage stats" }, { status: 500 });
  }
}
