import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Edit3, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import type { PersonalNote, PersonalNoteCategory } from '../../types';

const NOTE_CATEGORIES: PersonalNoteCategory[] = [
  'Lending',
  'Payment',
  'Business',
  'Personal',
];

export function PersonalNotesView() {
  const { showToast } = useApp();
  const notes = useLiveQuery(
    () => db.personalNotes.orderBy('updatedAt').reverse().toArray(),
    [],
    []
  );

  const [catFilter, setCatFilter] = useState<'all' | PersonalNoteCategory>(
    'all'
  );
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<PersonalNote | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<PersonalNoteCategory>('Lending');
  const [pinned, setPinned] = useState(false);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (catFilter !== 'all' && n.category !== catFilter) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [notes, catFilter, search]);

  const openNew = () => {
    setEditingNote(null);
    setTitle('');
    setContent('');
    setCategory('Lending');
    setPinned(false);
    setModalOpen(true);
  };

  const openEdit = (note: PersonalNote) => {
    setEditingNote(note);
    setTitle(note.title);
    setContent(note.content);
    setCategory(note.category);
    setPinned(note.pinned);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() && !content.trim()) return;
    const nowIso = new Date().toISOString();

    if (editingNote?.id !== undefined) {
      await db.personalNotes.update(editingNote.id, {
        title: title.trim() || 'Untitled Note',
        content: content.trim(),
        category,
        pinned,
        updatedAt: nowIso,
      });
      showToast('Note updated');
    } else {
      await db.personalNotes.add({
        title: title.trim() || 'Untitled Note',
        content: content.trim(),
        category,
        pinned,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      showToast('Note saved');
    }
    setModalOpen(false);
  };

  const togglePin = async (note: PersonalNote) => {
    if (note.id === undefined) return;
    await db.personalNotes.update(note.id, {
      pinned: !note.pinned,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleDelete = async (note: PersonalNote) => {
    if (note.id === undefined) return;
    if (!window.confirm(`Delete note "${note.title}"?`)) return;
    await db.personalNotes.delete(note.id);
    showToast('Note deleted');
  };

  return (
    <div className="animate-fade-up space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', ...NOTE_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCatFilter(cat)}
              className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-bold transition-colors ${
                catFilter === cat
                  ? 'bg-brand-primary text-brand-gold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {cat === 'all' ? 'All' : cat}
            </button>
          ))}
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs outline-none focus:border-brand-primary"
            />
          </div>
          <button
            type="button"
            onClick={openNew}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-gold px-3.5 py-2 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
          >
            <Plus className="h-4 w-4" />
            New Note
          </button>
        </div>
      </div>

      {filteredNotes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No notes yet. Tap &ldquo;New Note&rdquo; to jot down reminders,
          account numbers, or payment checklists.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filteredNotes.map((note) => (
            <div
              key={note.id}
              className={`flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-xs transition-shadow hover:shadow-md ${
                note.pinned
                  ? 'border-brand-gold bg-amber-50/25'
                  : 'border-slate-200'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="rounded-full bg-brand-primary/10 px-2.5 py-0.5 text-[10px] font-bold text-brand-primary uppercase">
                    {note.category}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => togglePin(note)}
                      className={`rounded-lg p-1.5 transition-colors ${
                        note.pinned
                          ? 'bg-brand-gold/30 text-brand-primary'
                          : 'text-slate-400 hover:bg-slate-100'
                      }`}
                      aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(note)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-brand-primary"
                      aria-label={`Edit ${note.title}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(note)}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Delete ${note.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <h3 className="mt-2.5 text-sm font-extrabold text-brand-primary">
                  {note.title}
                </h3>
                <p className="mt-1.5 whitespace-pre-line text-xs leading-relaxed text-slate-600">
                  {note.content}
                </p>
              </div>

              <p className="mt-4 border-t border-slate-100 pt-2 text-[10px] text-slate-400">
                Updated {note.updatedAt.slice(0, 10)}
              </p>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="animate-fade-up w-full max-w-md space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-brand-primary">
                {editingNote ? 'Edit Note' : 'New Personal Note'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Pay SLoan on Friday"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold outline-none focus:border-brand-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as PersonalNoteCategory)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary"
                >
                  {NOTE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                    className="h-4 w-4 accent-brand-primary"
                  />
                  Pin to top
                </label>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Note Content
              </label>
              <textarea
                rows={5}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="Write reminders, payment dates, reference numbers, or checklists..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-brand-gold px-5 py-2 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover"
              >
                Save Note
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
