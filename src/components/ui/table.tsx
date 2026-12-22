import type { ComponentChildren, JSX } from 'preact'
import { cn } from '@/lib/utils'
type P = Record<string, unknown> & { children?: ComponentChildren }
export const Table = ({ className, ...p }: JSX.IntrinsicElements['table'] & { children?: ComponentChildren }) => (
  <div className="relative w-full overflow-auto"><table className={cn('w-full caption-bottom text-sm', className)} {...p} /></div>)
export const TableHeader = ({ className, ...p }: P) => <thead className={cn('[&_tr]:border-b', className)} {...p} />
export const TableBody = ({ className, ...p }: P) => <tbody className={cn('[&_tr:last-child]:border-0', className)} {...p} />
export const TableFooter = ({ className, ...p }: P) => <tfoot className={cn('border-t bg-muted/50 font-medium', className)} {...p} />
export const TableRow = ({ className, ...p }: P) => <tr className={cn('border-b transition-colors hover:bg-muted/50', className)} {...p} />
export const TableHead = ({ className, ...p }: P) => <th className={cn('h-12 px-4 text-left align-middle font-medium text-muted-foreground', className)} {...p} />
export const TableCell = ({ className, ...p }: P) => <td className={cn('p-4 align-middle', className)} {...p} />
export const TableCaption = ({ className, ...p }: P) => <caption className={cn('mt-4 text-sm text-muted-foreground', className)} {...p} />
