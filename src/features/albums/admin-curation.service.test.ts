import { describe, expect, it } from 'vitest';
import { buildCurationPrompt, buildReviewPrompt, parseCurationDraftJson } from './admin-curation.service';

const draft = {
  title: '放克练习指南', description: '适合练习切分节奏的唱片。',
  items: [{ rank: 1, albumId: 'real-album-id', title: 'Head Hunters', artistName: 'Herbie Hancock', note: '保留 "引号" 和 {花括号}' }],
};

describe('curation prompts', () => {
  it('includes exact catalog references and a strict JSON example', () => {
    const prompt = buildCurationPrompt({ theme: ' 放克练习 ', targetCount: 12, candidates: [{
      id: 'real-album-id', title: 'Head Hunters', artistName: 'Herbie Hancock', releaseYear: 1973,
      styles: ['Jazz-Funk'], coverUrl: 'ignored.example', existingReviewSnippet: '鲜明的低音律动', appearanceCount: 4,
    }] });
    for (const expected of ['榜单主题：放克练习', '挑选 1 张', '"albumId":"real-album-id"', 'Head Hunters',
      'Herbie Hancock', '1973', 'Jazz-Funk', '鲜明的低音律动', '合法 JSON', '"rank":1', '克制']) {
      expect(prompt).toContain(expected);
    }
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
    }] });
  });

  it.each([
    ['```json\n{"title":\n```', '找不到有效的榜单 JSON'],
    ['```json\n[' + json + ']\n```', '找不到有效的榜单 JSON'],
    ['{"title":"", "items":[{}]}', '缺少榜单标题'],
    ['{"title":"乐评", "items":[]}', '必须包含 1 至 100 条'],
    ['{"title":"乐评", "items":[{"rank":0}]}', '排名必须是正整数'],
    ['{"title":"乐评", "items":[{"note":123}]}', '乐评必须是有效文本'],
  ])('reports readable errors for invalid pasted content', (raw, message) => {
    expect(() => parseCurationDraftJson(raw)).toThrow(message);
  });
});
