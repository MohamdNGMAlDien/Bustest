import { injectStyles } from './ui/styles.js';
import { Game } from './game/game.js';

injectStyles();
const canvas = document.getElementById('game-canvas');
const ui = document.getElementById('ui');
const game = new Game(canvas, ui);
// handy for tuning in the browser console: window.game.sim.physics.state
window.game = game;
