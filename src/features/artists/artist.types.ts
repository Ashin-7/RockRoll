
import type { AlbumCoverSummary } from '../albums/album.types';

export interface ArtistSummary {
  id: string;
  name: string;
  country: string | null;
  beginYear: number | null;
  endYear: number | null;
  notes: string;
  albumCount: number;
}

export interface ArtistDetail extends Omit<ArtistSummary, 'albumCount'> {
  albums: AlbumCoverSummary[];
}
