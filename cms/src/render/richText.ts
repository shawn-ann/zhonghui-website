import { convertLexicalToHTML } from '@payloadcms/richtext-lexical/html'

const DANGEROUS = /(href|src)\s*=\s*("|')\s*(?:javascript|data|vbscript):[^"']*("|')/gi

export function sanitizeHtml(html: string): string {
  return html.replace(DANGEROUS, '$1="#"')
}

function escapeAttr(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

function lineHeightOf(node: unknown): string | undefined {
  const n = node as { style?: string; children?: unknown[] }
  if (typeof n.style === 'string') {
    const match = /(?:^|;)\s*line-height\s*:\s*([^;]+)/i.exec(n.style)
    if (match) return match[1].trim()
  }
  if (Array.isArray(n.children)) {
    for (const child of n.children) {
      const value = lineHeightOf(child)
      if (value) return value
    }
  }
  return undefined
}

function addStyle(attrs: string, css: string): string {
  if (attrs.includes('style="')) {
    return attrs.replace(/style="([^"]*)"/, (_, current: string) => `style="${current ? `${current};` : ''}${css}"`)
  }
  return `${attrs} style="${css}"`
}

function addTagStyle(html: string, tag: string, lineHeight?: string): string {
  if (!lineHeight) return html
  return html.replace(new RegExp(`<${tag}([^>]*)>`), (_match, attrs: string) => {
    if (/\sstyle="([^"]*)"/.test(attrs)) {
      return `<${tag}${attrs.replace(/\sstyle="([^"]*)"/, (_, current: string) => ` style="${current ? `${current};` : ''}line-height:${lineHeight}"`)}>`
    }
    return `<${tag}${attrs} style="line-height:${lineHeight}">`
  })
}

function alignStyle(format: unknown, providedStyleTag?: string): string {
  const align = typeof format === 'string' ? format : ''
  const css = ['left', 'center', 'right', 'justify'].includes(align) ? `text-align:${align}` : ''
  if (!css) return providedStyleTag || ''
  if (!providedStyleTag) return ` style="${css}"`
  if (/text-align\s*:/i.test(providedStyleTag)) {
    return providedStyleTag.replace(/text-align\s*:[^;"]*/i, `text-align:${align}`)
  }
  if (providedStyleTag.includes('style="')) {
    return providedStyleTag.replace(/style="([^"]*)"/, (_, current: string) => `style="${current};${css}"`)
  }
  return `${providedStyleTag} style="${css}"`
}

export function lexicalToHtml(data: unknown): string {
  if (!data || typeof data !== 'object') return ''
  try {
    return sanitizeHtml(convertLexicalToHTML({
      data: data as never,
      converters: ({ defaultConverters }) => ({
        ...defaultConverters,
        text: ({ node }) => {
          const n = node as { text?: string; format?: number; style?: string }
          let text = escapeAttr(String(n.text ?? ''))
          const format = Number(n.format) || 0
          if (format & 1) text = `<strong>${text}</strong>`
          if (format & 2) text = `<em>${text}</em>`
          if (format & 4) text = `<span style="text-decoration: line-through;">${text}</span>`
          if (format & 8) text = `<span style="text-decoration: underline;">${text}</span>`
          if (format & 16) text = `<code>${text}</code>`
          if (format & 32) text = `<sub>${text}</sub>`
          if (format & 64) text = `<sup>${text}</sup>`
          if (n.style) text = `<span style="${escapeAttr(String(n.style))}">${text}</span>`
          return text
        },
        link: ({ node, nodesToHTML }) => {
          const n = node as { fields?: { url?: string; newTab?: boolean }; url?: string; target?: string; children?: unknown[] }
          const url = String(n.fields?.url ?? n.url ?? '')
          const children = nodesToHTML({ nodes: n.children as never }).join('')
          if (!url) return children
          const newTab = Boolean(n.fields?.newTab) || n.target === '_blank'
          return `<a href="${escapeAttr(url)}"${newTab ? ' target="_blank" rel="noopener noreferrer"' : ''}>${children}</a>`
        },
        autolink: ({ node, nodesToHTML }) => {
          const n = node as { fields?: { url?: string; newTab?: boolean }; url?: string; target?: string; children?: unknown[] }
          const url = String(n.fields?.url ?? n.url ?? '')
          const children = nodesToHTML({ nodes: n.children as never }).join('')
          if (!url) return children
          const newTab = Boolean(n.fields?.newTab) || n.target === '_blank'
          return `<a href="${escapeAttr(url)}"${newTab ? ' target="_blank" rel="noopener noreferrer"' : ''}>${children}</a>`
        },
        paragraph: ({ node, nodesToHTML, providedStyleTag }) => {
          const n = node as { children?: unknown[]; format?: unknown }
          const children = nodesToHTML({ nodes: n.children as never })
          const lineHeight = lineHeightOf(n)
          const attrs = lineHeight
            ? addStyle(alignStyle(n.format, providedStyleTag), `line-height:${lineHeight}`)
            : alignStyle(n.format, providedStyleTag)
          return children?.length ? `<p${attrs}>${children.join('')}</p>` : `<p${attrs}><br /></p>`
        },
        heading: ({ node, nodesToHTML, providedStyleTag }) => {
          const n = node as { children?: unknown[]; format?: unknown; tag?: string }
          const children = nodesToHTML({ nodes: n.children as never }).join('')
          const tag = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(String(n.tag)) ? String(n.tag) : 'h1'
          const lineHeight = lineHeightOf(n)
          const attrs = lineHeight
            ? addStyle(alignStyle(n.format, providedStyleTag), `line-height:${lineHeight}`)
            : alignStyle(n.format, providedStyleTag)
          return `<${tag}${attrs}>${children}</${tag}>`
        },
        listitem: (args) => addTagStyle((defaultConverters as any).listitem(args), 'li', lineHeightOf(args.node)),
        quote: (args) => addTagStyle((defaultConverters as any).quote(args), 'blockquote', lineHeightOf(args.node)),
        'rich-image': ({ node }) => {
          const src = String((node as { src?: string }).src || '')
          const alt = String((node as { alt?: string }).alt || '')
          if (!src) return ''
          return `<figure class="richtext-image"><img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" /></figure>`
        },
        'image-row': ({ node }) => {
          const images = Array.isArray((node as { images?: unknown }).images)
            ? (node as { images: Array<{ src?: string; alt?: string }> }).images
            : []
          const html = images
            .filter((image) => image?.src)
            .map((image) => `<img src="${escapeAttr(String(image.src))}" alt="${escapeAttr(String(image.alt || ''))}" />`)
            .join('')
          const columns = Math.min(4, Math.max(1, Number((node as { columns?: number }).columns) || 3))
          return `<div class="richtext-gallery richtext-gallery-cols-${columns}">${html}</div>`
        },
      }),
    }))
  } catch {
    return ''
  }
}
