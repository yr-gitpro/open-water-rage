import './styles/hud.css';
import { bootOpenWater } from './game/openWater.js';

// Let the browser paint the title screen immediately (<16ms) before WebGL initializes
requestAnimationFrame(() => setTimeout(bootOpenWater, 0));
