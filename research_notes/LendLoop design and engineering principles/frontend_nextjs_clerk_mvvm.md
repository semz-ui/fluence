# Frontend engineering for LendLoop: Next.js 16 + Clerk Core 3 + Convex, with MVVM hooks

Research date: 2026-12-30. Installed stack: next 16.5.3, react 19.3.1, @clerk/nextjs 7.15.x, convex 1.52, Tailwind 4.3. `cacheComponents: true` and `partialPrefetching: true` are on.

## 1. What changed in Next.js 16 that matters here (proxy.ts, Cache Components, prefetching, async APIs)

### Takeaway
In Next.js 16, caching is opt-in through `"use cache"`. With `cacheComponents` on, anything that reads request data (cookies, headers, and therefore Clerk's `auth()`) has to sit inside `<Suspense>`, or the build fails. `middleware.ts` is now `proxy.ts` and runs on Node. Request APIs are async only. LendLoop should keep the static shell static and move auth reads down into small Suspense-wrapped components.

### Cited Findings
- Cache Components is "entirely opt-in". It centres on the `"use cache"` directive. "All dynamic code in any page, layout, or API route is executed at request time by default." It also completes Partial Prerendering (PPR). — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- `experimental.ppr`, the route-level `experimental_ppr` export and `experimental.dynamicIO` were removed. `dynamicIO` was renamed to `cacheComponents`. — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- `proxy.ts` replaces `middleware.ts` to "make the app's network boundary explicit". It runs on the Node.js runtime. Rename the file and the exported function to `proxy`. `middleware.ts` still exists for Edge use cases but is deprecated. — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- Sync access to `params`, `searchParams`, `cookies()`, `headers()` and `draftMode()` was removed. You must use `await`. — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- Routing changes:
  - Layout deduplication: a shared layout is downloaded once across many prefetched links.
  - Incremental prefetching: only the parts not already cached are fetched, and requests are cancelled when a link leaves the viewport.
  - Trade-off: more requests, but much smaller total transfer.
  — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- Caching APIs:
  - `revalidateTag(tag, profile)` now needs a `cacheLife` profile. The single-argument form is deprecated.
  - New `updateTag()`: Server Actions only, read-your-writes.
  - New `refresh()`: Server Actions only, refreshes uncached data.
  — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- Other changes:
  - The React Compiler is stable but off by default (`reactCompiler: true`). It uses Babel, so compiles are slower.
  - Turbopack is the default bundler.
  - The `next lint` command was removed (use ESLint directly). `@next/eslint-plugin-next` now defaults to flat config.
  - Parallel-route slots need an explicit `default.js`.
  - Node 20.9+ and TypeScript 5.1+ are required.
  — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- React 19.2 features ship with the App Router: `<ViewTransition>`, `useEffectEvent`, `<Activity>`. — [Next.js 16 blog](https://nextjs.org/blog/next-16)
- With Cache Components, "reading `cookies()` outside a boundary is a build error". Anything outside the boundary is prerendered into the static shell, provided it is static or uses `"use cache"`. A top-level `await` on the session in a layout holds the whole segment, including `{children}`, so "push it into a component inside a boundary". — [Next.js: Authentication with Cache Components (updated 2026-12-01)](https://nextjs.org/docs/app/guides/authentication-with-cache-components.md)
- Plain `use cache` and `use cache: remote` cannot call `cookies()`. `use cache: private` can read `cookies()`, `headers()` and `searchParams`, but the result is cached in the browser only. To cache on the server, read the `userId` outside, pass it in as an argument (it becomes part of the cache key), and keep the inner cached function unexported. — [Next.js auth + Cache Components guide](https://nextjs.org/docs/app/guides/authentication-with-cache-components.md)
- Cache keys and tags are stored in plain text, so never put tokens or emails in them. — [Next.js auth + Cache Components guide](https://nextjs.org/docs/app/guides/authentication-with-cache-components.md)
- Migration escape hatch: `export const instant = false` on a page or layout lets it keep blocking on the server while you migrate. — [Next.js auth + Cache Components guide](https://nextjs.org/docs/app/guides/authentication-with-cache-components.md)
- Prefetching:
  - Routes that depend on `params` or `searchParams` need `<Link prefetch={true}>` to prefetch per-link data. That requires Partial Prefetching (the `partialPrefetching` flag or `prefetch = 'partial'` on the segment).
  - Each such link costs one server invocation.
  - Keep `cacheLife` `stale` at 30 seconds or more, or the scope drops out of prefetching.
  — [Next.js auth + Cache Components guide](https://nextjs.org/docs/app/guides/authentication-with-cache-components.md)
- Common pitfall: "Trusting the client for authorization. UI checks hide elements, but they don't protect data. Re-verify the session in every Server Action and Route Handler, close to the data." — [Next.js auth + Cache Components guide](https://nextjs.org/docs/app/guides/authentication-with-cache-components.md)

### Inferences
- For LendLoop, most interactive data comes from Convex over WebSocket in client components (`useQuery`). Next's server caching (`"use cache"`, tags) therefore matters mainly for the public landing page. Don't build a parallel Next cache layer for user data that Convex already keeps reactive.
- With `partialPrefetching` on, `<Link prefetch={true}>` on many `/tools/[id]` cards would cost one server invocation per card. Use it selectively, for example on primary nav only.
- Not every LendLoop route has been audited. Any route that `await`s `auth()` at the top of a layout will block the whole segment. Prefer a `loading.tsx` file, or a small `<Suspense>`-wrapped auth component.

### Gaps
- `PageProps`/`LayoutProps` global type helpers and `next typegen` were not covered in the sources fetched. Their exact behaviour in 16.5 is unverified, so check `node_modules/next/dist/docs` locally.
- Release notes for 16.1 to 16.5 (for example, when `partialPrefetching` became a top-level flag) were not reviewed.

## 2. Clerk Core 3 / @clerk/nextjs v7: setup, `<Show>`, `auth.protect()`, route protection, Cache Components

### Takeaway
Core 3 shipped on 2026-03-03:
- It replaces `<SignedIn>`, `<SignedOut>` and `<Protect>` with `<Show>`.
- `ClerkProvider` must sit inside `<body>`.
- When `<Show>` or `auth()` is rendered on the server, it needs `<Suspense>` under `cacheComponents`.

**Critical for LendLoop:** in @clerk/nextjs 7.5.14, Clerk deprecated the very pattern the scaffold uses (`createRouteMatcher` + protecting routes in middleware). It now recommends `auth.protect()` in every page, layout, Route Handler and Server Function, enforced by an ESLint rule. `clerkMiddleware()` itself stays.

### Cited Findings
- Core 3 changes:
  - `<Protect>`, `<SignedIn>` and `<SignedOut>` are replaced by `<Show>`. It takes `when="signed-in"`, `when="signed-out"`, or a callback that receives `has` for authorization checks.
  - `ClerkProvider` "should be placed inside `<body>` rather than wrapping `<html>`".
  - Baseline `cacheComponents` support.
  - `getToken()` now throws `ClerkOfflineError` when offline instead of returning `null`.
  - Upgrade with `npx @clerk/upgrade`.
  — [Clerk changelog: Core 3](https://clerk.com/changelog/2026-03-03-core-3.md)
- Upgrade-guide mappings and requirements:
  - `<Protect role="admin">` becomes `<Show when={{ role: 'admin' }}>`. `fallback` works the same.
  - `@clerk/nextjs` needs next ≥ 15.2.3 and Node 20.9+.
  - `auth.protect()` returns 401 (not 404) for unauthenticated Server Actions.
  - During SSR, `useAuth().getToken` is now a function that throws `clerk_runtime_not_browser`. Don't rely on `if (getToken)`.
  - `getToken` proactively refreshes in the background.
  — [Clerk Core 3 upgrade guide](https://clerk.com/docs/guides/development/upgrading/upgrade-guides/core-3.md)
- In the Clerk Next.js quickstart, the file is called `proxy.ts` on Next 16+ (`middleware.ts` on 15 and below) and calls `clerkMiddleware()`. `<Show>` "reads the request", so wrap it in `<Suspense>`. Always `await auth()`. — [Clerk Next.js quickstart](https://clerk.com/docs/nextjs/getting-started/quickstart)
- On the Clerk middleware reference page:
  - `createRouteMatcher()` is marked **deprecated**: "migrate to resource-based auth checks".
  - "Middleware is not the best place to protect routes". Protect "as close to the resource as possible".
  - The recommended matcher always runs for `/(api|trpc)(.*)` and `/__clerk/(.*)`.
  — [Clerk clerkMiddleware reference](https://clerk.com/docs/reference/nextjs/clerk-middleware)
- Why `createRouteMatcher` was deprecated: Server Functions are called by ID, not by path, so path matchers can miss them. Path-parsing differences have caused bypasses, and framework middleware bypasses were disclosed in 2025.
- The replacement:
  - Call `await auth.protect()` in every `layout`, `template`, `default` and `page` file, because "layouts don't always re-render when pages do".
  - Do the same in Route Handlers and `'use server'` functions.
  - Under Cache Components, add `loading.tsx` next to protected pages.
  - Keep `export default clerkMiddleware()` and its matcher.
  - Lint with `@clerk/eslint-plugin` (`@clerk/next/require-auth-protection`, using folder globs, not URL patterns). The rule is experimental, so pin the version.
  - A bulk fixer is available: `npx --package @clerk/eslint-plugin clerk-next-fix-auth-protection --dry-run`.
  — [Clerk: Migrate away from Middleware-based auth checks](https://clerk.com/docs/guides/development/upgrading/upgrade-guides/migrate-from-create-route-matcher.md)
- `createRouteMatcher` will be removed in the next major version. It currently logs a one-time dev warning. — [Clerk migration guide](https://clerk.com/docs/guides/development/upgrading/upgrade-guides/migrate-from-create-route-matcher.md)
- The deprecation shipped in @clerk/nextjs 7.5.14. — [releases.sh summary of @clerk/nextjs 7.5.14](https://releases.sh/release/rel_apWdCekkM6iWHAr_c3M1j-clerk-nextjs-v7-5-14-deprecates-createroutematcher-for-resource-based-auth) (aggregator; consistent with Clerk docs)
- A third-party write-up references a CVE-2026-41248 `createRouteMatcher` bypass. — [Newly security post](https://newly.app/security/clerk-createroutematcher-bypass-cve-2026-41248) (not verified against the official advisory)
- Clerk rendering modes:
  - Don't wrap the whole app in `<ClerkProvider dynamic>`. Keep the root provider static and add `dynamic` only in the route layouts that need it, wrapped in `<Suspense>`.
  - Under `cacheComponents`, these need `<Suspense>`: `auth()`, `currentUser()`, server-rendered `<Show>` (not when rendered in a client component), `<ClerkProvider dynamic>`, and `<SignIn/>`/`<SignUp/>` on catch-all routes (otherwise the build fails on `usePathname()`).
  - "Place each `<Suspense>` boundary as close as possible to the component that reads auth data."
  — [Clerk: Next.js rendering modes](https://clerk.com/docs/guides/development/rendering-modes.md)
- More from the same page:
  - Using `loading.tsx` for pages that call `auth.protect()` means signed-out requests get HTTP 200 instead of 307. For a real 307, add an early redirect in `clerkMiddleware()`.
  - `auth()` and `currentUser()` cannot run inside `'use cache'`. Pass the userId or orgId in as an argument.
  — [Clerk rendering modes](https://clerk.com/docs/guides/development/rendering-modes.md)

### Inferences
- **Recommended change to the LendLoop plan:** keep `clerkMiddleware()` in `proxy.ts`, but don't rely on `createRouteMatcher` for /tools, /listings, /requests, /incoming and /admin. Instead:
  1. Put these under a route group (for example `app/(app)/...`) whose `layout.tsx` and each `page.tsx` call `await auth.protect()` (with `loading.tsx`).
  2. Add `@clerk/next/require-auth-protection`, with `protected: ['app/(app)/**']` and the landing and sign-in pages as `public`.
  3. Rely on Convex function-level `ctx.auth` checks as the real data boundary.
  
  An optional middleware redirect can stay for UX (a true 307).
- `/admin` should use `auth.protect({ role: ... })` or a `has()` check server-side, plus a role check inside every admin Convex function. `<Show when={{role:'admin'}}>` only hides UI.
- Render `<Show>` inside client components (header and nav) to avoid needing Suspense. If it is rendered from the Server Component root layout, wrap it in `<Suspense>`.

### Gaps
- The exact signature of `auth.protect()` options in v7.15 (role, permission, `unauthenticatedUrl`) was not fetched. Verify against the installed types.
- The official CVE-2026-41248 advisory was not reviewed.

## 3. Convex + Next.js + Clerk: providers, server preloading, auth tokens, loading/errors, optimistic updates

### Takeaway
Wire-up:
- Put `ClerkProvider` outside a client `ConvexClientProvider` that uses `ConvexProviderWithClerk` with `useAuth`.
- Configure `convex/auth.config.ts` with `applicationID: "convex"`.
- Gate client UI with Convex's auth state (`useConvexAuth`, `<Authenticated>`), not Clerk's.

For the public landing page, `fetchQuery` (non-reactive) or `preloadQuery` + `usePreloadedQuery` (reactive) work, but both use `no-store`, so they need Suspense under Cache Components. ViewModels should treat `undefined` as loading, map `ConvexError.data` to user messages, and use `withOptimisticUpdate` only for simple list or counter changes.

### Cited Findings
- `auth.config.ts` declares a provider with `domain: env.CLERK_JWT_ISSUER_DOMAIN` and `applicationID: "convex"`. The issuer domain is set per deployment with `npx convex env set`. Activate the Convex integration in the Clerk Dashboard. Run `npx convex dev` or `npx convex deploy` after changing providers. — [Convex docs: Clerk](https://docs.convex.dev/auth/clerk)
- `ConvexProviderWithClerk` "must be used in a Client Component". "It's important that `<ClerkProvider>` wraps `<ConvexClientProvider>`." — [Convex docs: Clerk](https://docs.convex.dev/auth/clerk)
- Use `useConvexAuth()` instead of Clerk's `useAuth()` for login state, because it confirms that the token was fetched and that the backend validated it. Components that call authenticated queries should sit under `<Authenticated>`, "Otherwise, it will throw on page load". — [Convex docs: Clerk](https://docs.convex.dev/auth/clerk)
- Clerk's `fva` claim is excluded from the Convex identity to avoid re-running queries on every token refresh. Use Clerk reverification for step-up auth. — [Convex docs: Clerk](https://docs.convex.dev/auth/clerk)
- Server-side Convex functions (Convex's server-rendering support is labelled beta):
  - `preloadQuery` (Server Component) returns an opaque `Preloaded` value. A `"use client"` component must consume it with `usePreloadedQuery` to stay reactive. `preloadedQueryResult` reads the value on the server.
  - `fetchQuery` is non-reactive.
  - `fetchMutation` and `fetchAction` are for Server Actions and Route Handlers.
  — [Convex: Next.js server rendering](https://docs.convex.dev/client/nextjs/app-router/server-rendering)
- Server-side auth: pass `{ token }` as the third argument. With Clerk, use `(await auth()).getToken()` from `@clerk/nextjs/server`, with `?? undefined` as the fallback. — [Convex: Next.js server rendering](https://docs.convex.dev/client/nextjs/app-router/server-rendering)
- Caveats of server-side preloading:
  - `preloadQuery` and `fetchQuery` use a stateless `ConvexHTTPClient`, so separate calls may see different database snapshots. Avoid multiple `preloadQuery` calls on one page.
  - `preloadQuery` uses `cache: 'no-store'`, so it can't be statically rendered.
  - The docs don't mention `cacheComponents`.
  — [Convex: Next.js server rendering](https://docs.convex.dev/client/nextjs/app-router/server-rendering)
- `useQuery` returns `undefined` while loading and re-renders on data changes. `"skip"` disables a query. — [Convex React client docs](https://docs.convex.dev/client/react)
- An experimental `useQuery_experimental` returns `status: "pending" | "success" | "error"` and doesn't throw by default. `throwOnError: true` keeps error-boundary behaviour. — [Convex React client docs](https://docs.convex.dev/client/react)
- `useMutation` returns an async function. Mutations are retried until confirmed, and each call executes only once. React renders query results from a single consistent database state. — [Convex React client docs](https://docs.convex.dev/client/react)
- `ConvexError`:
  - Throwing it aborts the mutation transaction.
  - Its payload (any Convex value, for example `{ code, message }`) is on `error.data`. Check `error instanceof ConvexError` on the client.
  - Non-ConvexError errors are redacted in prod.
  - Alternative: return union result types.
  — [Convex: Application errors](https://docs.convex.dev/functions/error-handling/application-errors)
- Optimistic updates:
  - Use `useMutation(api.x).withOptimisticUpdate((localStore, args) => …)`, reading with `localStore.getQuery` (`undefined` means not loaded) and writing with `localStore.setQuery`.
  - The update is rolled back when the server result arrives.
  - "Mutating objects inside of optimistic updates will corrupt the client's internal state", so build new arrays and objects.
  — [Convex: Optimistic updates](https://docs.convex.dev/client/react/optimistic-updates)

### Inferences
- Landing page under `cacheComponents`: the simplest option is a static hero plus a `<Suspense>`-wrapped async component that calls `fetchQuery(api.tools.publicFeatured)`. That query needs no token because it is public. If live updates on the landing page are wanted, use `preloadQuery` in that component and pass the result to a client `usePreloadedQuery` view-model.
- An alternative is to wrap a `fetchQuery` in a `'use cache'` function with `cacheLife('minutes')`, which makes the landing data part of the static shell. This trades freshness for speed and isn't covered by Convex docs, so treat it as an experiment.
- ViewModel contract suggestion:
  - Return `{ status: 'loading' | 'ready' | 'error', data, error, commands }`.
  - Derive `loading` from `useQuery(...) === undefined`.
  - Wrap each command in try/catch, mapping `ConvexError.data.code` to user-facing copy (in `model/`).
  - Keep an `isSubmitting` flag per command.
  
  This keeps Views free of Convex types.
- Query errors from `useQuery` (the stable hook) surface by throwing. Put an error boundary (an `error.tsx` route file, or a feature-level boundary) around feature screens.
- Ensure every Convex query or mutation for protected data checks `ctx.auth.getUserIdentity()`. That, not `proxy.ts`, is LendLoop's real security boundary.

### Gaps
- The official Convex docs fetched don't discuss Next 16 `cacheComponents` with `preloadQuery`. Whether `preloadQuery` in a cached scope errors or behaves is unverified.
- `usePaginatedQuery` and `useQueries` guidance was not fetched.
- Convex docs mention declaring the env var in `convex/convex.config.ts`. This newer pattern was not explored; compare it with the scaffold.

## 4. MVVM with hooks in React: benefits, criticisms, comparison with container/presentational and custom hooks, keeping it light

### Takeaway
"Hooks as ViewModels" is container/presentational done with hooks:
- A per-screen `useXViewModel` hook owns data access, state and commands.
- The View renders from props.

Its main payoff is testability (`renderHook` for the VM, props-only stories and tests for the View). The main risks are 1:1 boilerplate and false abstraction. Use it only for connected, screen-level components, not for every button.

### Cited Findings
- Ledger Live's documented MVVM pattern:
  - Each connected component gets `index.tsx` and a `use{ComponentName}ViewModel.ts` hook.
  - The suffix marks hooks "dedicated to a specific component that are not intended for reuse elsewhere".
  - The View renders from props only: no store access and no business logic.
  - The VM returns a props object (for example `title`, `items`, `isLoading`, `onRefresh`), which the exported component spreads into the View.
  — [Ledger Live: MVVM Pattern](https://developers.ledger.com/docs/ledger-live/contributing/reference/mvvm-pattern.md)
- Ledger on when to use it:
  - Use a VM for components that connect to the store or APIs, have complex logic, or are screens or major feature components.
  - Don't use one for simple presentational components, components that only receive props, or utility components such as buttons and inputs.
  - Testing: "test the View with different props without mocking hooks, and test the ViewModel logic independently."
  — [Ledger Live: MVVM Pattern](https://developers.ledger.com/docs/ledger-live/contributing/reference/mvvm-pattern.md)
- Fullstory (Jordan Hurt, 2022) compared view-model hooks with container components:
  - Separation of concerns is a "toss up". Hooks can still couple to markup "through refs, element IDs, etc."
  - Hooks' composition advantage shrinks because teams keep a 1:1 component-to-hook relationship.
  - The hook approach suits flat hierarchies with injectable or mockable side effects. Deep nested trees may favour containers.
  - Verdict: "no clear winner".
  — [Fullstory blog](https://www.fullstory.com/blog/react-hooks-a-lightweight-alternative-to-container-components/)
- Community guides describe hooks as the VM layer (Model = API or data, VM = hook, View = presentational) and test VMs with `renderHook`. They also note that MVVM "is not a standard pattern in React". — [DEV: MVVM in React using hooks and TypeScript](https://dev.to/perssondennis/how-to-use-mvvm-in-react-using-hooks-and-typescript-3o4m) (community source, lower authority)

### Inferences
- Rules to keep MVVM lightweight in LendLoop:
  1. Create a VM only at screen or feature-widget level, about one per route screen.
  2. The VM returns plain, serialisable-ish view state plus named commands (`requestLoan(toolId)`), not raw Convex hooks or documents. Formatting goes in `model/`.
  3. Views take a typed `Props = ReturnType<typeof useXViewModel>` (or an explicit interface) and stay pure, so Storybook and RTL can feed fake VM objects.
  4. A thin `index.tsx` "screen" wires VM to View, following Ledger's pattern. Server Components (page.tsx) stay outside MVVM.
  5. Don't wrap Clerk UI components (`<UserButton>`, `<SignIn>`) in VMs.
  6. Allow small Views to own trivial UI state (an open/closed toggle) with `useState`. Not every `useState` belongs in the VM.
  7. Test pyramid: VM with `renderHook` plus `ConvexReactClient` mocks or `convex-test` for backend logic, Views with RTL and fake props, plus a few end-to-end flows.
- The ESLint `no-restricted-imports` rule on `views/` (banning `convex/react`, `@clerk/nextjs` hooks and `@/convex/_generated/api`) is a good, cheap guardrail. It mirrors the enforcement in bulletproof-react's `no-restricted-paths`.
- With the React Compiler available (Next 16, opt-in), VMs need fewer manual `useMemo`/`useCallback` calls for stable command identities. Enabling it reduces VM boilerplate, at the cost of build time.

### Gaps
- Dan Abramov's 2019 note on "Presentational and Container Components" (that he no longer recommends splitting that way since hooks) could not be fetched (Medium returned 403). It is a well-known caveat, but not cited here.
- No primary Kent C. Dodds or TkDodo article on MVVM specifically was retrieved. Martin Fowler's "Presentation Model" page was not fetched in this pass.

## 5. Feature-based folder structure in 2025–2026

### Takeaway
Bulletproof-react's structure is still the reference:
- `features/<name>/` holds that feature's code.
- Shared code lives in `components/`, `hooks/` and `lib/`.
- Imports are one-way (shared → features → app), with no cross-feature imports, enforced with ESLint.

This maps directly onto LendLoop's `features/<feature>/{viewmodels,views,model}`, with Next's `app/` as the composition layer.

### Cited Findings
- "Organize most of the code within the features folder." Each feature may have `api`, `components`, `hooks`, `stores`, `types` and `utils`, but only "the ones that are necessary for the feature". — [bulletproof-react: project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)
- Features should not import from each other. Compose them at the app level. — [bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)
- Code flows in one direction, "shared -> features -> app". This is enforced with `import/no-restricted-paths` zones: no cross-feature imports, features may not import `app`, and shared folders may not import features or app. — [bulletproof-react](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)

### Inferences
- For LendLoop: `app/` (routes, Server Components, `loading.tsx`, `error.tsx`) imports `features/*/index.ts` public exports. `features/tools`, `features/requests` and `features/admin` don't import each other; shared formatting goes in `lib/` or `components/ui`. `convex/` stays the backend.
- Add a second lint zone, "features cannot import other features", next to the existing views rule.

### Gaps
- Feature-Sliced Design's 2025–2026 guidance was not fetched.

## 6. Forms and validation in React 19 / Next 16 for a Convex-mutation-backed app

### Takeaway
LendLoop's writes go through Convex mutations from the client, not Next Server Actions. So the natural form pattern is a client form whose VM calls `useMutation`, with validation shared through a schema. You can generate Convex validators from Zod (convex-helpers `zodToConvex`), but the Convex function's own `args` validators remain the source of truth for what's accepted.

### Cited Findings
- convex-helpers provides `zodToConvex` (Zod-to-Convex validator conversion), with Zod 4 support added in 2025. Wrapping args with Zod "won't ensure that the data stored in the DB matches the Zod schema". — [convex-helpers zod.ts source](https://cdn.jsdelivr.net/npm/convex-helpers@0.1.120/server/zod.ts); [Convex Stack: Zod function validation](https://stack.convex.dev/typescript-zod-function-validation)
- The third-party `zodvex` package shows one Zod schema shared between react-hook-form (`zodResolver`) and Convex `useMutation`. It is not official. — [zodvex on pkgstats](https://www.pkgstats.com/pkg:zodvex)
- Next 16's `updateTag()` and `refresh()` are Server-Action-only helpers. They're relevant only if a form goes through a Server Action (for example, using `fetchMutation`). — [Next.js 16 blog](https://nextjs.org/blog/next-16); [Convex server rendering](https://docs.convex.dev/client/nextjs/app-router/server-rendering)
- Inside a Server Action, call `auth.protect()` at the top, because Server Functions are reachable by ID regardless of route. — [Clerk migration guide](https://clerk.com/docs/guides/development/upgrading/upgrade-guides/migrate-from-create-route-matcher.md)

### Inferences
- Recommended default for LendLoop:
  - Client form state lives in the VM: field values, field errors, `isSubmitting`, and a `submit()` command.
  - Client-side validation uses a small Zod schema in `features/<f>/model/`.
  - On submit, call `useMutation`, with server-side Convex `v.*` validators plus business-rule `ConvexError({ code })`.
  - Map error codes to field or form errors in the VM.
  
  This keeps one round-trip path (WebSocket), keeps reactivity, and avoids mixing Server Actions with Convex.
- React 19's `useActionState`/`<form action>` can still wrap a client async function that calls the Convex mutation, which gives built-in pending state. Whether that's simpler than an explicit `isSubmitting` in the VM is a team choice. Keep one pattern across features.
- Keep schemas light. LendLoop's forms (tool listing, borrow request) are small, so a form library is optional. Adopt react-hook-form or TanStack Form only if forms grow.

### Gaps
- react.dev documentation for `useActionState` and `useFormStatus` was not fetched in this pass, so its exact React 19.3 semantics aren't cited.
- No official Convex guide on React 19 `useActionState` with Convex mutations was found.
- Whether convex-helpers' current Zod 4 helpers are documented in its README was not verified (search results mention "silently added" `validate`/`parse` helpers in a Discord thread).
