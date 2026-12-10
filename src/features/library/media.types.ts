
export type MediaType = 'video' | 'audio' | 'pdf' | 'gp' | 'image' | 'backing_track';
export type MediaLinkEntityType = 'song' | 'practice_session' | 'artist' | 'album';

export interface MediaLinkInput {
  entityType: MediaLinkEntityType;
  entityId: string;
}

export interface MediaLinkSummary extends MediaLinkInput {
  id: string;
}

export interface MediaAssetSummary {
  id: string;
  fileName: string;
  mediaType: MediaType;
  mimeType: string | null;
  sizeBytes: number | null;
  notes: string;
  createdAt: string;
  links: MediaLinkSummary[];
}
