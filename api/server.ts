import { existsSync } from 'node:fs'
import { createPool } from 'mysql2/promise'
import winston from 'winston'
import { z } from 'zod'
import { financeStore } from './finance-store.js'
import { createApp } from './app.js'
import { databaseEnv, databaseOptions } from './db-config.js'
import { diagnosticDetails } from './diagnostics.js'
import { productionConfigIssues } from './production-config.js'
import { deleteExpiredSessions, mysqlStore } from './store.js'

if (existsSync('.env')) process.loadEnvFile('.env')

const config = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  HOST: z.string().default('127.0.0.1'),
  WEB_ORIGIN: z.url(),
  APP_ORIGIN: z.url(),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  COOKIE_SECURE: z.enum(['true', 'false']).default('true'),
  ALLOW_PUBLIC_REGISTRATION: z.enum(['true', 'false']).optional(),
  DEMO_ENABLED: z.enum(['true', 'false']).optional(),
  JWT_SECRET: z.string().refine(value => Buffer.byteLength(value) >= 32 && !value.startsWith('<')),
}).safeParse(process.env)
const dbConfig = databaseEnv.safeParse(process.env)

if (!config.success || !dbConfig.success) {
  const issues = [...(config.error?.issues ?? []), ...(dbConfig.error?.issues ?? [])]
  process.stderr.write('Configuração inválida. Confira: ' + issues.map(issue => issue.path.join('.')).join(', ') + '\n')
  process.exit(1)
}

const env = config.data
const production = process.env.NODE_ENV === 'production'
if (production) {
  const issues = productionConfigIssues({
    webOrigin: env.WEB_ORIGIN,
    appOrigin: env.APP_ORIGIN,
    secureCookie: env.COOKIE_SECURE === 'true',
    databaseProfile: dbConfig.data.DB_PROFILE,
    databaseHost: dbConfig.data.DB_HOST,
  })
  if (issues.length) {
    process.stderr.write('Configuração de produção inválida. Confira: ' + issues.join(', ') + '\n')
    process.exit(1)
  }
}

let pool: ReturnType<typeof createPool>
try {
  pool = createPool({ ...databaseOptions(dbConfig.data), connectionLimit: 10, queueLimit: 30 })
} catch (error) {
  process.stderr.write(JSON.stringify({ etapa: 'mysql.configurar', ...diagnosticDetails(error) }) + '\n')
  process.exit(1)
}
const app = createApp(mysqlStore(pool), {
  secret: env.JWT_SECRET,
  finance: financeStore(pool),
  trustProxy: env.TRUST_PROXY === 'true',
  origins: production ? [env.WEB_ORIGIN] : [new URL(env.WEB_ORIGIN).origin, new URL(env.APP_ORIGIN).origin],
  secureCookie: env.COOKIE_SECURE === 'true',
  registrationEnabled: !production && env.ALLOW_PUBLIC_REGISTRATION !== 'false',
  demoEnabled: (env.DEMO_ENABLED ?? (production ? 'true' : 'false')) === 'true',
})

const server = app.listen(env.PORT, env.HOST, () => {
  process.stdout.write('API ouvindo na porta ' + env.PORT + '\n')
  cleanSessions()
})

const logger = winston.createLogger({
  format: winston.format.combine(winston.format.timestamp(), winston.format.json()),
  transports: [new winston.transports.Console()],
})
let cleanup: Promise<void> | undefined

function cleanSessions() {
  if (cleanup) return
  cleanup = deleteExpiredSessions(pool).catch(error => {
    logger.warn('Falha ao limpar sessões expiradas.', {
      etapa: 'sessoes.limpar',
      ...diagnosticDetails(error),
    })
  }).finally(() => { cleanup = undefined })
}

const cleanupTimer = setInterval(cleanSessions, 5 * 60_000)
cleanupTimer.unref()

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    clearInterval(cleanupTimer)
    server.close(async () => {
      await cleanup
      await pool.end()
    })
  })
}
