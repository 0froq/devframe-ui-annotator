import { s } from 'devframe/utils/simple-schema'

/** Component identity, when the framework exposes one. */
export const componentSchema = s.object({
  name: s.string(),
  file: s.optional(s.string()),
  line: s.optional(s.number()),
})

/** Everything the page captured about the picked element. */
export const targetSchema = s.object({
  selector: s.string(),
  selectorChain: s.array(s.string()),
  tagName: s.string(),
  description: s.string(),
  boundingBox: s.object({
    x: s.number(),
    y: s.number(),
    width: s.number(),
    height: s.number(),
  }),
  outerHTML: s.string(),
  component: s.optional(componentSchema),
})

/** The three statuses an annotation can hold. */
export const statusSchema = s.picklist(['open', 'delivered', 'resolved'])

/** One annotation, as the panel and the agent tools return it. */
export const annotationSchema = s.object({
  id: s.string(),
  comment: s.string(),
  createdAt: s.number(),
  updatedAt: s.number(),
  status: statusSchema,
  target: targetSchema,
  route: s.string(),
  url: s.string(),
  targetSession: s.optional(s.string()),
  delivery: s.optional(s.array(s.object({
    sinkId: s.string(),
    ok: s.boolean(),
    error: s.optional(s.string()),
  }))),
})
