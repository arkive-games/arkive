import type { AxiosAdapter } from "axios"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { CoreClient } from "./client"
import { consumeResetToken } from "./resetLink"
import { createLocalTokenStorage } from "./storage"
import { AuthError, type AuthTransport, type TokenStorage, type User } from "./types"

/**
 * loading  — the initial session probe has not finished. Distinct from
 *            anonymous so the top bar can avoid flashing "Sign in" at a user
 *            who is in fact signed in.
 * anonymous — probe finished, nobody signed in.
 * authenticated — probe finished, `user` is populated.
 */
export type AuthStatus = "loading" | "anonymous" | "authenticated"

/**
 * Global flag injected by `frontend/scripts/prerender.mjs` into its build-time
 * browser context so AuthProvider renders neutral, non-interactive identity
 * controls without probing live cookies from a loopback snapshot server.
 */
export const ARKIVE_PRERENDER_GLOBAL = "__ARKIVE_PRERENDER__" as const

function isPrerenderRuntime(): boolean {
  return Boolean((globalThis as Record<string, unknown>)[ARKIVE_PRERENDER_GLOBAL])
}

/**
 * Authoritative session-identity state for persistence layers:
 * - prerender     — build-time static snapshot; no network probe runs, identity
 *                   controls stay neutral and disabled, and no session error or
 *                   loading toast is baked into public HTML.
 * - pending       — runtime `GET /users/me` probe is in flight; owner is not yet known.
 * - authenticated — confirmed signed-in user (`user` is populated).
 * - anonymous     — confirmed guest (auth disabled, explicit 401, or explicit logout).
 * - unknown       — `GET /users/me` failed without confirming anonymity (network error
 *                   or 5xx); keep `status === "anonymous"` for header browsing chrome
 *                   while preventing persistence layers from writing to guest storage.
 */
export type AuthSessionState = "prerender" | "pending" | "authenticated" | "anonymous" | "unknown"

export interface AuthContextValue {
  status: AuthStatus
  sessionState: AuthSessionState
  user: User | null
  /** Last failure, for surfaces that render errors outside the dialog. */
  error: AuthError | null
  client: CoreClient

  /**
   * Token from an emailed reset link, or null.
   *
   * Read here rather than in the account control for three reasons the control
   * cannot satisfy: the provider is always mounted, so the token is stripped
   * from the URL even for a visitor who is already signed in and therefore
   * renders no control at all; several controls can mount at once (meta renders
   * a mobile and a desktop one, hidden from each other by CSS, so both effects
   * run), and whichever happened to run first would otherwise consume the token
   * from under the others; and claiming becomes explicit rather than a race.
   */
  pendingResetToken: string | null
  /** Clears the pending token, e.g. once the reset dialog has been dismissed. */
  clearPendingResetToken(): void
  /**
   * False when no API is configured. Exposed so the account control can hide
   * itself rather than every host repeating the check at the call site.
   */
  enabled: boolean

  login(email: string, password: string): Promise<User>
  register(input: { name: string; email: string; password: string; altcha: string }): Promise<User>
  logout(): Promise<void>
  refresh(options?: { preserveOnError: boolean; expectedUserId: string }): Promise<void>
  clearError(): void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export interface AuthProviderProps {
  /**
   * Origin plus module prefix, e.g. `https://api.arkive.games/api/v1/core`.
   * Passed in rather than read from import.meta.env so this package stays
   * environment-agnostic and testable, matching how the other shared packages
   * take injected adapters.
   */
  baseUrl: string
  /**
   * `cookie` on the *.arkive.games sites, where an httpOnly cookie gives SSO
   * across every game and cannot be read by script. `bearer` inside a Bilibili
   * Toy, where that cookie is third-party and blocked.
   */
  transport?: AuthTransport
  storage?: TokenStorage
  /**
   * When false the provider stays anonymous and performs no requests. Lets a
   * host disable auth entirely — a Toy build without a configured API, say —
   * without conditionally mounting the provider and breaking hook order.
   */
  enabled?: boolean
  /** Answers requests instead of the network. Injectable for tests. */
  adapter?: AxiosAdapter
  /**
   * Build-time static snapshot mode. Defaults to the global flag injected by
   * `prerender.mjs`. When true (and `enabled` is true), the provider skips the
   * initial `/users/me` network probe and holds a neutral disabled state
   * (`status: "loading"`, `sessionState: "prerender"`).
   */
  prerender?: boolean
  children: ReactNode
}

export function AuthProvider({
  baseUrl,
  transport = "cookie",
  storage,
  enabled = true,
  adapter,
  prerender,
  children,
}: AuthProviderProps) {
  const isPrerender = enabled && (prerender ?? isPrerenderRuntime())
  const client = useMemo(
    () =>
      new CoreClient({
        baseUrl,
        transport,
        storage: transport === "bearer" ? (storage ?? createLocalTokenStorage()) : storage,
        adapter,
      }),
    [baseUrl, transport, storage, adapter],
  )

  const [status, setStatus] = useState<AuthStatus>(enabled ? "loading" : "anonymous")
  const [sessionState, setSessionState] = useState<AuthSessionState>(
    !enabled ? "anonymous" : isPrerender ? "prerender" : "pending",
  )
  const [user, setUser] = useState<User | null>(null)
  const [error, setError] = useState<AuthError | null>(null)
  const userRef = useRef<User | null>(null)

  // Read once, on the first render of the provider, so the credential leaves the
  // address bar immediately whatever the page goes on to render.
  const [pendingResetToken, setPendingResetToken] = useState<string | null>(() =>
    enabled && !isPrerender ? consumeResetToken() : null,
  )

  // Guards against a resolved probe writing state after unmount, and against
  // an older probe overwriting a newer one when baseUrl changes.
  const generation = useRef(0)

  const probe = useCallback(async (options?: { preserveOnError: boolean; expectedUserId: string }) => {
    if (!enabled) {
      userRef.current = null
      setStatus("anonymous")
      setSessionState("anonymous")
      setUser(null)
      return
    }
    if (isPrerender) {
      userRef.current = null
      setStatus("loading")
      setSessionState("prerender")
      setUser(null)
      return
    }
    const mine = ++generation.current
    if (!options?.preserveOnError && !userRef.current) {
      setSessionState("pending")
    }
    try {
      const found = await client.currentUserOrNull()
      if (mine !== generation.current) {
        if (options?.preserveOnError) throw new Error('Account refresh superseded')
        return
      }
      if (options && found?.id !== options.expectedUserId) throw new Error('Account changed during save')
      userRef.current = found
      setUser(found)
      setStatus(found ? "authenticated" : "anonymous")
      setSessionState(found ? "authenticated" : "anonymous")
    } catch (caught) {
      if (options?.preserveOnError) throw caught
      if (mine !== generation.current) return
      // A failed probe is not a failed login. `status` degrades to anonymous so
      // header chrome still shows a sign-in button without alarming visitors, while
      // `sessionState` stays "unknown" so persistence layers never misattribute
      // writes to guest storage or guess a prior account.
      userRef.current = null
      setUser(null)
      setStatus("anonymous")
      setSessionState("unknown")
    }
  }, [client, enabled, isPrerender])

  useEffect(() => {
    void probe()
    return () => {
      // Invalidate any in-flight probe so it cannot set state after unmount.
      generation.current++
    }
  }, [probe])

  const login = useCallback(
    async (email: string, password: string) => {
      setError(null)
      try {
        const signedIn = await client.login(email, password)
        generation.current++
        userRef.current = signedIn
        setUser(signedIn)
        setStatus("authenticated")
        setSessionState("authenticated")
        return signedIn
      } catch (caught) {
        const failure = asAuthError(caught)
        setError(failure)
        throw failure
      }
    },
    [client],
  )

  const register = useCallback(
    async (input: { name: string; email: string; password: string; altcha: string }) => {
      setError(null)
      try {
        const created = await client.register(input)
        // Registration does not open a session, so sign in with the credentials
        // just used. Otherwise the user completes a form and is still anonymous,
        // which reads as a failure.
        await client.login(input.email, input.password)
        generation.current++
        userRef.current = created
        setUser(created)
        setStatus("authenticated")
        setSessionState("authenticated")
        return created
      } catch (caught) {
        const failure = asAuthError(caught)
        setError(failure)
        throw failure
      }
    },
    [client],
  )

  const logout = useCallback(async () => {
    setError(null)
    // Cleared before the request resolves: the user asked to sign out, and the
    // UI should reflect that immediately rather than after a round trip.
    generation.current++
    userRef.current = null
    setUser(null)
    setStatus("anonymous")
    setSessionState("anonymous")
    try {
      await client.logout()
    } catch {
      // Already signed out locally; a failed server call changes nothing the
      // user can act on.
    }
  }, [client])

  // Stable identities, not inline arrows in the memo below. The memo rebuilds
  // whenever `error` changes, so an inline clearError was a new function on every
  // failed login — and AccountDialog's reset effect depends on it, so the effect
  // re-ran and wiped the message the instant it appeared: a wrong password looked
  // like nothing had happened at all.
  const clearError = useCallback(() => setError(null), [])
  const clearPendingResetToken = useCallback(() => setPendingResetToken(null), [])

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      sessionState,
      user,
      error,
      client,
      enabled,
      login,
      register,
      logout,
      refresh: probe,
      pendingResetToken,
      clearPendingResetToken,
      clearError,
    }),
    [
      status,
      sessionState,
      user,
      error,
      client,
      enabled,
      pendingResetToken,
      login,
      register,
      logout,
      probe,
      clearPendingResetToken,
      clearError,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used inside an <AuthProvider>")
  }
  return context
}

/** Returns null instead of throwing, for chrome that may render without auth. */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext)
}

function asAuthError(caught: unknown): AuthError {
  if (caught instanceof AuthError) return caught
  return new AuthError("UnknownError", caught instanceof Error ? caught.message : String(caught))
}
