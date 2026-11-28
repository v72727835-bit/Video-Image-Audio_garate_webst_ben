import { NextResponse } from "next/server";
import { JobError } from "./jobs";
import { TimeoutError } from "./providers";

export function errorResponse(e: unknown) {
  if (e instanceof JobError) {
    return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
  }
  if (e instanceof TimeoutError) {
    return NextResponse.json(
      { error: "The provider took too long. Your credits were returned.", code: "timeout" },
      { status: 504 }
    );
  }
  const msg = e instanceof Error ? e.message : "Something went wrong";
  return NextResponse.json({ error: msg }, { status: 500 });
}
