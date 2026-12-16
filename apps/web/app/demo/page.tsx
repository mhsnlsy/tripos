"use client";
import { useEffect } from "react";
import { LoadingState } from "../../components/ui";
import { enterDemo } from "../../lib/demo";

/** A shareable way in: /demo opens the sample account straight away. */
export default function DemoPage() {
  useEffect(() => enterDemo("/"), []);
  return <div className="page"><LoadingState label="Opening the demo" /></div>;
}
