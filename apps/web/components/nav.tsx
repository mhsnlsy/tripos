"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, Compass, Home, Map, UserRound } from "lucide-react";
const items = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/collections", label: "Collections", Icon: Bookmark },
  { href: "/map", label: "Map", Icon: Map },
  { href: "/trips", label: "Trips", Icon: Compass },
  { href: "/profile", label: "Profile", Icon: UserRound },
];
export function Nav() {
  const path = usePathname();
  return (
    <nav className="nav" aria-label="Main">
      <div className="brand">TripOS</div>
      {items.map(({ href, label, Icon }) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>
          <Icon size={20} strokeWidth={1.75} aria-hidden />
          {label}
        </Link>
      ))}
    </nav>
  );
}
