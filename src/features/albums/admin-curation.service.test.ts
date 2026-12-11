import { describe, expect, it, vi } from 'vitest';
import { dataResponse, errorResponse } from '../../test/apiResponses';
import { buildCurationPrompt, buildFreeCurationPrompt, buildReviewPrompt, parseCurationDraftJson, saveCollectionOrder, updateAdminAlbum } from './admin-curation.service';

describe('updateAdminAlbum', () => {
  it('patches the encoded album path with the supplied fields', async () => {
    const request = vi.fn().mockResolvedValue(dataResponse({ id: 'album/one' }));
    vi.stubGlobal('fetch', request);
    const fields = { title: 'Head Hunters', releaseYear: null, albumType: 'live', coverUrl: null, styles: ['Jazz'], notes: '简介' } as const;
    const payload = { ...fields, styles: [...fields.styles] };
    await expect(updateAdminAlbum('album/one', payload)).resolves.toEqual({ id: 'album/one' });
    expect(request).toHaveBeenCalledWith('/api/admin/albums/album%2Fone', expect.objectContaining({
      method: 'PATCH', body: JSON.stringify(payload), credentials: 'same-origin',
    }));
  });

  it('propagates the API permission error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(errorResponse(403, 'FORBIDDEN')));
    await expect(updateAdminAlbum('album', { coverUrl: null })).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });
});

describe('saveCollectionOrder', () => {
  it.each([{ orderedIds: ['second', 'first'] }, { orderedIds: [] }])('sends the complete queue via PUT ($orderedIds)', async result => {
    const request = vi.fn().mockResolvedValue(dataResponse(result));
    vi.stubGlobal('fetch', request);
    await expect(saveCollectionOrder(result.orderedIds)).resolves.toEqual(result);
    expect(request).toHaveBeenCalledWith('/api/admin/collections/order', expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify(result),
      credentials: 'same-origin',
      headers: expect.any(Headers),
    }));
    expect(request.mock.calls[0][1].headers.get('Content-Type')).toBe('application/json');
  });

  it('propagates the API permission error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(errorResponse(403, 'FORBIDDEN')));
    await expect(saveCollectionOrder([])).rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
  });
});

const draft = {
  title: '放克练习指南', description: '适合练习切分节奏的唱片。',
  items: [{ rank: 1, albumId: 'real-album-id', title: 'Head Hunters', artistName: 'Herbie Hancock', note: '保留 "引号" 和 {花括号}' }],
};

describe('curation prompts', () => {
  it('prioritizes catalog references and allows real releases outside the catalog', () => {
    const prompt = buildCurationPrompt({ theme: ' 放克练习 ', targetCount: 12, candidates: [{
      id: 'real-album-id', title: 'Head Hunters', artistName: 'Herbie Hancock', releaseYear: 1973,
      styles: ['Jazz-Funk'], coverUrl: 'ignored.example', existingReviewSnippet: '鲜明的低音律动', appearanceCount: 4,
    }] });
    for (const expected of ['榜单主题：放克练习', '推荐 12 张', '优先从下方库内候选中挑选',
      '逐字保留 albumId', '允许补充真实存在', '"albumId":"real-album-id"', 'Head Hunters',
      'Herbie Hancock', '1973', 'Jazz-Funk', '鲜明的低音律动', '合法 JSON', '克制']) {
      expect(prompt).toContain(expected);
    }
    const example = parseCurationDraftJson(prompt);
    expect(example.items[0]).toMatchObject({ position: 1, albumId: '照抄候选 ID', note: '入选乐评' });
    expect(example.items[1]).toMatchObject({
      position: 2, title: '库外专辑名', artistName: '艺人名', releaseYear: 1973, styles: [], note: '入选乐评',
    });
    expect(example.items[1].albumId).toBeUndefined();
  });

  it('includes album facts, the current list, available reference notes and the owner draft', () => {
    const prompt = buildReviewPrompt({
      albumTitle: 'Head Hunters', artistName: 'Herbie Hancock', releaseYear: 1973,
      styles: ['Jazz-Funk'], existingNotes: ['另一份榜单乐评', ''], userDraft: ' 我的听感：低音很稳 ',
      collectionTitle: '放克练习',
    });
    for (const expected of ['Head Hunters', 'Herbie Hancock', '1973', 'Jazz-Funk',
      '当前榜单：放克练习', '另一份榜单乐评', '我的听感：低音很稳']) expect(prompt).toContain(expected);
  });

  it('requests real releases and strict ranked JSON without a catalog', () => {
    const prompt = buildFreeCurationPrompt({ theme: ' 放克练习 ', targetCount: 7 });
    for (const expected of ['榜单主题：放克练习', '推荐 7 张', '真实存在、有明确发行信息', '勿编造',
      '按 rank 升序', '合法 JSON', '"rank":1', '"releaseYear":1973', '"styles":[]', '克制、有音乐质感']) {
      expect(prompt).toContain(expected);
    }
    expect(prompt).not.toMatch(/albumId|候选专辑/);
  });
});

describe('parseCurationDraftJson', () => {
  const json = JSON.stringify(draft);
  it.each([
    json,
    '```json\n' + json + '\n```',
    '这是整理好的榜单 {供参考}\n' + json + '\n要不要再讨论一下？',
    '好的，见下方：\n```\n' + json + '\n```\n欢迎继续调整。',
  ])('finds the draft and preserves its note text', raw => {
    expect(parseCurationDraftJson(raw)).toEqual({ title: draft.title, description: draft.description, items: [{
      albumId: 'real-album-id', title: 'Head Hunters', artistName: 'Herbie Hancock', position: 1, note: draft.items[0].note,
      styles: [],
    }] });
  });

  it.each([1900, 2100, null])('retains valid years and styles (%s)', releaseYear => {
    const item = { ...draft.items[0], releaseYear, styles: ['Funk', 'Jazz'] };
    const parsed = parseCurationDraftJson(JSON.stringify({ ...draft, items: [item] }));
    expect(parsed.items[0]).toMatchObject({ releaseYear, styles: ['Funk', 'Jazz'] });
  });

  it.each([
    ['```json\n{"title":\n```', '找不到有效的榜单 JSON'],
    ['```json\n[' + json + ']\n```', '找不到有效的榜单 JSON'],
    ['{"title":"", "items":[{}]}', '缺少榜单标题'],
    ['{"title":"乐评", "items":[]}', '必须包含 1 至 100 条'],
    ['{"title":"乐评", "items":[{"rank":0}]}', '排名必须是正整数'],
    ['{"title":"乐评", "items":[{"note":123}]}', '乐评必须是有效文本'],
    ['{"title":"乐评", "items":[{"releaseYear":"1973"}]}', '发行年份必须是 1900 至 2100 的整数'],
    ['{"title":"乐评", "items":[{"releaseYear":1899}]}', '发行年份必须是 1900 至 2100 的整数'],
    ['{"title":"乐评", "items":[{"releaseYear":1973.5}]}', '发行年份必须是 1900 至 2100 的整数'],
    ['{"title":"乐评", "items":[{"styles":null}]}', '曲风必须是字符串数组'],
    ['{"title":"乐评", "items":[{"styles":["Funk",1]}]}', '曲风必须是字符串数组'],
  ])('reports readable errors for invalid pasted content', (raw, message) => {
    expect(() => parseCurationDraftJson(raw)).toThrow(message);
  });
});
