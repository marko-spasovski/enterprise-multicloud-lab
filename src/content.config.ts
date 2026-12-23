import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const buildLog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/build-log' }),
  schema: z.object({
    title: z.string(),
    day: z.number(),
    date: z.string(),
    author: z.string(),
    environment: z.string(),
    host: z.string(),
    note: z.string(),
    layer: z.string(),
    cloud: z.string(),
    summary: z.string(),
    tags: z.array(z.string()),
  }),
});

export const collections = {
  'build-log': buildLog,
};
