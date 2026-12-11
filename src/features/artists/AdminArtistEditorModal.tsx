import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Button, Field, Input, Textarea } from '../../components/ui';
import { errorMessage } from '../../lib/api';
import type { ArtistDetail } from './artist.types';
import { updateAdminArtist } from './artists.service';

type FieldErrors = Partial<Record<'name' | 'beginYear' | 'endYear', string>>;

function readYear(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  const year = Number(text);
  return /^\d+$/.test(text) && year >= 1900 && year <= 2100 ? year : NaN;
}

export function AdminArtistEditorModal({ artist, onClose, onSaved }: {
  artist: ArtistDetail; onClose: () => void; onSaved: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [name, setName] = useState(artist.name);
  const [country, setCountry] = useState(artist.country ?? '');
  const [beginYear, setBeginYear] = useState(artist.beginYear?.toString() ?? '');
  const [endYear, setEndYear] = useState(artist.endYear?.toString() ?? '');
  const [notes, setNotes] = useState(artist.notes ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else {
      dialog.setAttribute('open', '');
      dialog.querySelector('input')?.focus();
    }
    return () => {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaveError('');
    const trimmedName = name.trim();
    const begin = readYear(beginYear);
    const end = readYear(endYear);
    const nextErrors: FieldErrors = {};
    if (!trimmedName) nextErrors.name = '请输入艺人名称。';
    if (Number.isNaN(begin)) nextErrors.beginYear = '开始年份必须是 1900 至 2100 的整数。';
    if (Number.isNaN(end)) nextErrors.endYear = '结束年份必须是 1900 至 2100 的整数。';
    else if (begin !== null && end !== null && end < begin) nextErrors.endYear = '结束年份不能早于开始年份。';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSaving(true);
    try {
      await updateAdminArtist(artist.id, {
        name: trimmedName, country: country.trim() || null, beginYear: begin, endYear: end, notes: notes.trim(),
      });
    } catch (error) {
      setSaveError(errorMessage(error));
      setSaving(false);
      return;
    }
    onSaved();
  }

  return <dialog ref={ref} className="artist-editor" aria-modal="true" aria-labelledby={titleId}
    onCancel={event => {
      event.preventDefault();
      if (!saving) onClose();
    }}>
    <header className="artist-editor__header">
      <h2 id={titleId}>编辑艺人</h2>
      <Button onClick={onClose} disabled={saving}>关闭</Button>
    </header>
    <form className="artist-editor__form" noValidate onSubmit={save}>
      <fieldset className="artist-editor__fields" disabled={saving}>
        <Field label="艺人名称" error={errors.name}>
          <Input required value={name} onChange={event => setName(event.target.value)} />
        </Field>
        <Field label="国家 / 地区">
          <Input value={country} onChange={event => setCountry(event.target.value)} />
        </Field>
        <div className="artist-editor__years">
          <Field label="开始年份" error={errors.beginYear}>
            <Input inputMode="numeric" value={beginYear} onChange={event => setBeginYear(event.target.value)} />
          </Field>
          <Field label="结束年份" error={errors.endYear}>
            <Input inputMode="numeric" value={endYear} onChange={event => setEndYear(event.target.value)} />
          </Field>
        </div>
        <Field label="艺人简介">
          <Textarea rows={4} value={notes} onChange={event => setNotes(event.target.value)} />
        </Field>
      </fieldset>
      {saveError && <p className="error" role="alert">{saveError}</p>}
      <div className="artist-editor__actions">
        <Button onClick={onClose} disabled={saving}>取消</Button>
        <Button type="submit" variant="primary" disabled={saving}>{saving ? '保存中…' : '保存修改'}</Button>
      </div>
    </form>
  </dialog>;
}
