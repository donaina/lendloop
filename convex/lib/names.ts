/** People on the other side of a loan only ever see a first name. */
export function firstName(user: { name: string } | null): string {
  return user?.name.split(/\s+/)[0] || "A neighbour";
}
