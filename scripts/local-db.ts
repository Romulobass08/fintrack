import { existsSync } from 'node:fs'
import { databaseEnv, databaseOptions } from '../api/db-config.js'

export function localDatabase() {
  if (existsSync('.env')) process.loadEnvFile('.env')
  if (process.env.NODE_ENV !== 'development') throw new Error('Ambiente de desenvolvimento obrigatório.')
  const env = databaseEnv.parse(process.env)
  if (env.DB_PROFILE !== 'local'
    || env.DB_HOST !== 'localhost' || env.DB_PORT !== 3308
    || env.DB_NAME !== 'fintrack_dev' || env.DB_USER !== 'fintrack') {
    throw new Error('Operação exclusiva do FinTrack local de desenvolvimento.')
  }
  return databaseOptions(env)
}
