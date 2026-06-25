/**
 * Note model, CRUD operations, and LocalStorage persistence.
 */

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  links: string[];   // IDs of linked notes (discovered via @mentions)
  createdAt: number;
  updatedAt: number;
}

// ---------------------------------------------------------------------------
const STORAGE_KEY = 'graphite-notes';
let notes: Note[] = [];
let listeners: Array<() => void> = [];

function notify() {
  listeners.forEach((fn) => fn());
}

export function onNotesChange(fn: () => void) {
  listeners.push(fn);
}

// ---------------------------------------------------------------------------
// Load / Save
// ---------------------------------------------------------------------------
export function loadNotes(): Note[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    notes = raw ? (JSON.parse(raw) as Note[]) : [];
  } catch {
    notes = [];
  }
  return notes;
}

export function saveNotes(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
  } catch (e) {
    console.error('[notes] Failed to save', e);
  }
  notify();
}

// ---------------------------------------------------------------------------
// CRUD
// ---------------------------------------------------------------------------
function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function createNote(
  title = 'Untitled',
  content = '',
  tags: string[] = [],
): Note {
  const note: Note = {
    id: uid(),
    title,
    content,
    tags,
    links: [],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  notes.push(note);
  saveNotes();
  return note;
}

export function updateNote(
  id: string,
  patch: Partial<Pick<Note, 'title' | 'content' | 'tags'>>,
): Note | null {
  const note = notes.find((n) => n.id === id);
  if (!note) return null;

  if (patch.title !== undefined) note.title = patch.title;
  if (patch.content !== undefined) {
    note.content = patch.content;
    // Re-discover links from content
    note.links = extractLinks(patch.content);
  }
  if (patch.tags !== undefined) note.tags = patch.tags;
  note.updatedAt = Date.now();
  saveNotes();
  return note;
}

export function deleteNote(id: string): void {
  notes = notes.filter((n) => n.id !== id);
  // Remove deleted note from other notes' link lists
  for (const n of notes) {
    n.links = n.links.filter((linkId) => linkId !== id);
  }
  saveNotes();
}

export function getNote(id: string): Note | undefined {
  return notes.find((n) => n.id === id);
}

export function getAllNotes(): Note[] {
  return notes;
}

export function searchNotes(query: string): Note[] {
  const q = query.toLowerCase().trim();
  if (!q) return notes;
  return notes.filter(
    (n) =>
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.tags.some((t) => t.toLowerCase().includes(q)),
  );
}

// ---------------------------------------------------------------------------
// Link extraction from @mention syntax
// ---------------------------------------------------------------------------
const MENTION_RE = /@(\w[\w\s-]*\w|\w)/g;

/**
 * Parse `content` and return IDs of notes that are mentioned via @title.
 * This is called automatically by `updateNote`.
 */
export function extractLinks(content: string): string[] {
  const titles = new Set<string>();
  let m: RegExpExecArray | null;
  const re = new RegExp(MENTION_RE.source, 'g');
  while ((m = re.exec(content)) !== null) {
    titles.add(m[1].trim().toLowerCase());
  }

  // Resolve titles to Note IDs (first match wins)
  const linkIds: string[] = [];
  for (const title of titles) {
    const found = notes.find((n) => n.title.toLowerCase() === title);
    if (found && !linkIds.includes(found.id)) {
      linkIds.push(found.id);
    }
  }
  return linkIds;
}
