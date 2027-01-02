"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bookmark, Home, Map, Plus, Route, UserRound } from "lucide-react";
import { Logo } from "./brand";
import { useCapture } from "./capture";
import { useDemo } from "../lib/demo";
import { useSession } from "../lib/supabase";

const items = [
  { href: "/", label: "Home", Icon: Home, also: ["/analysis"] },
  { href: "/collections", label: "Collections", Icon: Bookmark, also: ["/collection"] },
  { href: "/map", label: "Map", Icon: Map, also: [] },
  { href: "/trips", label: "Trips", Icon: Route, also: ["/trip"] },
];

/** Share links open without the app's navigation: the visitor may not have an account. */
const usePublic = () => ["/shared", "/ortak"].includes(usePathname());

const useActive = () => {
  const path = usePathname();
  return (href: string, also: string[] = []) => (path === href || also.includes(path) ? "page" : undefined);
};

function Me() {
  const session = useSession();
  const demo = useDemo();
  const email = session?.user.email ?? "";
  if (session === undefined) return null;
  return (
    <Link href="/profile" className="me">
      <span className="avatar">{session ? email[0] : <UserRound size={15} />}</span>
      <span>{demo ? <><strong>Demo traveller</strong><small>No account needed</small></> : session ? <><strong>{email}</strong><small>Account</small></> : <><strong>Sign in</strong><small>or create an account</small></>}</span>
    </Link>
  );
}

export function Sidebar() {
  const active = useActive();
  const capture = useCapture();
  const [mac, setMac] = useState(true);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  if (usePublic()) return null;
  return (
    <aside className="sidebar">
      <Link href="/" className="logo"><Logo /></Link>
      <button type="button" className="button secondary side-capture" onClick={capture}><Plus size={16} /> Find places <kbd>{mac ? "⌘K" : "Ctrl K"}</kbd></button>
      <nav className="navlist" aria-label="Main">
        {items.map(({ href, label, Icon, also }) => (
          <Link key={href} href={href} aria-current={active(href, also)}><Icon size={17} strokeWidth={1.8} aria-hidden />{label}</Link>
        ))}
      </nav>
      <div className="side-foot"><Me /></div>
    </aside>
  );
}

export function Topbar() {
  const session = useSession();
  if (usePublic()) return null;
  return (
    <header className="topbar">
      <Link href="/" className="logo"><Logo /></Link>
      <Link href="/profile" className="avatar" aria-label="Account">{session ? session.user.email?.[0] : <UserRound size={15} />}</Link>
    </header>
  );
}

export function Tabbar() {
  const active = useActive();
  const capture = useCapture();
  const hidden = usePublic();
  const tab = (i: number) => {
    const { href, label, Icon, also } = items[i]!;
    return <Link href={href} aria-current={active(href, also)}><Icon size={20} strokeWidth={1.8} aria-hidden />{label}</Link>;
  };
  if (hidden) return null;
  return (
    <nav className="tabbar" aria-label="Main">
      {tab(0)}{tab(1)}
      <button type="button" className="fab" onClick={capture} aria-label="Find places"><Plus size={22} /></button>
      {tab(2)}{tab(3)}
    </nav>
  );
}
