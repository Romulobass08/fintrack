import { readFileSync } from 'node:fs'
import { z } from 'zod'

export const databaseEnv = z.object({
  DB_PROFILE: z.enum(['local', 'tidb']).default('local'),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().min(1).refine(value => !value.startsWith('<')),
  DB_TLS_CA_FILE: z.string().trim().min(1).optional(),
}).superRefine((env, ctx) => {
  const host = env.DB_HOST
  const localHost = host === 'mysql' || host === 'localhost'
  const remoteHostname = /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host) && /[a-z]/i.test(host)
  if (env.DB_PROFILE === 'local' ? !localHost : !remoteHostname) {
    ctx.addIssue({ code: 'custom', path: ['DB_HOST'], message: 'Hostname incompatível com o perfil.' })
  }
  if (env.DB_PROFILE === 'tidb' && !env.DB_TLS_CA_FILE) {
    ctx.addIssue({ code: 'custom', path: ['DB_TLS_CA_FILE'], message: 'Indique a CA do TiDB Cloud.' })
  }
})

export function databaseOptions(env: z.infer<typeof databaseEnv>) {
  const caPath = env.DB_TLS_CA_FILE ?? 'certs/mysql/ca.pem'
  let ca: Buffer
  try {
    ca = readFileSync(caPath)
    if (!ca.length) throw new Error()
  } catch {
    throw Object.assign(new Error('Não foi possível ler a CA do banco de dados.'), {
      code: 'DB_CA_FILE_UNREADABLE',
    })
  }
  return {
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    timezone: 'Z',
    allowPublicKeyRetrieval: false,
    ssl: { ca, rejectUnauthorized: true, verifyIdentity: true, minVersion: 'TLSv1.2' as const },
  }
}
