# One Way Hero

A small two-level platform game built with Canvas and plain JavaScript. No build step or external packages are required.

## Run the game

Open `index.html` in a modern browser. Use the on-screen buttons on touch devices.

## Controls

- **Move:** Left/Right arrows or A/D
- **Jump:** Space, Up arrow, or W
- **Activate a Level 2 switch:** E
- **Pause/resume:** P or Escape, or the Pause button
- **Restart the current level:** R
- **Restart the whole game:** use the Restart Game button; after a Level 2 loss, press G
- **Select Level 2:** complete Level 1, then press 2 or choose Play Level 2

One-way platforms allow the hero to jump through from below and land from above. In Level 2, each nearby switch can be used once to create a temporary platform. Platforms last eight seconds; the level timer and switch energy are shown in the HUD.

Level 1 includes a checkpoint. Level 2 adds a moving platform, one-use switches, and a countdown. Best score, sound preference, and the Level 2 unlock are saved in the browser's local storage. Use the Sound button to mute or enable effects.

## Tests

Run the built-in Node.js test suite from the project directory:

```sh
node --test
```
