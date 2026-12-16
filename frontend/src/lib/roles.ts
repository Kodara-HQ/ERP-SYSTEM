/** Role codes such as ACCOUNTS_OFFICER, written as people say them: "Accounts Officer". */
export function roleName(code: string): string {
  return code.split('_').filter(Boolean).map((word) => (word === 'CEO' || word === 'IT' || word === 'HR' ? word : word.charAt(0) + word.slice(1).toLowerCase())).join(' ');
}
