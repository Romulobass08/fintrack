import { readdir, readFile } from 'node:fs/promises'
import { createConnection } from 'mysql2/promise'
import { diagnosticDetails } from '../api/diagnostics.js'
import { localDatabase } from './local-db.js'

async function migrate() {
  const connection = await createConnection({ ...localDatabase(), multipleStatements: true })
  try {
    const directory = new URL('../database/migrations/', import.meta.url)
    const files = (await readdir(directory)).filter(file => /^\d{3}_[a-z_]+\.sql$/.test(file)).sort()
    for (const file of files) {
      await connection.query(await readFile(new URL(file, directory), 'utf8'))
      console.log('Migração verificada: ' + file)
    }
  } finally { await connection.end() }
}

migrate().catch(error => {
  console.error('Falha na migração local.', diagnosticDetails(error))
  process.exitCode = 1
})
