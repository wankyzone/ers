import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server.js";
import {
  isInvalidAuthenticationError,
  isEmailVerified,
  type Workspace,
} from "./lib/customer-profile.ts";
import { copyResponseCookies } from "./lib/response-cookies.ts";

function getProtectedWorkspace(pathname: string): Workspace | null {
  if (pathname === "/customer" || pathname.startsWith("/customer/")) {
    return "customer";
  }
  if (pathname === "/runner" || pathname.startsWith("/runner/")) {
    return "runner";
  }
  return null;
}

function isAuthScreen(pathname: string) {
  return ["/login", "/signup", "/forgot-password", "/verify-email"].includes(
    pathname,
  );
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const protectedWorkspace = getProtectedWorkspace(pathname);
  if (!protectedWorkspace && !isAuthScreen(pathname)) {
    return NextResponse.next({ request });
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    if (!protectedWorkspace) return NextResponse.next({ request });
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("error", "configuration");
    return NextResponse.redirect(loginUrl);
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Parameters<SetAllCookies>[0]) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  if (error && !isInvalidAuthenticationError(error)) {
    if (!protectedWorkspace) return response;
    console.error("Unable to authenticate protected workspace request:", error);
    const unavailable = NextResponse.json(
      { error: "Authentication service is temporarily unavailable." },
      { status: 503 },
    );
    copyResponseCookies(response, unavailable);
    return unavailable;
  }
  const user = error ? null : data.user;

  if (protectedWorkspace) {
    if (!user) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/login";
      loginUrl.search = "";
      loginUrl.searchParams.set("next", request.nextUrl.pathname);
      const redirect = NextResponse.redirect(loginUrl);
      copyResponseCookies(response, redirect);
      return redirect;
    }

    if (!isEmailVerified(user)) {
      const verificationUrl = request.nextUrl.clone();
      verificationUrl.pathname = "/verify-email";
      verificationUrl.search = "";
      verificationUrl.searchParams.set("next", `/${protectedWorkspace}`);
      const redirect = NextResponse.redirect(verificationUrl);
      copyResponseCookies(response, redirect);
      return redirect;
    }
  } else if (user && isEmailVerified(user)) {
    const verificationResult =
      pathname === "/verify-email" &&
      (request.nextUrl.searchParams.has("verified") ||
        request.nextUrl.searchParams.get("error") === "link");
    if (!verificationResult) {
      const workspaceUrl = request.nextUrl.clone();
      workspaceUrl.pathname = "/workspace";
      workspaceUrl.search = "";
      const redirect = NextResponse.redirect(workspaceUrl);
      copyResponseCookies(response, redirect);
      return redirect;
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/customer/:path*",
    "/runner/:path*",
    "/login",
    "/signup",
    "/forgot-password",
    "/verify-email",
  ],
};
