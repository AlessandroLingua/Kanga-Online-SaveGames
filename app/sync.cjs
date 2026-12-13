const { snapshot, assert, hash } = require('./vault.cjs')
const initial = 'Principale'
function brief(row) {
  if (!row) return null
  const { files, nonce, v, ...info } = row
  return info
}
function compare(vault, game, local) {
  const { gid, slot = initial, base } = game
  const heads = vault.heads(gid, slot)
  const latest = heads[0]
  const ids = heads.map((r) => r.id).sort()
  const token = hash(JSON.stringify([slot, base, local.digest, ids]))
  const previous = vault.records.get(base)
  let status
  if (!latest) status = base ? 'missing' : local.count ? 'upload' : 'empty'
  else if (heads.length > 1) status = 'conflict'
  else if (latest.digest === local.digest) status = 'synced'
  else if (!base && !local.count) status = 'download'
  else if (!previous || !local.count || !vault.descendant(latest, base)) status = 'conflict'
  else if (base === latest.id || previous.digest === latest.digest) status = 'upload'
  else if (previous.digest === local.digest) status = 'download'
  else status = 'conflict'
  return { status, token, heads: heads.map(brief), local: brief(local), previous: brief(previous) }
}
class Sync {
  constructor(vault, device, guard = async () => {}, recovery) {
    Object.assign(this, { vault, device, guard, recovery })
  }
  async inspect(game) {
    const local = await snapshot(game.root)
    return compare(this.vault, game, local)
  }
  async run(game, { action = 'sync', token, value, source, automatic = false } = {}) {
    const { vault, device, guard } = this
    const { root, slot = initial, gid } = game
    await guard(game)
    const local = await snapshot(root)
    const view = compare(vault, game, local)
    const { heads, status } = view
    const ids = heads.map((r) => r.id)
    if (token)
      assert(token === view.token, 'Versioni cambiate. Ricontrolla i salvataggi prima di scegliere.')
    if (action === 'sync' && (status === 'conflict' || status === 'missing' || status === 'empty'))
      return view
    if (action === 'sync' && status === 'synced') {
      game.base = ids[0]
      return compare(vault, game, local)
    }
    if (automatic && (Date.now() - local.mtime < 20000 || (!game.base && status === 'download')))
      return view
    const publish = (note, parents = ids) =>
      vault.publish(game, slot, local, device, note, parents, root)
    const safeText = () => {
      const text = value?.trim()
      assert(text && text.length <= 60, 'Usa un nome da 1 a 60 caratteri.')
      return text
    }
    let chosen, decision
    // Publish a resolution only after verifying the selected files.
    const select = (pick, note, parents) => {
      chosen = pick
      decision = () => vault.publish(game, slot, pick, device, note, parents)
    }
    if (action === 'resolve') {
      assert(token && status === 'conflict', 'Confronto scaduto. Ricarica le versioni.')
      if (value === 'local') chosen = await publish('Scelto il salvataggio locale')
      else {
        assert(ids.includes(value), 'Versione non più disponibile.')
        const pick = vault.records.get(value)
        const parents = [...ids]
        if (local.count && !heads.some((h) => h.digest === local.digest)) {
          const saved = await publish(
            'Copia locale prima della scelta',
            game.base && vault.records.has(game.base) ? [game.base] : [],
          )
          parents.push(saved.id)
        }
        select(pick, 'Scelta versione di ' + pick.device, parents)
      }
    } else {
      assert(
        !['conflict', 'missing'].includes(status),
        'Risolvi prima il conflitto o verifica il collegamento.',
      )
      if (action === 'sync') {
        if (status === 'upload')
          chosen = await publish(game.base ? 'Aggiornamento' : 'Primo salvataggio')
        else chosen = vault.records.get(ids[0])
      } else if (action === 'checkpoint') {
        assert(status !== 'download', 'Sincronizza prima di creare una versione.')
        chosen = await publish(safeText())
      } else if (action === 'create' || action === 'switch') {
        assert(
          token && ['synced', 'upload', 'empty'].includes(status),
          'Sincronizza prima di cambiare profilo.',
        )
        const next = safeText()
        const targets = vault.heads(gid, next)
        if (action === 'create') {
          assert(
            !vault.list(gid).some((r) => r.slot.toLowerCase() === next.toLowerCase()) &&
              next.toLowerCase() !== slot.toLowerCase(),
            'Nome già in uso.',
          )
        } else
          assert(
            targets.length === 1 && next !== slot,
            'Profilo non disponibile o con versioni in conflitto.',
          )
        if (status === 'upload') await publish('Copia prima del cambio profilo')
        chosen =
          action === 'create'
            ? await vault.publish(game, next, local, device, 'Copia di ' + slot, [], root)
            : targets[0]
      } else if (action === 'restore') {
        assert(token, 'Riapri la cronologia.')
        const archive =
          source === 'recovery' ? this.recovery : source === 'offline' ? this.offline : vault
        const pick = archive?.records.get(value)
        assert(pick && pick.gid === gid, 'Versione non disponibile.')
        const parents = [...ids]
        if (status === 'upload') parents.push((await publish('Prima del ripristino')).id)
        if (archive !== vault) {
          for (const f of pick.files) {
            const name = f.hash + '.gz'
            if (!vault.store.names.has(name))
              await vault.store.put(name, await archive.store.get(name, f.size + 1048576))
          }
        }
        select(pick, 'Ripristino · ' + pick.id.slice(0, 8), parents)
      } else throw Error('Azione sconosciuta.')
    }
    if (chosen.digest !== local.digest) {
      if (this.recovery && local.count) {
        await this.recovery.publish(game, slot, local, device, 'Copia di sicurezza locale', [], root)
      }
      await vault.restore(root, chosen, local, () => guard(game, true))
    }
    if (decision) chosen = await decision()
    game.base = chosen.id
    game.slot = chosen.slot
    return compare(vault, game, await snapshot(root))
  }
}
module.exports = { Sync, compare, initial, brief }
