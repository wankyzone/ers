import type { NextResponse } from "next/server.js";

export function copyResponseCookies(
  source: NextResponse,
  destination: NextResponse,
) {
  for (const cookie of source.cookies.getAll()) {
    const { name, value, ...options } = cookie;
    destination.cookies.set(name, value, options);
  }
}
