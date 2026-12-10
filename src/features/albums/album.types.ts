
export type AlbumType = 'album' | 'ep' | 'live' | 'compilation';

export interface AlbumCoverSummary {
  id: string;
  title: string;
  releaseYear: number | null;
  albumType: AlbumType;
  coverUrl: string;
  styles: string[];
}

export interface AlbumCollectionAlbumSummary extends AlbumCoverSummary {
  artistName: string;
  rank: number | null;
  reviewNote: string;
}

export interface AlbumCollectionOption {
  id: string;
  title: string;
  source: string;
  sourceUrl: string;
  description: string;
  albumCount: number;
}

export interface AlbumCollectionSummary extends Omit<AlbumCollectionOption, 'albumCount'> {
  albums: AlbumCollectionAlbumSummary[];
  totalAlbumCount: number;
  availableStyles: string[];
}

export interface AlbumDetail extends AlbumCoverSummary {
  artistId: string | null;
  artistName: string;
  notes: string;
  rankings: { collectionId: string; collectionTitle: string; rank: number | null; reviewNote: string }[];
}
