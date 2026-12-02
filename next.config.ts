import type { NextConfig } from 'next'

const config: NextConfig = {
  experimental: {
    cpus: 2
  },
  async headers() {
    return [{source:'/:path*',headers:[
      {key:'X-Content-Type-Options',value:'nosniff'},
      {key:'Content-Security-Policy',value:"frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"}
    ]}]
  }
}
export default config
