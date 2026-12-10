/** Match the administrator route segment, including React Router's default casing. */
export function isAdminPathname(pathname: string): boolean {
  return /^\/admin(?:\/|$)/i.test(pathname);
}
