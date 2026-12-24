import assert from 'node:assert/strict'
import { test } from 'node:test'
import { productionConfigIssues } from './production-config.js'

test('produção exige origens HTTPS, cookie Secure e endpoint oficial do TiDB Cloud', () => {
  const config = {
    webOrigin: 'https://fintrack.example.com',
    appOrigin: 'https://api.example.com',
    secureCookie: true,
    databaseProfile: 'tidb',
    databaseHost: 'gateway.example.tidbcloud.com',
  }
  assert.deepEqual(productionConfigIssues(config), [])
  assert.deepEqual(productionConfigIssues({
    ...config, secureCookie: false, webOrigin: 'http://localhost:5174',
    appOrigin: 'https://api.example.com/api', databaseProfile: 'local', databaseHost: 'localhost',
  }), ['COOKIE_SECURE', 'DB_PROFILE', 'DB_HOST', 'WEB_ORIGIN', 'APP_ORIGIN'])
  assert.deepEqual(productionConfigIssues({...config, databaseHost: 'spoofed-tidbcloud.com'}), ['DB_HOST'])
})
