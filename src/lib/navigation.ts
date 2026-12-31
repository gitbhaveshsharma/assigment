export const navigation = [
  { label: "Overview", href: "/" },
  { label: "Orders", href: "/orders" },
  { label: "AI workspace", href: "/ai" },
  { label: "Imports", href: "/imports" },
  { label: "Analytics", href: "/analytics" },
  { label: "Users", href: "/admin" },
] as const;

export function isCurrentPage(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
