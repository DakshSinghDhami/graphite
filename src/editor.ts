/**
 * Note editor — title input, content textarea, tag management, auto-save.
 */

import {
  type Note,
  getNote,
  updateNote,
  deleteNote,
  getAllNotes,
  onNotesChange,
} from './notes';
import { handleMentionInput, showDropdown, hideDropdown, insertMention } from './links';

// ---------------------------------------------------------------------------
// DOM refs (cached after init)
// ---------------------------------------------------------------------------
interface EditorRefs {
  title: HTMLInputElement;
  content: HTMLTextAreaElement;
  tagInput: HTMLInputElement;
  tagList: HTMLElement;
  linkCount: HTMLElement;
  status: HTMLElement;
  timestamp: HTMLElement;
  deleteBtn: HTMLElement;
  panel: HTMLElement;
  emptyPanel: HTMLElement;
  metaLinks: HTMLElement;
  metaTags: HTMLElement;
}

let refs: EditorRefs | null = null;
let currentId: string | null = null;
let saveTimer: number | null = null;
let mentionState = { active: false, query: '', atPos: -1 };

// ---------------------------------------------------------------------------
// Initialisation
// ---------------------------------------------------------------------------
export function initEditor(): void {
  refs = {
    title: document.getElementById('note-title') as HTMLInputElement,
    content: document.getElementById('note-content') as HTMLTextAreaElement,
    tagInput: document.getElementById('tag-input') as HTMLInputElement,
    tagList: document.getElementById('tag-list')!,
    linkCount: document.getElementById('link-count')!,
    status: document.getElementById('editor-status')!,
    timestamp: document.getElementById('editor-timestamp')!,
    deleteBtn: document.getElementById('delete-note-btn')!,
    panel: document.getElementById('editor-panel')!,
    emptyPanel: document.getElementById('empty-panel')!,
    metaLinks: document.getElementById('meta-links')!,
    metaTags: document.getElementById('meta-tags')!,
  };

  // Title change → auto-save
  refs.title.addEventListener('input', () => scheduleSave());

  // Content change → auto-save + mention detection
  refs.content.addEventListener('input', () => {
    scheduleSave();
    handleMention();
  });

  // Keyboard navigation inside content
  refs.content.addEventListener('keydown', (e) => {
    if (!mentionState.active) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const dropdown = document.getElementById('mention-dropdown');
      const nav = (dropdown as any)?.__nav;
      if (nav) nav(e.key);
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      if (!mentionState.active) return;
      e.preventDefault();
      const dropdown = document.getElementById('mention-dropdown');
      const select = (dropdown as any)?.__selectActive;
      if (select) {
        const title = select();
        if (title && refs) {
          insertMention(refs.content, mentionState.atPos, title);
          mentionState = { active: false, query: '', atPos: -1 };
          scheduleSave();
        }
      }
    }
    if (e.key === 'Escape') {
      hideDropdown();
      mentionState = { active: false, query: '', atPos: -1 };
    }
  });

  // Tag input: enter to add
  refs.tagInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTag();
    }
  });
  refs.tagInput.addEventListener('blur', () => addTag());

  // Delete button
  refs.deleteBtn.addEventListener('click', () => {
    if (!currentId) return;
    if (confirm('Delete this note?')) {
      deleteNote(currentId);
      closeEditor();
    }
  });

  // React to external changes (e.g. note deleted from graph)
  onNotesChange(() => {
    if (currentId && !getNote(currentId)) {
      closeEditor();
    }
  });
}

// ---------------------------------------------------------------------------
// Open / Close
// ---------------------------------------------------------------------------
export function openNote(id: string): void {
  currentId = id;
  const note = getNote(id);
  if (!note || !refs) return;

  refs.panel.style.display = 'flex';
  refs.emptyPanel.style.display = 'none';

  refs.title.value = note.title;
  refs.content.value = note.content;
  renderTags(note.tags);
  refs.linkCount.textContent = String(note.links.length);
  refs.timestamp.textContent = formatDate(note.updatedAt);
  refs.status.textContent = 'Ready';
  refs.status.className = 'editor-status';
}

export function closeEditor(): void {
  currentId = null;
  if (!refs) return;
  refs.panel.style.display = 'none';
  refs.emptyPanel.style.display = 'flex';
  mentionState = { active: false, query: '', atPos: -1 };
  hideDropdown();
}

export function isEditorOpen(): boolean {
  return currentId !== null;
}

export function getCurrentNoteId(): string | null {
  return currentId;
}

// ---------------------------------------------------------------------------
// Auto-save
// ---------------------------------------------------------------------------
function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  if (refs) {
    refs.status.textContent = 'Unsaved changes…';
    refs.status.className = 'editor-status saving';
  }
  saveTimer = window.setTimeout(doSave, 500);
}

function doSave(): void {
  if (!currentId || !refs) return;
  const note = updateNote(currentId, {
    title: refs.title.value,
    content: refs.content.value,
  });
  if (note) {
    refs.status.textContent = 'Saved ✓';
    refs.status.className = 'editor-status saved';
    refs.timestamp.textContent = formatDate(note.updatedAt);
    refs.linkCount.textContent = String(note.links.length);
  }
}

// ---------------------------------------------------------------------------
// Tags
// ---------------------------------------------------------------------------
function addTag(): void {
  if (!refs || !currentId) return;
  const val = refs.tagInput.value.trim();
  if (!val) return;
  refs.tagInput.value = '';

  const note = getNote(currentId);
  if (!note) return;
  if (note.tags.includes(val)) return;

  const tags = [...note.tags, val];
  updateNote(currentId, { tags });
  renderTags(tags);
}

function removeTag(tag: string): void {
  if (!currentId) return;
  const note = getNote(currentId);
  if (!note) return;
  const tags = note.tags.filter((t) => t !== tag);
  updateNote(currentId, { tags });
  renderTags(tags);
}

function renderTags(tags: string[]): void {
  if (!refs) return;
  refs.tagList.innerHTML = tags
    .map(
      (t) =>
        `<span class="tag">${escapeHtml(t)} <span class="tag-remove" data-tag="${escapeHtml(t)}">✕</span></span>`,
    )
    .join('');

  refs.tagList.querySelectorAll('.tag-remove').forEach((el) => {
    el.addEventListener('click', (e) => {
      const tag = (e.currentTarget as HTMLElement).dataset.tag;
      if (tag) removeTag(tag);
    });
  });
}

// ---------------------------------------------------------------------------
// Mention handling
// ---------------------------------------------------------------------------
function handleMention(): void {
  if (!refs) return;
  const result = handleMentionInput(refs.content, mentionState);
  if (!result) return;

  mentionState = result;

  if (mentionState.active) {
    const r = refs;
    showDropdown(mentionState.query, (title: string) => {
      insertMention(r.content, mentionState.atPos, title);
      mentionState = { active: false, query: '', atPos: -1 };
      scheduleSave();
    });
  } else {
    hideDropdown();
  }
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------
function formatDate(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function escapeHtml(s: string): string {
  const div = document.createElement('div');
  div.textContent = s;
  return div.innerHTML;
}
