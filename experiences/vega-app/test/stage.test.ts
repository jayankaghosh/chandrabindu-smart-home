import {createStage, nearest, Node, pictures, Spot} from '../src/games/stage';

const box = (x = 0): Node => ({k: 'box', x, y: 0, w: 10, h: 10, c: '#fff'});
const spot = (id: number, x: number, y: number, more: Partial<Spot> = {}): Spot => ({id, x, y, w: 100, h: 50, ...more});
const top = (kids: string[]): Node => ({k: 'g', x: 0, y: 0, w: 1280, h: 720, kids});

test('only what changed is drawn again, also when everything comes anew', () => {
  const s = createStage();
  s.apply({all: 1, set: {top: top(['1', '2']), 1: box(), 2: box(20)}}, 0);
  const a = jest.fn(), b = jest.fn();
  s.watch('1', a);
  s.watch('2', b);
  s.apply({set: {2: box(30)}}, 0);
  expect([a.mock.calls.length, b.mock.calls.length]).toEqual([0, 1]);
  s.apply({all: 1, set: {top: top(['1']), 1: box()}}, 0);
  expect(a).not.toHaveBeenCalled();
  expect(s.get('2')).toBeUndefined();
});

test('an arrow goes to the nearest button that way, and stays when there is none', () => {
  const l = [spot(1, 0, 0), spot(2, 200, 0), spot(3, 0, 100), spot(4, 400, 300)];
  expect(nearest(l, l[0], 'right')?.id).toBe(2);
  expect(nearest(l, l[0], 'down')?.id).toBe(3);
  expect(nearest(l, l[0], 'left')).toBeNull();
  // Sideways never leaves the row for something far below it.
  expect(nearest(l, l[1], 'right')).toBeNull();
});

test('the focus starts at the first button, and never by itself on the one in the corner', () => {
  const s = createStage();
  s.apply({all: 1, set: {}, focus: {page: 'a', spots: [spot(9, 1100, 0, {last: 1}), spot(1, 0, 0), spot(2, 200, 0, {first: 1})]}}, 0);
  expect(s.focused()?.id).toBe(2);
  s.apply({focus: {page: 'b', spots: [spot(9, 1100, 0, {last: 1})]}}, 0);
  expect(s.focused()).toBeNull();
  s.move('up');
  expect(s.focused()?.id).toBe(9);
});

test('a start button that comes later takes the focus, unless someone has moved it', () => {
  const s = createStage();
  s.apply({all: 1, set: {}, focus: {page: 'a', spots: [spot(1, 0, 0), spot(2, 200, 0)]}}, 0);
  s.apply({focus: {page: 'a', spots: [spot(1, 0, 0), spot(2, 200, 0), spot(3, 0, 100, {first: 1})]}}, 0);
  expect(s.focused()?.id).toBe(3);
  s.move('up');
  s.apply({focus: {page: 'a', spots: [spot(1, 0, 0), spot(2, 200, 0, {first: 1}), spot(3, 0, 100)]}}, 0);
  expect(s.focused()?.id).toBe(1);
  // The page itself says where to.
  s.apply({focus: {page: 'a', spots: [spot(1, 0, 0), spot(2, 200, 0)], to: 2}}, 0);
  expect(s.focused()?.id).toBe(2);
});

test('a button further down a list is scrolled to', () => {
  const s = createStage();
  const list: Node = {k: 'g', x: 0, y: 100, w: 400, h: 200, kids: [], scroll: 600};
  s.apply({all: 1, set: {top: top(['5']), 5: list}, focus: {page: 'a', spots: [spot(1, 0, 110, {scroll: 5, first: 1}), spot(2, 0, 400, {scroll: 5})]}}, 0);
  expect(s.offset('5')).toBe(0);
  s.move('down');
  expect(s.offset('5')).toBe(164);
  s.move('up');
  expect(s.offset('5')).toBe(0);
});

test('the hub hears of a button only when it asked to', () => {
  const s = createStage();
  s.apply({all: 1, set: {}, focus: {page: 'a', spots: [spot(1, 0, 0, {first: 1}), spot(2, 200, 0, {tell: 1})]}}, 0);
  expect(s.move('right')?.id).toBe(2);
  expect(s.move('right')).toBeNull();
  expect(s.move('left')).toBeNull();
});

test("the quickest message tells the hub's clock best", () => {
  const s = createStage();
  s.apply({now: 1000}, 1500);
  s.apply({now: 2000}, 2100);
  s.apply({now: 3000}, 3400);
  expect(s.skew()).toBe(100);
});

test('the pictures of a message, each once', () => {
  expect(pictures({set: {1: {k: 'img', x: 0, y: 0, w: 1, h: 1, src: '/a'}, 2: {k: 'img', x: 0, y: 0, w: 1, h: 1, src: '/a'}, 3: box()}})).toEqual(['/a']);
});
