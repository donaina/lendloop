import type { Metadata } from "next";
import { ToolsBoard } from "@/components/tools-board";

export const metadata: Metadata = { title: "Tools | LendLoop" };

export default function Page() {
  return <ToolsBoard />;
}
