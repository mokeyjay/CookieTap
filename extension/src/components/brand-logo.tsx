import { cn } from '@/lib/utils'

export function BrandLogo({ className }: { className?: string }) {
  // Logo 旁已有产品名称，隐藏装饰图片以免屏幕阅读器重复朗读。
  return (
    <img
      src="/logo.png"
      width={256}
      height={256}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn('size-6 shrink-0 object-contain', className)}
    />
  )
}
