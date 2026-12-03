import { PortabilityError, type Portability } from '../modules/portability/index.mjs';
import { archiveProgressByte } from './archive-progress';

export type ArchiveRequestLifetime = {
 signal: AbortSignal;
 waitUntil: (work: Promise<unknown>) => void;
};

type ArchiveService = {
 exports: Portability['exports'] & {
  advance: (id: string, options: Parameters<Portability['exports']['advance']>[1], presentation: { includeOrderedHash: boolean }) => ReturnType<Portability['exports']['advance']>;
 };
};

export async function archiveStream(service: ArchiveService, lifetime?: ArchiveRequestLifetime): Promise<ReadableStream<Uint8Array>> {
 const signal = lifetime?.signal;
 let id: string | undefined;
 let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
 let closing: Promise<void> | undefined;
 const prepare = (async () => {
  id = await service.exports.create(undefined, { signal });
  // A one-shot download uses the checksum in the closing record.
  while ((await service.exports.advance(id, { maxParts: 16, signal }, { includeOrderedHash: false })).phase === 'building') {}
  signal?.throwIfAborted();
  return reader = (await service.exports.download(id)).getReader();
 })();
 // Keep an in-flight snapshot write alive until it can finish or be cleaned up.
 lifetime?.waitUntil(prepare.then(() => {}, () => {}));
 const cleanup = () => {
  if (closing) return closing;
  signal?.removeEventListener('abort', cleanup);
  closing = (async () => {
   await prepare.catch(() => {});
   try { await reader?.cancel(); }
   finally {
    if (id) {
     try { await service.exports.abort(id); }
     catch (error) {
      // Retention or erasure may already have removed the job and its copies.
      if (!(error instanceof PortabilityError) || error.code !== 'job_not_found') throw error;
     }
    }
   }
  })();
  lifetime?.waitUntil(closing);
  return closing;
 };
 signal?.addEventListener('abort', cleanup, { once: true });
 try {
  const source = await prepare;
  signal?.throwIfAborted();
  return new ReadableStream({
   async pull(controller) {
    try {
     const next = await source.read();
     signal?.throwIfAborted();
     if (next.done) {
      await cleanup();
      signal?.throwIfAborted();
      controller.close();
     } else controller.enqueue(next.value);
    } catch (error) {
     try { await cleanup(); }
     finally { controller.error(error); }
    }
   },
   cancel: cleanup,
  });
 } catch (error) {
  await cleanup();
  throw error;
 }
}

/** A response body nobody starts reading is cancelled after `grace`, so the snapshot under it is cleaned up through
 * the same cancel path as a client that went away. The runtime pulls a sent body at once; only a body that was
 * dropped (never sent) stays unread. The stream holds nothing until it is read, so it cannot pull on its own. */
export function cancelUnread(source: ReadableStream<Uint8Array>, waitUntil: (work: Promise<unknown>) => void, grace = 10_000): ReadableStream<Uint8Array> {
 const reader = source.getReader();
 let state: 'waiting' | 'reading' | 'expired' = 'waiting';
 waitUntil(new Promise(done => setTimeout(done, grace)).then(async () => {
  if (state !== 'waiting') return;
  state = 'expired';
  await reader.cancel('unread');
 }));
 return new ReadableStream<Uint8Array>({
  async pull(controller) {
   // A late read must fail, never end as a short archive.
   if (state === 'expired') throw new Error('Archive expired unread');
   state = 'reading';
   const next = await reader.read();
   if (next.done) controller.close();
   else controller.enqueue(next.value);
  },
  cancel: reason => reader.cancel(reason),
 }, { highWaterMark: 0 });
}

/** The acknowledgement carries no evidence. The archive still goes through the
 * same snapshot, audit and cancellation path after the response can flush. */
export function archiveWithProgress(
 prepare: (signal: AbortSignal) => Promise<ReadableStream<Uint8Array>>,
 signal: AbortSignal,
): ReadableStream<Uint8Array> {
 const canceled = new AbortController();
 const lifetime = AbortSignal.any([signal, canceled.signal]);
 let ready: Promise<ReadableStreamDefaultReader<Uint8Array>> | undefined;
 return new ReadableStream({
  start(controller) { controller.enqueue(Uint8Array.of(archiveProgressByte)); },
  async pull(controller) {
   const reader = await (ready ??= prepare(lifetime).then(source => source.getReader()));
   const next = await reader.read();
   if (next.done) controller.close();
   else controller.enqueue(next.value);
  },
  async cancel(reason) {
   canceled.abort(reason);
   const reader = await ready?.catch(() => undefined);
   await reader?.cancel(reason);
  },
 });
}
