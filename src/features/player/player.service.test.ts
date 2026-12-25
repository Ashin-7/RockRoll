import { describe, expect, it } from 'vitest';
import {
  buildAudioStreamUrl,
  formatPlayerTime,
  matchAudioAlbum,
  matchAudioTrackIndex,
  type AlbumAudioCollection,
} from './player.service';

const FIXTURE_ALBUMS: AlbumAudioCollection[] = [
  {
    folderName: 'Album - The Dark Side of the Moon',
    title: 'The Dark Side of the Moon',
    trackCount: 2,
    totalSizeBytes: 2048,
    tracks: [
      { fileName: '01 - Speak to Me.m4a', title: 'Speak to Me', trackNumber: 1, sizeBytes: 1024, mimeType: 'audio/mp4' },
      { fileName: '02 - Breathe (In the Air).m4a', title: 'Breathe (In the Air)', trackNumber: 2, sizeBytes: 1024, mimeType: 'audio/mp4' },
    ],
  },
  {
    folderName: 'Album - 飛出迷樓 (Out of the Labyrinth)(2024 Mix)',
    title: '飛出迷樓 (Out of the Labyrinth)(2024 Mix)',
    trackCount: 1,
    totalSizeBytes: 1024,
    tracks: [
      { fileName: '01 - 序.m4a', title: '序', trackNumber: 1, sizeBytes: 1024, mimeType: 'audio/mp4' },
    ],
  },
  {
    folderName: 'Album - 冀西南林路行',
    title: '冀西南林路行',
    trackCount: 3,
    totalSizeBytes: 3072,
    tracks: [
      { fileName: '01 - 早.m4a', title: '早', trackNumber: 1, sizeBytes: 1024, mimeType: 'audio/mp4' },
      { fileName: '02 - 泥河.m4a', title: '泥河', trackNumber: 2, sizeBytes: 1024, mimeType: 'audio/mp4' },
      { fileName: '03 - 平等雲霧.m4a', title: '平等雲霧', trackNumber: 3, sizeBytes: 1024, mimeType: 'audio/mp4' },
    ],
  },
];

describe('player.service', () => {
  it('matches albums across simplified/traditional Chinese and parenthetical suffixes', () => {
    expect(matchAudioAlbum(FIXTURE_ALBUMS, { albumTitle: '飞出迷楼' })?.folderName)
      .toBe('Album - 飛出迷樓 (Out of the Labyrinth)(2024 Mix)');
    expect(matchAudioAlbum(FIXTURE_ALBUMS, { title: '《冀西南林路行》深度听后笔记' })?.folderName)
      .toBe('Album - 冀西南林路行');
    expect(matchAudioAlbum(FIXTURE_ALBUMS, { albumTitle: 'the dark side of the moon' })?.folderName)
      .toBe('Album - The Dark Side of the Moon');
  });

  it('matches tracks by title (with simplified/traditional normalization) and falls back to track number', () => {
    const jx = FIXTURE_ALBUMS[2];
    expect(matchAudioTrackIndex(jx, { title: '平等云雾', indexLabel: '03' })).toBe(2);
    expect(matchAudioTrackIndex(jx, { title: '未知译名', indexLabel: 'Track 2' })).toBe(1);

    const dsotm = FIXTURE_ALBUMS[0];
    expect(matchAudioTrackIndex(dsotm, { title: 'Breathe' })).toBe(1);
  });

  it('formats player durations and builds encoded stream URLs', () => {
    expect(formatPlayerTime(0)).toBe('0:00');
    expect(formatPlayerTime(65.8)).toBe('1:05');
    expect(formatPlayerTime(Number.NaN)).toBe('0:00');
    expect(buildAudioStreamUrl('Album - 冀西南林路行', '01 - 早.m4a'))
      .toContain('/api/audio/stream?album=');
  });
});
