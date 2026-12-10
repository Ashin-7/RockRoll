
import { apiDelete, apiGet, apiPatch, apiPost, apiQuery, apiUploadBinary } from '../../lib/api';
import type { MediaAssetSummary, MediaLinkInput, MediaLinkSummary, MediaType } from './media.types';

const endpoint = '/api/files';
const filePath = (id: string) => endpoint + '/' + encodeURIComponent(id);

export function listFiles(filters: Partial<MediaLinkInput & { mediaType: MediaType }> = {}): Promise<MediaAssetSummary[]> {
  return apiGet(apiQuery(endpoint, filters));
}

export function uploadFile(file: File, notes: string, link?: MediaLinkInput, mediaType?: MediaType): Promise<MediaAssetSummary> {
  const mime = /^(application\/pdf|audio\/[^;]+|image\/[^;]+|video\/[^;]+)$/i.test(file.type)
    ? file.type : file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream';
  return apiUploadBinary(apiQuery(endpoint, { fileName: file.name, notes, mediaType, ...link }), file, mime);
}

export function updateFileNotes(id: string, notes: string): Promise<MediaAssetSummary> {
  return apiPatch(filePath(id), { notes });
}

export function addFileLink(id: string, link: MediaLinkInput): Promise<MediaLinkSummary> {
  return apiPost(filePath(id) + '/links', link);
}

export function deleteFileLink(id: string, linkId: string): Promise<void> {
  return apiDelete(filePath(id) + '/links/' + encodeURIComponent(linkId));
}

export function deleteFile(id: string): Promise<void> {
  return apiDelete(filePath(id));
}

export function fileContentUrl(id: string, download = false): string {
  return filePath(id) + '/content' + (download ? '?download=1' : '');
}
