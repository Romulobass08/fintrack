import { readdirSync, readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => ({
  ...(mode === 'vercel' ? { envDir: false, envPrefix: [] } : {}),
  plugins: [
    react(),
    {
      name: 'fintrack-chart-licenses',
      apply: 'build',
      generateBundle() {
        const notices = ['chart.js', '@kurkle/color'].map(packageName => {
          const directory = new URL(`../node_modules/${packageName}/`, import.meta.url)
          const license = readdirSync(directory).find(file => /^licen[sc]e(?:\..+)?$/i.test(file))
          if (!license) throw new Error(`Licença não encontrada no pacote ${packageName}.`)
          return packageName + '\n\n' + readFileSync(new URL(license,directory), 'utf8').trim()
        })
        this.emitFile({type:'asset',fileName:'licencas-graficos.txt',source:notices.join('\n\n')+'\n'})
      },
    },
  ],
  server: { port: 5174, strictPort: true },
}))
