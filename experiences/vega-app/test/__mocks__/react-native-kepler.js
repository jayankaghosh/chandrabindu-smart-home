const React = require('react');
const {View} = require('react-native');

let onKey = null;
const setDestinations = jest.fn();

module.exports = {
  TVFocusGuideView: React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({setDestinations}), []);
    return React.createElement(View, props);
  }),
  setDestinations,
  useTVEventHandler: handler => {
    onKey = handler;
  },
  /** What the remote sends: 0 down, 1 up; a held key may repeat with another number. */
  sendKey: (eventType, eventKeyAction) => onKey({eventType, eventKeyAction}),
};
