const fs = require('node:fs')
const yaml = require('js-yaml')
const zlib = require('node:zlib')
const url =
  'https://raw.githubusercontent.com/mtkennerly/ludusavi-manifest/refs/heads/data/data/manifest.yaml'

async function build() {
  const res = await fetch(url)
  if (!res.ok) throw Error(res.statusText)
  const manifest = yaml.load(await res.text())
  const catalog = []
  for (const [title, entry] of Object.entries(manifest)) {
    if (entry.alias) continue
    const paths = Object.entries(entry.files || {})
      .filter(
        ([, rule]) =>
          rule.tags?.includes('save') &&
          (!rule.when || rule.when.some((w) => !w.os || w.os === 'windows')),
      )
      .map(([file]) => file)
    catalog.push([title, entry.steam?.id || 0, Object.keys(entry.installDir || {}), paths])
  }
  fs.writeFileSync('data/catalog.json.gz', zlib.gzipSync(JSON.stringify(catalog)))
  console.log(
    catalog.length,
    'giochi,',
    catalog.filter((c) => c[3].length).length,
    'con percorsi di salvataggio',
  )
}
build()
