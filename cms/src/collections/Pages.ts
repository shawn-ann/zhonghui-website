import type { CollectionConfig } from 'payload'
import { scheduleRebuild } from '../build/scheduler'
import { shouldRebuildPublishedChange, shouldRebuildPublishedDocChange } from '../build/triggers'
import { pageBlocks } from '../blocks'
import { validatePageRoute } from '../lib/pageRoute'

export const Pages: CollectionConfig = {
  slug: 'pages',
  labels: { singular: '页面', plural: '页面' },
  versions: { drafts: true },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'route', '_status'],
    components: {
      views: {
        list: { Component: '/components/PagesListView' },
        edit: {
          default: { Component: '/components/PageEditorView' },
        },
      },
    },
  },
  hooks: {
    afterChange: [async ({ doc, previousDoc, operation, req }: any) => {
      const rebuild = await shouldRebuildPublishedDocChange({
        operation, doc, previousDoc,
        loadPublished: () => req.payload.findByID({ collection: 'pages', id: doc.id, draft: false }),
      })
      if (rebuild) scheduleRebuild()
    }],
    afterDelete: [({ doc }: any) => {
      if (shouldRebuildPublishedChange('delete', doc)) scheduleRebuild()
    }],
  },
  fields: [
    { name: 'title', type: 'text', required: true },
    {
      name: 'route',
      type: 'text',
      required: true,
      unique: true,
      admin: { description: '以 / 开头并以 / 结尾；仅小写字母、数字、-、_，如 /about/' },
      validate: (val: unknown) => validatePageRoute(val),
    },
    { name: 'blocks', type: 'blocks', blocks: pageBlocks },
  ],
}
