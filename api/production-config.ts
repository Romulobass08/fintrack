type DeploymentConfig = {
  webOrigin: string
  appOrigin: string
  secureCookie: boolean
  databaseProfile: string
  databaseHost: string
}

export function productionConfigIssues(config: DeploymentConfig) {
  const issues = []
  if (!config.secureCookie) issues.push('COOKIE_SECURE')
  if (config.databaseProfile !== 'tidb') issues.push('DB_PROFILE')
  if (!config.databaseHost.toLowerCase().endsWith('.tidbcloud.com')) issues.push('DB_HOST')
  for (const [key, value] of [['WEB_ORIGIN', config.webOrigin], ['APP_ORIGIN', config.appOrigin]]) {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.origin !== value) issues.push(key)
  }
  return issues
}
