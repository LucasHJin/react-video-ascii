import { compareScene, prepare } from './visual.js';
import { frameTime, playback, stopClock } from './speed.js';

window.bench = { prepare, compareScene, frameTime, playback, stopClock };
