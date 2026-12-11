import { apiDelete, apiGet, apiPatch, apiPost, apiPut, apiQuery } from '../../lib/api';
import type { AlbumType } from './album.types';

export interface CurationAlbum {
  id: string;
  title: string;
  artistName: string;
  releaseYear: number | null;
  styles: string[];
  coverUrl: string;
}

export type AuditMissingField = 'cover' | 'styles' | 'year';
export type AuditAlbumItem = CurationAlbum & { albumType: AlbumType };
export interface AuditAlbumsResult {
  counts: { missingCover: number; missingStyles: number; missingYear: number };
  total: number;
  items: AuditAlbumItem[];
}

export interface AdminCollectionItem extends Omit<CurationAlbum, 'id'> {
  itemId: string;
  albumId: string;
  position: number | null;
  note: string;
}

export interface CurationCandidate extends CurationAlbum {
  existingReviewSnippet: string;
  appearanceCount: number;
}

type AlbumMetadata = { artistName?: string; releaseYear?: number | null; styles?: string[] };
export type NewCurationAlbum = AlbumMetadata & { title: string; coverUrl?: string };

export interface CoverLookupQuery {
  title: string;
  artistName: string;
  releaseYear?: number | null;
}

export interface CoverLookupResult {
  coverUrl: string;
  candidates: string[];
  source: 'kugou' | 'douban' | 'itunes' | 'coverartarchive' | 'none';
}

// 豆瓣等防盗链源在编辑弹窗预览时走站长同源预览代理，避免浏览器 403/418 裂图。
export function buildAdminCoverPreviewUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if ((parsed.protocol === 'http:' || parsed.protocol === 'https:')
      && (host === 'doubanio.com' || host.endsWith('.doubanio.com'))) {
      return curationPath + '/cover-preview?url=' + encodeURIComponent(trimmed);
    }
  } catch {
    return trimmed;
  }
  return trimmed;
}

interface DraftItem extends AlbumMetadata {
  albumId?: string;
  title?: string;
  position?: number | null;
  note?: string;
}

interface ParsedCurationDraft {
  title: string;
  description: string;
  items: DraftItem[];
}

export type ResolvedDraftItem = { index: number; position: number | null; note: string } & (
  { matched: true; matchMethod: 'id' | 'title'; album: CurationAlbum } |
  { matched: false; inputAlbumId: string; inputTitle: string; inputArtistName: string; reason: string }
);

type CollectionFields = { title: string; description: string };
type RankedNote = { position?: number | null; note?: string };
export type CurationPublishItem = RankedNote & (
  { albumId: string; coverUrl?: string; newAlbum?: never } | { albumId?: never; newAlbum: NewCurationAlbum }
);
type PublishDraft = CollectionFields & {
  collectionId?: string;
  replaceItems?: boolean;
  items: CurationPublishItem[];
};

const curationPath = '/api/admin/curation';
const collectionsPath = '/api/admin/collections';
const collectionPath = (id: string) => collectionsPath + '/' + encodeURIComponent(id);
const itemsPath = (id: string) => collectionPath(id) + '/items';
const itemPath = (id: string, itemId: string) => itemsPath(id) + '/' + encodeURIComponent(itemId);

export const listCollectionItems = (id: string) => apiGet<AdminCollectionItem[]>(itemsPath(id));

export const listCurationCandidates = (filters: {
  q?: string; style?: string; yearFrom?: number; yearTo?: number; limit?: number;
}) => apiGet<CurationCandidate[]>(apiQuery(curationPath + '/candidates', filters));

export const listAdminAuditAlbums = (filters: {
  missing: AuditMissingField; q: string; offset: number; limit: number;
}): Promise<AuditAlbumsResult> => apiGet(apiQuery(curationPath + '/audit-albums', filters));

export const resolveCurationDraft = (items: DraftItem[]) =>
  apiPost<{ items: ResolvedDraftItem[] }>(curationPath + '/resolve-draft', { items });

export const lookupCurationCovers = (items: CoverLookupQuery[]) =>
  apiPost<{ items: CoverLookupResult[] }>(curationPath + '/lookup-covers', { items });

export const updateAdminAlbum = (id: string, fields: {
  title?: string; releaseYear?: number | null; albumType?: AlbumType; notes?: string; coverUrl?: string | null; styles?: string[];
}) => apiPatch<{ id: string }>('/api/admin/albums/' + encodeURIComponent(id), fields);

export const publishCurationDraft = (draft: PublishDraft) =>
  apiPost<{ collectionId: string; title: string; itemCount: number; createdAlbumCount: number }>(curationPath + '/publish', draft);

export const createCollection = (fields: CollectionFields) =>
  apiPost<{ id: string }>(collectionsPath, { ...fields, source: 'manual', collectionType: 'album_rank' });

export const updateCollection = (id: string, fields: CollectionFields) =>
  apiPatch<{ id: string }>(collectionPath(id), fields);

export function saveCollectionOrder(orderedIds: string[]): Promise<{ orderedIds: string[] }> {
  return apiPut(collectionsPath + '/order', { orderedIds });
}

export const deleteCollection = (id: string) => apiDelete(collectionPath(id));

export const addCollectionItem = (id: string, album: Pick<CurationAlbum, 'id' | 'title'>) =>
  apiPost<{ id: string }>(itemsPath(id), { entityType: 'album', entityId: album.id, displayTitle: album.title });

export const updateCollectionItem = (id: string, itemId: string, fields: RankedNote) =>
  apiPatch<RankedNote>(itemPath(id, itemId), fields);

export const deleteCollectionItem = (id: string, itemId: string) => apiDelete(itemPath(id, itemId));

export const searchCollectionAlbums = (q: string, signal: AbortSignal) =>
  apiGet<{ albums: CurationAlbum[] }>(apiQuery('/api/search', { q, limit: 8 }), signal);

export function buildCurationPrompt({ theme, targetCount, candidates }: {
  theme: string; targetCount: number; candidates: CurationCandidate[];
}): string {
  const catalog = candidates.map(album => ({
    albumId: album.id, title: album.title, artistName: album.artistName, releaseYear: album.releaseYear,
    styles: album.styles, existingReviewSnippet: album.existingReviewSnippet,
  }));
  const template = { title: '榜单标题', description: '榜单简介', items: [
    { rank: 1, albumId: '照抄候选 ID', title: '唱片名', artistName: '艺人名', note: '入选乐评' },
    { rank: 2, title: '库外专辑名', artistName: '艺人名', releaseYear: 1973, styles: [], note: '入选乐评' },
  ] };
  return [
    '请根据以下主题策展，写一份中文唱片榜单。',
    '榜单主题：' + theme.trim(),
    '推荐 ' + targetCount + ' 张专辑，优先从下方库内候选中挑选。选用库内专辑时，逐字保留 albumId、title、artistName。',
    '允许补充真实存在、有明确发行信息的库外专辑，填写 title、artistName、releaseYear、styles、note，不填 albumId。releaseYear 填写 1900 至 2100 的整数，styles 填写字符串数组，最多 12 项，每项最多 40 字。',
    '专辑不得重复，按 rank 升序排列，从 1 开始连续编号。',
    '每条短评写清楚入选理由，文字克制、有音乐质感，避免假大空套话。已有评语仅作参考；缺失的事实不要编造。',
    '最终只返回合法 JSON 对象，不要添加 Markdown、解释或额外字段。严格遵循此结构：',
    JSON.stringify(template),
    '候选专辑：',
    catalog.map(album => JSON.stringify(album)).join('\n'),
  ].join('\n');
}

export function buildFreeCurationPrompt({ theme, targetCount }: { theme: string; targetCount: number }): string {
  const template = { title: '榜单标题', description: '榜单简介', items: [
    { rank: 1, title: '专辑名', artistName: '艺人名', releaseYear: 1973, styles: [], note: '入选乐评' },
  ] };
  return [
    '请根据以下主题策展，写一份中文唱片榜单。',
    '榜单主题：' + theme.trim(),
    '推荐 ' + targetCount + ' 张真实存在、有明确发行信息的专辑。发行信息不确定时请跳过，勿编造。',
    '保留原版专辑名和艺人名，releaseYear 填写 1900 至 2100 的整数。styles 填写字符串数组，最多 12 项，每项最多 40 字。',
    '专辑不得重复，按 rank 升序排列，从 1 开始连续编号。每条 note 写一段克制、有音乐质感的短评，说明入选理由。',
    '最终只返回合法 JSON 对象，不要添加 Markdown、解释或额外字段。严格遵循此结构：',
    JSON.stringify(template),
  ].join('\n');
}

export function buildReviewPrompt(input: {
  albumTitle: string; artistName: string; releaseYear: number | null; styles: string[];
  existingNotes: string[]; userDraft: string; collectionTitle?: string;
}): string {
  const { albumTitle, artistName, releaseYear, styles, existingNotes, userDraft, collectionTitle } = input;
  return [
    '请起草或润色一段中文唱片乐评。保留我的听感和措辞重点，写出具体的音乐质感，行文克制，避免空泛赞美。',
    '根据专辑档案和站内已有乐评核对事实，不补写未经确认的细节，不照抄参考乐评。请直接输出乐评正文。',
    '专辑：' + albumTitle,
    '艺人：' + artistName,
    '发行年份：' + (releaseYear ?? '未知'),
    '曲风：' + (styles.join('、') || '未标注'),
    ...(collectionTitle ? ['当前榜单：' + collectionTitle] : []),
    '其他榜单已有乐评：\n' + (existingNotes.filter(note => note.trim()).join('\n\n') || '暂无'),
    '我的听感关键词或草稿：\n' + (userDraft.trim() || '暂无'),
  ].join('\n');
}

function* jsonObjects(text: string): Generator<unknown> {
  try {
    yield JSON.parse(text);
    return;
  } catch {
    // 聊天回复可能在 JSON 前后附带说明。
  }
  let start = -1;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === '"') quoted = false;
    } else if (character === '{') {
      if (depth === 0) start = index;
      depth++;
    } else if (depth > 0) {
      if (character === '"') quoted = true;
      if (character === '}' && --depth === 0) {
        try {
          yield JSON.parse(text.slice(start, index + 1));
        } catch {
          // 聊天正文也可能含花括号。
        }
      }
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readDraftText(value: unknown, label: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.includes('\u0000')) throw new Error(label + '必须是有效文本。');
  return value;
}

export function parseCurationDraftJson(rawText: string): ParsedCurationDraft {
  const fencedText: string[] = [];
  const unfencedText = rawText.replace(/`{3}(?:json)?[^\S\r\n]*\r?\n?([\s\S]*?)`{3}/gi, (_, content: string) => {
    fencedText.push(content);
    return '\n';
  });
  for (const text of [...fencedText, unfencedText]) {
    for (const value of jsonObjects(text)) {
      if (!isRecord(value) || (!('title' in value) && !('items' in value))) continue;
      const title = readDraftText(value.title, '榜单标题')?.trim();
      if (!title) throw new Error('JSON 缺少榜单标题 title。');
      if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > 100) {
        throw new Error('JSON 的 items 必须包含 1 至 100 条专辑。');
      }
      const description = readDraftText(value.description, '榜单简介') ?? '';
      const items = value.items.map((item: unknown, index: number): DraftItem => {
        const label = '第 ' + (index + 1) + ' 条';
        if (!isRecord(item)) throw new Error(label + '专辑必须是 JSON 对象。');
        const position = item.rank === undefined ? item.position : item.rank;
        if (position !== undefined && position !== null &&
          (typeof position !== 'number' || !Number.isInteger(position) || position < 1 || position > 2_147_483_647)) {
          throw new Error(label + '专辑的排名必须是正整数或 null。');
        }
        const releaseYear = item.releaseYear;
        if (releaseYear !== undefined && releaseYear !== null && (typeof releaseYear !== 'number' ||
          !Number.isInteger(releaseYear) || releaseYear < 1900 || releaseYear > 2100)) {
          throw new Error(label + '专辑的发行年份必须是 1900 至 2100 的整数或 null。');
        }
        const styles = item.styles === undefined ? [] : item.styles;
        if (!Array.isArray(styles) || !styles.every(style => typeof style === 'string' && !style.includes('\u0000'))) {
          throw new Error(label + '专辑的曲风必须是字符串数组。');
        }
        return {
          albumId: readDraftText(item.albumId, label + '专辑 ID'),
          title: readDraftText(item.title, label + '专辑标题'),
          artistName: readDraftText(item.artistName, label + '专辑艺人'),
          releaseYear,
          styles,
          position,
          note: readDraftText(item.note, label + '乐评'),
        };
      });
      return { title, description, items };
    }
  }
  throw new Error('找不到有效的榜单 JSON。请粘贴完整的 JSON 对象或 Markdown JSON 代码块。');
}
