import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LocalAI } from './LocalAI';

it('distinguishes the separate bot from payments for this local chat', () => {
  const html = renderToStaticMarkup(<LocalAI walletAddress="" />);
  expect(html).toContain('Bot-paid transactions are not connected to this local chat');
  expect(html).toContain('https://t.me/toncoing_bot');
  expect(html).toContain('does not send this chat or link its messages to a transaction');
  expect(html).toContain('/github and /repos');
  expect(html).toContain('cannot create, commit, push or merge');
});
