export const isWebkit = () => 'GestureEvent' in window;

// iPads say they are Macs, but only they have a touch screen
export const isIOS = () => isWebkit() && navigator.maxTouchPoints > 0;
