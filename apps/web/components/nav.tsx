"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Compass, Home, Map, UserRound } from "lucide-react";
const items = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/collections", label: "Collections", Icon: Bookmark, also: "/collection" },
  { href: "/map", label: "Map", Icon: Map },
  { href: "/trips", label: "Trips", Icon: Compass, also: "/trip" },
  { href: "/profile", label: "Profile", Icon: UserRound },
];
export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <div className="brand">TripOS</div>
      {items.map(({ href, label, Icon, also }) => (
        <Link key={href} href={href} aria-current={path === href || path === also ? "page" : undefined}>
          <Icon size={20} strokeWidth={1.75} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
