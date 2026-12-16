export interface ParsedTrackItem {
  id: string;
  indexLabel: string;
  title: string;
  duration: string | null;
  preview: string;
  markdown: string;
}

export interface ParsedNoteSection {
  id: string;
  heading: string;
  introMarkdown: string;
  tracks: ParsedTrackItem[];
  rawMarkdown: string;
}

export interface ParsedNoteStructure {
  preamble: string;
  sections: ParsedNoteSection[];
  allTracks: Array<ParsedTrackItem & { sectionHeading: string }>;
}

function stripMarkdownSyntax(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^[-*>\s]+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTrackMeta(rawHeading: string): { indexLabel: string; title: string; duration: string | null } {
  let clean = rawHeading.replace(/\*\*/g, '').trim();
  let duration: string | null = null;

  const durationMatch = /[（(](?:约\s*)?(`?\d{1,2}:\d{2}`?(?:[^）)]*)?)[）)]/.exec(clean);
  if (durationMatch) {
    duration = durationMatch[1].replace(/`/g, '').trim();
    clean = clean.replace(durationMatch[0], '').trim();
  }

  let indexLabel = '';
  const numMatch = /^(\d{1,2}(?:[–-]\d{1,2})?)\s*[.、·\s]\s*(.+)$/.exec(clean);
  if (numMatch) {
    indexLabel = numMatch[1].padStart(2, '0');
    clean = numMatch[2].trim();
  }

  return { indexLabel, title: clean || rawHeading.trim(), duration };
}

function buildPreview(markdown: string): string {
  const plain = stripMarkdownSyntax(markdown);
  return plain.length > 90 ? `${plain.slice(0, 90)}…` : plain;
}

function parseTracksFromSectionBody(sectionId: string, bodyLines: string[]): { introMarkdown: string; tracks: ParsedTrackItem[] } {
  const hasH3Tracks = bodyLines.some(line => /^###\s+/.test(line.trim()));

  if (hasH3Tracks) {
    const introLines: string[] = [];
    const tracks: ParsedTrackItem[] = [];
    let currentHeading: string | null = null;
    let currentLines: string[] = [];

    function flushH3() {
      if (!currentHeading) return;
      const meta = extractTrackMeta(currentHeading);
      const md = currentLines.join('\n').trim();
      tracks.push({
        id: `${sectionId}-t${tracks.length + 1}`,
        indexLabel: meta.indexLabel || String(tracks.length + 1).padStart(2, '0'),
        title: meta.title,
        duration: meta.duration,
        preview: buildPreview(md),
        markdown: md,
      });
      currentHeading = null;
      currentLines = [];
    }

    for (const line of bodyLines) {
      const h3Match = /^###\s+(.+)$/.exec(line.trim());
      if (h3Match) {
        flushH3();
        currentHeading = h3Match[1];
      } else if (currentHeading !== null) {
        currentLines.push(line);
      } else {
        introLines.push(line);
      }
    }
    flushH3();
    return { introMarkdown: introLines.join('\n').trim(), tracks };
  }

  // 兼容 `- **01. 歌名（03:18）**：...` 和 `1. **01 歌名**（约 04:40）\n   正文` 两种曲目列表格式
  const trackListPattern = /^(?:[-*]|\d+\.)\s+\*\*(\d{1,2}(?:[–-]\d{1,2})?[^*]+)\*\*(.*)$/;
  const matchedCount = bodyLines.filter(line => trackListPattern.test(line.trim())).length;

  if (matchedCount >= 2) {
    const introLines: string[] = [];
    const tracks: ParsedTrackItem[] = [];
    let currentRawTitle: string | null = null;
    let currentLines: string[] = [];

    function flushListTrack() {
      if (!currentRawTitle) return;
      const meta = extractTrackMeta(currentRawTitle);
      const md = currentLines.join('\n').trim();
      tracks.push({
        id: `${sectionId}-t${tracks.length + 1}`,
        indexLabel: meta.indexLabel || String(tracks.length + 1).padStart(2, '0'),
        title: meta.title,
        duration: meta.duration,
        preview: buildPreview(md),
        markdown: md,
      });
      currentRawTitle = null;
      currentLines = [];
    }

    for (const line of bodyLines) {
      const trimmed = line.trim();
      const match = trackListPattern.exec(trimmed);
      if (match) {
        flushListTrack();
        const boldPart = match[1].trim();
        let rest = match[2].trim();
        let extraMeta = '';

        // 处理时长写在加粗外面：`1. **01 狗尿馆**（约 01:54）：正文`
        const leadingParen = /^([（(][^）)]+[）)])\s*(.*)$/.exec(rest);
        if (leadingParen) {
          extraMeta = ` ${leadingParen[1]}`;
          rest = leadingParen[2].trim();
        }
        rest = rest.replace(/^[：:]\s*/, '').trim();

        currentRawTitle = `${boldPart}${extraMeta}`;
        if (rest) currentLines.push(rest);
      } else if (currentRawTitle !== null) {
        if (trimmed) currentLines.push(trimmed);
        else currentLines.push('');
      } else {
        introLines.push(line);
      }
    }
    flushListTrack();
    return { introMarkdown: introLines.join('\n').trim(), tracks };
  }

  return { introMarkdown: bodyLines.join('\n').trim(), tracks: [] };
}

export function parseNoteStructure(content: string): ParsedNoteStructure {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const preambleLines: string[] = [];
  const sections: ParsedNoteSection[] = [];

  let currentHeading: string | null = null;
  let currentLines: string[] = [];

  function flushSection() {
    if (!currentHeading) return;
    const sectionId = `sec-${sections.length + 1}`;
    const cleanedLines = currentLines.filter((line, idx, arr) => {
      if (/^---+$/.test(line.trim()) && (idx === 0 || idx === arr.length - 1)) return false;
      return true;
    });
    const rawMarkdown = cleanedLines.join('\n').trim();
    const { introMarkdown, tracks } = parseTracksFromSectionBody(sectionId, cleanedLines);
    sections.push({
      id: sectionId,
      heading: currentHeading,
      introMarkdown,
      tracks,
      rawMarkdown,
    });
    currentHeading = null;
    currentLines = [];
  }

  for (const line of lines) {
    const trimmed = line.trim();
    const h2Match = /^##\s+(.+)$/.exec(trimmed);
    if (h2Match) {
      flushSection();
      currentHeading = h2Match[1].trim();
    } else if (currentHeading !== null) {
      currentLines.push(line);
    } else {
      preambleLines.push(line);
    }
  }
  flushSection();

  const allTracks = sections.flatMap(section =>
    section.tracks.map(track => ({ ...track, sectionHeading: section.heading })),
  );

  return {
    preamble: preambleLines.join('\n').trim(),
    sections,
    allTracks,
  };
}
