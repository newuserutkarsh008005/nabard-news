import { SaxesParser } from 'saxes'
import { parseFragment } from 'parse5'

const clean = value => value.replace(/\s+/gu, ' ').trim()

// Never execute or resolve HTML resources. Only retain visible text, excluding active elements.
export function plainText(value) {
  if (!value) return ''
  if (value.length > 250000) throw new Error('Field too large')
  const nodes = [parseFragment(value)]
  const output = []
  while (nodes.length) {
    const node = nodes.pop()
    if (['script', 'style', 'template', 'noscript', 'svg', 'iframe', 'form', 'object', 'nav', 'aside'].includes(node.tagName)
      || node.attrs?.some(attr => attr.name === 'hidden' || (attr.name === 'aria-hidden' && attr.value === 'true'))) continue
    if (node.nodeName === '#text') output.push(node.value)
    if (node.childNodes?.length) nodes.push(...node.childNodes.reverse())
  }
  return clean(output.join(' '))
}

const fields = new Set(['title', 'link', 'guid', 'id', 'author', 'creator', 'pubdate', 'published', 'date',
  'summary', 'description', 'encoded', 'content'])

// Accept RSS channel items, RSS 1.0 RDF items and Atom entries. Reject document types and oversized feeds.
export function readFeed(xml) {
  if (typeof xml !== 'string' || Buffer.byteLength(xml) > 2_000_000 || /<!DOCTYPE/i.test(xml)) {
    throw new Error('Invalid XML')
  }
  const parser = new SaxesParser()
  const stack = []
  const entries = []
  let entry
  let field
  let root
  let channel = false
  let elements = 0
  let ignoredAt = 0
  parser.on('opentag', tag => {
    const name = tag.name.toLowerCase().split(':').at(-1)
    if (++elements > 20000 || stack.length > 48) throw new Error('Feed complexity limit')
    if (!stack.length) root = name
    stack.push(name)
    if (ignoredAt) return
    if (field && ['script','style','iframe','template','noscript','svg'].includes(name)) {
      ignoredAt = stack.length
      return
    }
    if (root === 'rss' && stack.length === 2 && name === 'channel') channel = true
    if ((stack.length === 3 && stack[1] === 'channel' && root === 'rss' && name === 'item')
      || (stack.length === 2 && ((root === 'feed' && name === 'entry') || (root === 'rdf' && name === 'item')))) {
      if (entries.length >= 500) throw new Error('Too many feed entries')
      entry = { depth: stack.length, values: Object.create(null) }
    } else if (entry && stack.length === entry.depth + 1 && fields.has(name)) {
      if (name === 'link' && tag.attributes.rel && tag.attributes.rel !== 'alternate') return
      field = { name, parts: [name === 'link' ? tag.attributes.href ?? '' : ''] }
    }
  })
  const append = value => { if (!ignoredAt && field) field.parts.push(value) }
  parser.on('text', append)
  parser.on('cdata', append)
  parser.on('closetag', () => {
    if (ignoredAt) {
      if (stack.length === ignoredAt) ignoredAt = 0
      stack.pop()
      return
    }
    if (entry && stack.length === entry.depth + 1 && field) {
      entry.values[field.name] ||= clean(field.parts.join(''))
      field = null
    }
    if (entry && stack.length === entry.depth) {
      entries.push(entry.values)
      entry = null
    }
    stack.pop()
  })
  parser.write(xml).close()
  if (!channel && !['feed', 'rdf'].includes(root)) throw new Error('Expected feed')
  return entries
}
