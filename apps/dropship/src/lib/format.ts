export function rs(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : `Rs. ${Number(n).toLocaleString()}`;
}
