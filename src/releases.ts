// Android versionCode = major * 10000 + minor * 100 + patch.
export function versionCode(version: unknown) {
  if (typeof version !== 'string' || !/^[1-9]\d{0,3}\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.test(version)) return 0
  const [major, minor, patch] = version.split('.').map(Number)
  return major*10000 + minor*100 + patch
}

export const releaseRepo = 'marccasals4-collab/cantus'
type Release = {
  draft?: boolean; prerelease?: boolean; tag_name?: string
  assets?: {name?: string; state?: string; browser_download_url?: string}[]
}
export function findUpdate(releases: unknown, current: number): string {
  if (!Array.isArray(releases)) throw Error('Resposta incorrecta')
  let result = ''
  for (const r of releases as Release[]) {
    if (!r || r.draft !== false || r.prerelease !== false || typeof r.tag_name !== 'string' ||
      !r.tag_name.startsWith('android-v') || !Array.isArray(r.assets)) continue
    const version = r.tag_name.slice('android-v'.length)
    const code = versionCode(version)
    if (code <= current) continue
    const name = 'Cantus-' + version + '.apk'
    const url = 'https://github.com/' + releaseRepo + '/releases/download/' + r.tag_name + '/' + name
    if (!r.assets.some(a => a?.state === 'uploaded' && a.name === name && a.browser_download_url === url)) continue
    current = code
    result = version
  }
  return result
}
