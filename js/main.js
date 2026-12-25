import { setupDesktop } from './desktop.js';
import { setupRoom } from './room.js';
import { setupSound } from './sound.js';

setupSound();
setupRoom(setupDesktop());
