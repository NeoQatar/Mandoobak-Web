import Image from 'next/image';
import { cn } from '@/lib/utils';

export function NADAuditXMark({ className }: { className?: string }) {
  return <Image src="/brand/nad-auditx.svg" alt="" width={64} height={64}
    className={cn('size-9 shrink-0', className)} />;
}

export function NADAuditxLogo({ className }: { className?: string }) {
  return <span role="img" aria-label="NAD AuditX" className={cn('nad-wordmark inline-flex items-center gap-2.5 whitespace-nowrap', className)}>
    <NADAuditXMark className="h-full max-h-12 w-auto" />
    <span className="font-semibold leading-none tracking-[-.05em]">NAD Audit<span className="nad-wordmark-x">X</span></span>
  </span>;
}
