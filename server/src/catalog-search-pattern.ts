export function catalogSearchPattern(query: string): string {
  return '%' + query.replace(/[!%_]/g, (character) => '!' + character) + '%';
}
