import {whatsOn, valueLabel, countsAsOn} from '../src/shared';
test('shared web logic loads', () => {
  const fan = {code: 'fan_speed', name: 'Fan', type: 'Enum', range: ['0', '25', '50']};
  expect(valueLabel(fan as any, '25')).toBe('Low');
  expect(countsAsOn({code: 's', name: 'S', type: 'Boolean', protected: true} as any, true)).toBe(false);
  expect(whatsOn([], {})).toEqual([]);
});
