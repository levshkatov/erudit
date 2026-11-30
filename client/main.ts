import { initGame } from './game.ts';
import { initHome } from './home.ts';
import { initJoin } from './join.ts';

const page = document.body.dataset['page'];
if (page === 'home') initHome();
else if (page === 'join') initJoin();
else if (page === 'game') initGame();
