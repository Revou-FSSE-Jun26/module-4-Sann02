/** Browser-side token cookie so Server Components can read the JWT (see guidelines/frontend.md F9). */
export const TOKEN_COOKIE = 'token';

export function writeTokenCookie(token: string, maxAgeSeconds: number): void {
  document.cookie = `${TOKEN_COOKIE}=${encodeURIComponent(token)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`;
}

export function clearTokenCookie(): void {
  document.cookie = `${TOKEN_COOKIE}=; path=/; max-age=0; SameSite=Lax`;
}

export function readTokenCookie(): string | null {
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${TOKEN_COOKIE}=`));
  return match ? decodeURIComponent(match.slice(TOKEN_COOKIE.length + 1)) : null;
}
