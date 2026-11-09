import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionCookieOptions } from "./session";

export function attachSessionCookie(
  res: NextResponse,
  token: string,
  appUrl: string,
): NextResponse {
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions(appUrl));
  return res;
}

export function clearSessionCookie(res: NextResponse, appUrl: string): NextResponse {
  res.cookies.set(SESSION_COOKIE, "", { ...sessionCookieOptions(appUrl), maxAge: 0 });
  return res;
}
