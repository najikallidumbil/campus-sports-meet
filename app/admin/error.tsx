'use client'
export default function ErrorPage({reset}:{reset:()=>void}){return <section role="alert"><h2>This section could not be loaded</h2><button onClick={reset}>Try again</button></section>}
