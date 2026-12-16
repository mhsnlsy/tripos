"use client";
import { Compass } from "lucide-react";
import { enterDemo, exitDemo, useDemo } from "../lib/demo";
import { Button } from "./ui";

/** A strip across the top while the demo is on, so nobody mistakes sample data for their own. */
export function DemoBanner() {
  const demo = useDemo();
  if (!demo) return null;
  return (
    <div className="demo-bar" role="status">
      <span className="demo-dot" aria-hidden />
      <p><b>Demo</b><span className="long">Sample places, collections and trips. Changes stay in this tab and reset when you reload.</span><span className="short">Sample data, nothing is saved</span></p>
      <span className="spacer" />
      <Button size="sm" onClick={() => exitDemo("/profile?mode=signup")}>Create account</Button>
      <Button variant="ghost" size="sm" onClick={() => exitDemo()}>Exit demo</Button>
    </div>
  );
}

/** Opens the demo from any signed-out screen. */
export function DemoButton({ variant = "secondary", size, label = "Explore the demo" }: { variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "lg"; label?: string }) {
  return <Button variant={variant} size={size} onClick={() => enterDemo()}><Compass size={size === "lg" ? 16 : 14} /> {label}</Button>;
}
