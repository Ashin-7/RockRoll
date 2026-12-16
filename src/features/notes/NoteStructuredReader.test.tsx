import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { parseNoteStructure } from './noteSections';
import { NoteStructuredReader } from './NoteStructuredReader';

const structuredMarkdown = `## 一、核心结论

这是一张无缝概念专辑。

---

## 二、Side A 逐曲实听要点

### 01. Speak to Me（01:05）
- \`00:00–00:30\`：心跳铺底。

### 02. Breathe (In the Air)（02:49）
- \`01:20\`：柔和主唱切入。

---

## 三、词作文本与词曲互文深读

深入拆解时间、金钱与死亡母题。`;

it('parses both h3 tracks and list-style tracks cleanly', () => {
  const parsed = parseNoteStructure(structuredMarkdown);
  expect(parsed.sections).toHaveLength(3);
  expect(parsed.allTracks).toHaveLength(2);
  expect(parsed.allTracks[0]).toMatchObject({
    indexLabel: '01',
    title: 'Speak to Me',
    duration: '01:05',
  });

  const listStyle = parseNoteStructure(`## Side 1\n- **01. In the Flesh?（03:18）**：轰炸机开场。\n- **02. The Thin Ice（02:27）**：婴儿啼哭。`);
  expect(listStyle.allTracks).toHaveLength(2);
  expect(listStyle.allTracks[1].title).toBe('The Thin Ice');
});

it('switches between modular track cards, single-track detail with pager, and full text mode', async () => {
  render(<NoteStructuredReader noteId="pf-dsotm" content={structuredMarkdown} />);

  expect(screen.getByText(/3 个模块 · 2 首逐曲精读/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /Speak to Me/ }));
  expect(screen.getByRole('heading', { name: 'Speak to Me' })).toBeInTheDocument();
  expect(screen.getByText('1 / 2')).toBeInTheDocument();

  await userEvent.click(screen.getByRole('button', { name: '下一首 →' }));
  expect(screen.getByRole('heading', { name: 'Breathe (In the Air)' })).toBeInTheDocument();

  await userEvent.click(screen.getByRole('tab', { name: '全文通读' }));
  expect(screen.getByText(/深入拆解时间、金钱与死亡母题/)).toBeInTheDocument();
});
