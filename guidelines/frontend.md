---
inclusion: fileMatch
fileMatchPattern: "frontend/{app,components,hooks,lib,context}/**/*"
---

# Frontend Guidelines (Next.js App Router + React + TypeScript + Tailwind CSS)

Scope: UI only. API behaviour is in `backend.md`. Each guideline has **Rule**, **Rationale**, **Example**.

## F1. Server Components by default, `"use client"` only when needed

**Rule:** A file is a Server Component unless it uses state, effects, event handlers, or browser APIs. Only those files start with `"use client"`.
**Rationale:** Server Components ship no JavaScript and can fetch with the server-only token.
**Example:** `app/page.tsx` (Dashboard) and `app/boards/[id]/page.tsx` are Server Components. `CardDetailModal.tsx`, `AddCardForm.tsx`, `app/profile/page.tsx` are Client Components.

## F2. Props interface above a default-less function component

**Rule:** Every component is a TypeScript function component with a named `<Component>Props` interface declared above it. No `any`.
**Rationale:** The interface is the contract; reviewers and the agent compose components without guessing.
**Example:** `interface BaseButtonProps { variant?: "primary" | "secondary" | "destructive" }`.

## F3. Logic in hooks, rendering in components

**Rule:** `fetch`, `setInterval`, `setTimeout`, and drag state live in `hooks/use*.ts` or `lib/`. Components call the hook and render. Every timer is cleared in the effect cleanup.
**Rationale:** Polling and drag logic become testable and a missing `clearInterval` is easy to spot.
**Example:** `hooks/useNotifications.ts` polls every 30 seconds and returns `{ unreadCount }`; `NotificationBell.tsx` only renders it.

## F4. All HTTP goes through `lib/apiClient.ts`

**Rule:** No component calls `fetch` directly. `apiClient` reads `NEXT_PUBLIC_API_BASE_URL` in the browser and `API_BASE_URL` on the server, attaches `Authorization: Bearer <token>`, unwraps `{ data }`, and throws `ApiError(statusCode, message)` for non-2xx.
**Rationale:** Base URL, auth header and error shape exist in one place.
**Example:** `await apiClient<Board[]>("/api/boards", { token })`.

## F5. Errors reach the user through `useErrorHandler`

**Rule:** Every `await apiClient(...)` is inside `try/catch` and the catch calls `handleError(e)`, which maps `ApiError.statusCode` to a `react-hot-toast` message (401, 403, 404, 409, 500, fallback). `<Toaster />` is mounted once in `app/layout.tsx`.
**Rationale:** No unhandled promise rejections, one wording per status.
**Example:** A deleted board returns 404 and the user sees "This item no longer exists."

## F6. Optimistic updates revert on error

**Rule:** State updates before the API call finish must snapshot the previous state and restore it in the `catch`.
**Rationale:** The UI must never show a move the server rejected.
**Example:** `useDragAndDrop` stores `previous = columns`, moves the card, calls `PATCH /api/cards/<id>/position`, and calls `setColumns(previous)` on error.

## F7. Tailwind only, shared base components

**Rule:** Style with Tailwind utilities, mobile first (`sm:`/`md:` add larger layouts). No inline `style={{}}`. Buttons use `BaseButton`, badges `BaseBadge`, modals `BaseModal` from `components/shared/`; never a one-off `<button className="bg-...">`.
**Rationale:** One place owns look and accessibility (focus ring, disabled state, dialog semantics).
**Example:** `<BaseButton variant="destructive" onClick={onDelete}>Delete</BaseButton>`.

## F8. Naming

**Rule:** Component files PascalCase `.tsx`; hooks camelCase starting with `use`; props `<Name>Props`; callback props `on<Event>`; booleans `is`/`has` prefix; pages are `app/<route>/page.tsx`.
**Rationale:** A reader predicts a name without searching.
**Example:** `CardDetailModal.tsx`, `useDragAndDrop.ts`, `onCardMove`, `isLoading`.

## F9. Auth state: AuthContext plus a cookie for Server Components

**Rule:** `AuthContext` holds `user` and `token` for Client Components. On login the token is also written to the `token` cookie so Server Components can read it with `cookies()`. Protected routes redirect to `/login` when the cookie is missing, and a 401 clears both and redirects.
**Rationale:** Server Components run before React state exists.
**Example:** `app/page.tsx` calls `getServerToken()` then `apiClient("/api/boards", { token })`.

## F10. Testability hooks

**Rule:** Elements that E2E tests target and that have no accessible role carry `data-testid` (`card-<id>`, `column-<id>`, `login-error`). Tests never use `waitForTimeout`.
**Rationale:** Role and test-id locators survive refactors; Playwright auto-waits.
**Example:** `<article data-testid={`card-${card.id}`}>`.
