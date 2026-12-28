import type { ComponentProps } from "react";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import { categories, categoryLabels } from "@/lib/labels";

export function CategorySelect({
  allLabel,
  ...props
}: ComponentProps<typeof NativeSelect> & { allLabel?: string }) {
  return (
    <NativeSelect {...props}>
      {allLabel && <NativeSelectOption value="">{allLabel}</NativeSelectOption>}
      {categories.map((category) => (
        <NativeSelectOption key={category} value={category}>
          {categoryLabels[category]}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
