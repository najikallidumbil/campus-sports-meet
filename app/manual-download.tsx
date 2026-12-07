export default function ManualDownload({className}:{className?:string}) {
  return (
    <a href="/campus-sports-handbook-2026.pdf" download="Campus Sports Meet Handbook 2026.pdf" className={className}>
      Download sports handbook (PDF)
    </a>
  )
}
