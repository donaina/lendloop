import type { ToolCategory } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** One solid outline per category, on a 48 by 48 grid. */
const shapes: Record<ToolCategory, string> = {
  // Hammer
  hand_tools: "M8 8h21c6 0 10 3 11 9h-8v3h-5v24h-7V20H8z",
  // Drill
  power_tools: "M5 11h25v3h6v3h8v3h-8v3h-6v3h-9l2 10h4v7H11v-7h1L10 26H5z",
  // Spade
  garden: "M17 4h14v5h-5v17h7v9c0 5-4 8-9 10-5-2-9-5-9-10v-9h7V9h-5z",
  ladders:
    "M11 4h5v6h16V4h5v40h-5v-6H16v6h-5zM16 15h16v6H16zM16 26h16v6H16z",
  // Broom
  cleaning: "M22 4h4v18h4l7 22H11l7-22h4z",
  // Tyre
  automotive:
    "M24 5a19 19 0 1 0 0 38a19 19 0 1 0 0-38zM24 15a9 9 0 1 1 0 18a9 9 0 1 1 0-18z",
  // Toolbox
  other: "M18 9h12c2 0 4 2 4 4v4h9v24H5V17h9v-4c0-2 2-4 4-4zM19 14v3h10v-3z",
};

/**
 * A tool on a shadow board: painted solid when it's there, only an outline
 * when it's out. Decorative, so always show the status in words as well.
 */
export function ToolShape(props: {
  category: ToolCategory;
  isOut?: boolean;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 48 48"
      aria-hidden="true"
      className={cn("shrink-0", props.className)}
      fillRule="evenodd"
      strokeLinejoin="round"
      {...(props.isOut
        ? {
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 1.75,
          }
        : { fill: "currentColor" })}
    >
      <path d={shapes[props.category]} />
    </svg>
  );
}
