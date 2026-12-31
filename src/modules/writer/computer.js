// The writer on the person's own computer, through the helper in local/server.mjs. It is free, and the words stay there.
// The first script downloads it, which can take as long as it needs. After that a slow computer gets a few minutes.
import { fail } from './chat.js';

const home = () => ['localhost', '127.0.0.1'].includes(location.hostname);

// Out: { state: 'ready' | 'missing' | 'none', mb }, or null when there is no helper, such as on the website
export async function computerAi() {
  if (!home()) return null;
  try {
    const { writer } = await (await fetch('/local/status')).json();
    return writer ?? null;
  } catch {
    return null;
  }
}

async function* linesOf(body) {
  // Safari before version 27 cannot loop over a stream with for await.
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      const lines = (rest + value).split('\n');
      rest = lines.pop();
      yield* lines;
    }
  } finally {
    reader.cancel().catch(() => {}); // nobody needs the rest after an answer or an error
  }
}

export async function ask({ text, onProgress, signal }) {
  try {
    const answer = await fetch('/local/write', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    });
    if (!answer.ok) throw fail('WRITER_FAILED');
    for await (const line of linesOf(answer.body)) {
      const news = JSON.parse(line);
      if (news.error) throw fail(news.error);
      if (news.text) return news.text.replace(/^[\s\S]*<\/think>/i, '');
      onProgress?.(news.progress);
    }
    throw fail('WRITER_FAILED');
  } catch (error) {
    signal?.throwIfAborted();
    throw typeof error.code === 'string' ? error : fail('HELPER_CLOSED');
  }
}
