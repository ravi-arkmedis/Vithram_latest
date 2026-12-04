import { createServerClient } from '@supabase/ssr'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'

export async function updateSession(request: NextRequest) {
  const { pathname } = request.nextUrl

  // These pages are intentionally session-independent. Skipping Supabase here prevents
  // auth refresh/cookie writes from causing repeated preview navigations during HMR.
  const publicRoutes = ['/auth/login', '/auth/signup', '/auth/error']
  const isPublicRoute = publicRoutes.some(r => pathname === r || pathname.startsWith(`${r}/`))
  if (isPublicRoute) return NextResponse.next()

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          )
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          )
        },
      },
    },
  )

  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Auth callback must be able to exchange its code before the protected-route check.
  if (pathname === '/auth/callback' || pathname.startsWith('/auth/callback/')) {
    return supabaseResponse
  }

  // If not logged in and trying to access a protected route, redirect to login
  if (!user) {
    const url = request.nextUrl.clone()
    url.pathname = '/auth/login'
    return NextResponse.redirect(url)
  }

  // If logged in and trying to access auth pages, redirect to dashboard
  if (user && (pathname === '/auth/login' || pathname === '/auth/signup')) {
    const url = request.nextUrl.clone()
    url.pathname = '/dashboard'
    return NextResponse.redirect(url)
  }

  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    const blocked = await isDashboardPathBlocked(pathname, user.id)
    if (blocked) {
      const url = request.nextUrl.clone()
      url.pathname = '/dashboard/my-tasks'
      url.search = ''
      return NextResponse.redirect(url)
    }
  }

  return supabaseResponse
}

// Mirrors the sidebar rule: owners are never restricted, and a non-owner is
// restricted only once an owner has assigned them at least one screen. A
// restricted user may open assigned screens (and their sub-pages) plus My Tasks.
// Fails open on any lookup error so a database hiccup can't lock everyone out.
async function isDashboardPathBlocked(pathname: string, userId: string): Promise<boolean> {
  if (pathname === '/dashboard/my-tasks' || pathname.startsWith('/dashboard/my-tasks/')) return false

  try {
    const service = createServiceClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
    )

    const { data: rows, error } = await service
      .from('user_screen_access')
      .select('screen_key')
      .eq('user_id', userId)
    if (error || !rows || rows.length === 0) return false

    const { data: profile } = await service
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single()
    if (profile?.role === 'owner') return false

    const assigned = rows.map((r) => r.screen_key as string)
    const matches = (key: string) =>
      key === '/dashboard' ? pathname === key : pathname === key || pathname.startsWith(`${key}/`)

    // Once specific departments are assigned, only those departments open.
    const deptKeys = assigned.filter((k) => k.startsWith('/dashboard/departments/'))
    if (deptKeys.length > 0 && pathname.startsWith('/dashboard/departments/')) {
      return !deptKeys.some(matches)
    }

    // Work Center Master's sub-pages (new, [id], edit) live under /dashboard/work-center,
    // so access to the master screen must also cover that path prefix.
    const allowed = assigned.includes('/dashboard/work-center-master')
      ? [...assigned, '/dashboard/work-center']
      : assigned

    return !allowed.some(matches)
  } catch {
    return false
  }
}
