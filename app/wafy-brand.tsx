export function IconLogo({
  className = 'brand-icon-logo',
  alt = 'Campus Sports Meet'
}: {
  className?: string
  alt?: string
}) {
  return (
    <img
      src="/brand/campus-sports-icon.png"
      alt={alt}
      width={1024}
      height={1024}
      decoding="async"
      className={className}
    />
  )
}

export function FullLogo({
  className = 'brand-full-logo',
  alt = 'Campus Sports Meet — The Will to Prevail',
  priority = false
}: {
  className?: string
  alt?: string
  priority?: boolean
}) {
  return (
    <img
      src="/brand/campus-sports-logo-full.png"
      alt={alt}
      width={1024}
      height={858}
      decoding="async"
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : undefined}
      className={className}
    />
  )
}

export function BrandMark() {
  return <IconLogo className="brand-icon-logo" alt="" />
}

export function TrackPrint() {
  return (
    <div className="hero-logo-stage">
      <FullLogo className="hero-official-logo" priority />
    </div>
  )
}
