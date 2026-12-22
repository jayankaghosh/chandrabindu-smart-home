import {createRepeatCounter} from '../src/tv/keys';

describe('createRepeatCounter', () => {
  it('counts a held key and starts again after release or another key', () => {
    const c = createRepeatCounter();
    expect([c.down('right'), c.down('right'), c.down('right')]).toEqual([0, 1, 2]);
    c.up();
    expect(c.down('right')).toBe(0);
    expect(c.down('right')).toBe(1);
    expect(c.down('left')).toBe(0);
  });
});

import {createSelectHold} from '../src/tv/keys';

describe('createSelectHold', () => {
  it('clicks on a short press', () => {
    const h = createSelectHold();
    h.down(0);
    expect(h.up(200)).toBe('click');
  });
  it('opens the menu once after the hold and not a click', () => {
    const h = createSelectHold();
    h.down(0);
    expect([h.tick(400), h.tick(500), h.tick(600), h.up(700)]).toEqual(['none', 'menu', 'none', 'none']);
  });
  it('ignores repeated downs while held', () => {
    const h = createSelectHold();
    h.down(0);
    h.down(50);
    expect(h.up(100)).toBe('click');
  });
});
