import { useSyncExternalStore } from "react";

/**
 * Session-scoped like state, shared across every view of the same entity.
 *
 * The feed and the post detail page render the same post through different
 * components, and comment likes live in the detail page only — but a like
 * toggled anywhere must read back everywhere that entity is shown. Without
 * a shared store, the feed's local useState and the detail page's static
 * mock value drift apart the moment you navigate.
 *
 * TODO(backend): this state lives in session memory — it survives
 * client-side navigation and dies on a full refresh. Real persistence waits
 * on the like API (POST /api/.../like).
 */

interface LikeState {
  liked: boolean;
  likes: number;
}

/**
 * Keep the optimistic count physically possible. The liked flag and
 * count are synced separately, so a stale pair can otherwise read
 * liked=true with likes=0 and an unlike would display -1.
 */
export function normalizeLikeState(state: LikeState): LikeState {
  const floor = state.liked ? 1 : 0;
  const likes = Number.isFinite(state.likes)
    ? Math.max(floor, Math.floor(state.likes))
    : floor;
  return { liked: state.liked, likes };
}

const store = new Map<string, LikeState>();
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function seed(key: string, initialLiked: boolean, initialLikes: number) {
  if (!store.has(key)) {
    store.set(key, normalizeLikeState({ liked: initialLiked, likes: initialLikes }));
  }
}

function getSnapshot(key: string): LikeState {
  // useSyncExternalStore requires a cached, referentially-stable snapshot —
  // toggles replace the entry with a NEW object, so this read stays cheap
  // and getSnapshotInProgression never returns a mutated value.
  return store.get(key) ?? { liked: false, likes: 0 };
}

/**
 * Toggle a like. Computed purely from the current entry (no setState nested
 * inside an updater — audit P0-2 — StrictMode double-fire cannot shift the
 * count), and the result is stored as a fresh object.
 */
export function toggleLike(key: string) {
  const current = store.get(key);
  if (!current) return;
  const nextLiked = !current.liked;
  store.set(
    key,
    normalizeLikeState({
      liked: nextLiked,
      likes: current.likes + (nextLiked ? 1 : -1),
    })
  );
  emit();
}

/**
 * Overwrite ONLY the like count from a fresh server fetch, preserving
 * the local `liked` boolean — the user's own toggle owns `liked`; the
 * poll only corrects the count when other people like/unlike. Never
 * creates an entry: only keys the UI has already seeded (via
 * useLikeState) are synced, so the server `liked` value is never
 * clobbered by a poll that ran before the post rendered.
 */
export function syncLikeCount(key: string, likes: number) {
  const current = store.get(key);
  if (!current) return;
  const next = normalizeLikeState({ ...current, likes });
  if (current.likes === next.likes) return;
  store.set(key, next);
  emit();
}

/**
 * Overwrite ONLY the `liked` boolean from a fresh authenticated fetch,
 * preserving the local `likes` count — the mirror of syncLikeCount.
 * The feed and the post detail page are server components: they fetch
 * /api/posts WITHOUT a token, so the backend returns is_liked=false for
 * every post and the LikeButton seeds its heart as unfilled even for
 * posts the user already liked. This is how the client-side hydration
 * (LikeHydrator) corrects that seed once a session exists. Never
 * creates an entry: only keys the UI has already seeded (via
 * useLikeState) are synced.
 */
export function syncLiked(key: string, liked: boolean) {
  const current = store.get(key);
  if (!current) return;
  const next = normalizeLikeState({ ...current, liked });
  if (current.liked === next.liked && current.likes === next.likes) return;
  store.set(key, next);
  emit();
}

/**
 * Read + toggle the like state for one entity. The entry is seeded from the
 * entity's initial values the first time the key is accessed, so the mock
 * baseline (e.g. a post that ships already liked) is respected.
 */
export function useLikeState(
  key: string,
  initialLiked: boolean,
  initialLikes: number
): [LikeState, () => void] {
  seed(key, initialLiked, initialLikes);
  const state = useSyncExternalStore(
    subscribe,
    () => getSnapshot(key),
    () => getSnapshot(key)
  );
  return [state, () => toggleLike(key)];
}
