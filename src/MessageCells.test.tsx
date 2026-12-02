import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MessageCells } from './MessageCells';

describe('local AI message cell preview', () => {
  it('displays the actual payload and separate historical MTS estimate', () => {
    const html = renderToStaticMarkup(<MessageCells text="ä🙂" />);
    expect(html).toContain('6 UTF-8 bytes · 48 payload bits · 1 snake cells');
    expect(html).toContain('Modeled comment body: 80 bits · 1 cells');
    expect(html).toContain('Historical TGRAM MTS parameters, not a live quote');
    expect(html).toContain('does not send, store, sign or charge anything');
  });

  it('reflects the 32-bit prefix at the MTS cell boundary', () => {
    const html = renderToStaticMarkup(<MessageCells text={'a'.repeat(124)} />);
    expect(html).toContain('992 payload bits · 1 snake cells');
    expect(html).toContain('Modeled comment body: 1024 bits · 2 cells');
  });
});
