/** Home cards show the highlights of the record they came from. */
import { describe, expect, it } from 'vitest';
import { db } from '@db/index';
import { links } from '@db/schema';
import { listRecords } from '@db/queries/records';
import { hasHighlights, highlightsByParent } from '@app/utils/highlights';
import { createRecord } from './helpers';

describe('highlightsByParent', () => {
  it('groups children under their source, newest first, skipping empty ones', async () => {
    const book = await createRecord({ title: 'A book' });
    const plain = await createRecord({ title: 'No highlights' });
    const add = async (content: string | null, contentCreatedAt: string) => {
      const child = await createRecord({ title: null, content, contentCreatedAt });
      await db
        .insert(links)
        .values({ sourceId: child.id, targetId: book.id, predicate: 'contained_by' });
      return child;
    };
    const older = await add('Older passage', '2024-01-01 00:00:00');
    const newer = await add('Newer passage', '2025-01-01 00:00:00');
    await add(null, '2026-01-01 00:00:00');

    const grouped = highlightsByParent(await listRecords({ filters: { hasParent: true } }));
    expect(grouped.get(book.id)).toEqual([
      { id: newer.id, text: 'Newer passage' },
      { id: older.id, text: 'Older passage' },
    ]);
    expect(grouped.has(plain.id)).toBe(false);

    const rows = await listRecords({ filters: { ids: [book.id, plain.id, older.id] } });
    expect(rows.filter(hasHighlights).map((row) => row.id)).toEqual([book.id]);
  });
});
