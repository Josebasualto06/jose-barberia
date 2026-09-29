import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { safeNextPath } from "@/lib/safe-redirect";

import type { Database } from "./database.types";

const PROTECTED_PREFIXES = ["/app"];
const AUTH_PAGES = ["/login", "/signup"];

function isProtected(pathname: string): boolean {
  return PROTECTED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Refresca la sesión de Supabase en cada request y hace redirecciones
 * "optimistas" de UX. NO es la capa de autorización: esa es RLS en la BD.
 */
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          // Evita que un CDN cachee una respuesta con la cookie de sesión de otro usuario.
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    },
  );

  // getClaims verifica la firma del JWT; getSession() solo leería la cookie sin verificarla.
  const { data } = await supabase.auth.getClaims();
  const isAuthenticated = Boolean(data?.claims.sub);
  const { pathname, search } = request.nextUrl;

  if (!isAuthenticated && isProtected(pathname)) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", safeNextPath(`${pathname}${search}`));
    return redirectKeepingSession(loginUrl, response);
  }

  if (isAuthenticated && AUTH_PAGES.includes(pathname)) {
    return redirectKeepingSession(new URL("/app", request.url), response);
  }

  return response;
}

const NO_CACHE_HEADERS = ["cache-control", "expires", "pragma"];

// Solo cookies y headers anti-caché: NextResponse.next() agrega headers internos
// (x-middleware-*) que no deben viajar en un redirect.
function redirectKeepingSession(url: URL, sessionResponse: NextResponse): NextResponse {
  const redirect = NextResponse.redirect(url);
  sessionResponse.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
  NO_CACHE_HEADERS.forEach((key) => {
    const value = sessionResponse.headers.get(key);
    if (value) redirect.headers.set(key, value);
  });
  return redirect;
}
