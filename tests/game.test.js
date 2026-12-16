const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "style.css"), "utf8");
const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");

function loadGame(savedValues = new Map()) {
    const listeners = {};
    let now = 1000000;
    const drawnText = [];
    const touchButtons = ["ArrowLeft", "Space", "ArrowRight", "KeyE"].map(code => ({
        dataset: {key: code},
        handlers: {},
        addEventListener(type, listener) {
            this.handlers[type] = listener;
        }
    }));
    const elements = {
        gameCanvas: {
            width: 960,
            height: 540,
            style: {},
            getContext: () => new Proxy({}, {
                get: (target, property) => target[property] || ((...args) => {
                    if (property === "fillText") drawnText.push(args[0]);
                })
            })
        },
        health: {textContent: ""},
        healthIndicator: {className: ""},
        score: {textContent: ""},
        bestScore: {textContent: ""},
        status: {textContent: ""},
        levelTwoButton: {disabled: true},
        pauseButton: {textContent: "", setAttribute(name, value) { this[name] = value; }},
        soundButton: {textContent: "", setAttribute(name, value) { this[name] = value; }},
        tutorialAnnouncement: {textContent: ""},
        switchAnnouncement: {textContent: ""},
        levelResources: {hidden: true, textContent: "", className: ""}
    };
    const documentObject = {
        hidden: false,
        getElementById: id => elements[id],
        addEventListener: (type, listener) => {
            listeners[type] = listeners[type] || [];
            listeners[type].push(listener);
        },
        querySelectorAll: () => touchButtons
    };
    const audioStats = {played: 0};
    const windowObject = {
        devicePixelRatio: 2,
        AudioContext: class {
            constructor() {
                this.currentTime = 0;
                this.destination = {};
            }
            createOscillator() {
                return {
                    frequency: {value: 0},
                    connect() {},
                    start: () => { audioStats.played++; },
                    stop() {}
                };
            }
            createGain() {
                return {
                    gain: {
                        setValueAtTime() {},
                        exponentialRampToValueAtTime() {}
                    },
                    connect() {}
                };
            }
        },
        addEventListener: (type, listener) => {
            listeners[`window:${type}`] = listener;
        }
    };
    const context = vm.createContext({
        Date: {now: () => now},
        document: documentObject,
        window: windowObject,
        localStorage: {
            getItem: key => savedValues.get(key) || null,
            setItem: (key, value) => savedValues.set(key, value)
        },
        requestAnimationFrame: () => {}
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8"), context);
    return {
        context,
        listeners,
        savedValues,
        elements,
        audioStats,
        drawnText,
        windowObject,
        documentObject,
        touchButtons,
        advanceTime: milliseconds => { now += milliseconds; }
    };
}

test("game initializes and renders its first frame", () => {
    assert.doesNotThrow(() => loadGame());
});

test("obsolete movement and jump flags are absent from game state", () => {
    const {context} = loadGame();

    assert.equal(vm.runInContext("typeof hasMoved", context), "undefined");
    assert.equal(vm.runInContext("typeof hasJumped", context), "undefined");
    assert.equal(vm.runInContext("typeof player.jumping", context), "undefined");
});

test("player passes upward through a one-way platform and lands from above", () => {
    const {context} = loadGame();

    vm.runInContext(`
        player.x = 180;
        player.y = 430;
        player.velocityY = -15;
        for (let frame = 0; frame < 5; frame++) update();
    `, context);

    assert.equal(vm.runInContext("player.grounded", context), false);
    assert.ok(vm.runInContext("player.y + player.height", context) < 410);

    vm.runInContext(`
        player.y = 360;
        player.velocityY = 12;
        update();
    `, context);

    assert.equal(vm.runInContext("player.grounded", context), true);
    assert.equal(vm.runInContext("player.y", context), 370);
    assert.equal(vm.runInContext("player.velocityY", context), 0);
});

test("using all switch energy does not end the level", () => {
    const {context} = loadGame();

    vm.runInContext(`
        level2Unlocked = true;
        startLevelTwo();
        player.x = 120;
        player.y = 420;
        activateSwitch();
        player.x = 420;
        activateSwitch();
        player.x = 670;
        activateSwitch();
    `, context);

    assert.equal(vm.runInContext("switchEnergy", context), 0);
    assert.equal(vm.runInContext("temporaryPlatforms.length", context), 3);
    assert.equal(vm.runInContext("gameOver", context), false);
});

test("each Level 2 switch can only be activated once", () => {
    const {context} = loadGame();

    vm.runInContext(`
        level2Unlocked = true;
        startLevelTwo();
        player.x = 120;
        player.y = 420;
        activateSwitch();
        activateSwitch();
    `, context);

    assert.equal(vm.runInContext("switchEnergy", context), 2);
    assert.equal(vm.runInContext("temporaryPlatforms.length", context), 1);
});

test("Level 2 moving platform moves and reverses within its track", () => {
    const {context} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); update()", context);
    assert.equal(vm.runInContext("levelTwoPlatforms[5].x", context), 331.1);

    vm.runInContext("for (let frame = 0; frame < 100; frame++) update()", context);

    const x = vm.runInContext("levelTwoPlatforms[5].x", context);
    const direction = vm.runInContext("levelTwoPlatforms[5].movement.direction", context);
    assert.ok(x >= 300 && x <= 400);
    assert.equal(direction, -1);
});

test("player rides the Level 2 moving platform while standing on it", () => {
    const {context} = loadGame();

    vm.runInContext(`
        level2Unlocked = true;
        startLevelTwo();
        const movingPlatform = levelTwoPlatforms[5];
        player.x = movingPlatform.x + 10;
        player.y = movingPlatform.y - player.height;
        player.grounded = true;
        standingPlatform = movingPlatform;
        update();
    `, context);

    assert.ok(Math.abs(vm.runInContext("player.x", context) - 341.1) < 0.001);
    assert.equal(vm.runInContext("player.grounded", context), true);
});

test("moving platforms display a direction cue", () => {
    const {context, drawnText} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); drawPlatforms()", context);

    assert.ok(drawnText.includes("↔"));
});

test("switch activation feedback is announced accessibly", () => {
    const {context, elements} = loadGame();

    vm.runInContext(`
        level2Unlocked = true;
        startLevelTwo();
        player.x = 120;
        player.y = 420;
        activateSwitch();
    `, context);

    assert.equal(elements.switchAnnouncement.textContent, "Switch activated! Platform lasts 8 seconds.");
});

test("switches cannot be activated outside active Level 2 play", () => {
    const {context} = loadGame();

    vm.runInContext("player.x = 120; player.y = 420; activateSwitch()", context);
    assert.equal(vm.runInContext("switchEnergy", context), 3);

    vm.runInContext("level2Unlocked = true; startLevelTwo(); paused = true; activateSwitch()", context);
    assert.equal(vm.runInContext("switchEnergy", context), 3);
    assert.equal(vm.runInContext("temporaryPlatforms.length", context), 0);
});

test("R restarts Level 2 instead of returning to Level 1", () => {
    const {context, listeners} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); player.x = 300; switchEnergy = 1;", context);
    listeners.keydown[0]({code: "KeyR", preventDefault() {}});

    assert.equal(vm.runInContext("level", context), 2);
    assert.equal(vm.runInContext("player.x", context), 60);
    assert.equal(vm.runInContext("switchEnergy", context), 3);
    assert.equal(vm.runInContext("gameOver", context), false);
});

test("Digit 2 starts the unlocked Level 2 after winning Level 1", () => {
    const {context, listeners} = loadGame();

    vm.runInContext("level2Unlocked = true; won = true", context);
    listeners.keydown[0]({code: "Digit2", preventDefault() {}});

    assert.equal(vm.runInContext("level", context), 2);
    assert.equal(vm.runInContext("won", context), false);
});

test("restarting a paused Level 2 resumes play and clears held keys", () => {
    const {context, listeners} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); paused = true; keys.KeyD = true", context);
    listeners.keydown[0]({code: "KeyR", preventDefault() {}});

    assert.equal(vm.runInContext("paused", context), false);
    assert.equal(vm.runInContext("keys.KeyD", context), undefined);
    assert.equal(vm.runInContext("level", context), 2);
});

test("full restart resets run state without revoking saved progression", () => {
    const savedValues = new Map([["oneWayHeroLevel2Unlocked", "true"]]);
    const {context, elements} = loadGame(savedValues);

    vm.runInContext(`
        score = 20;
        health = 1;
        checkpointReached = true;
        coins[0].collected = true;
        restartGame();
    `, context);

    assert.equal(vm.runInContext("level", context), 1);
    assert.equal(vm.runInContext("score", context), 0);
    assert.equal(vm.runInContext("health", context), 3);
    assert.equal(vm.runInContext("coins[0].collected", context), false);
    assert.equal(vm.runInContext("checkpointReached", context), false);
    assert.equal(vm.runInContext("level2Unlocked", context), true);
    assert.equal(elements.levelTwoButton.disabled, false);
});

test("horizontal movement scales with elapsed frame time", () => {
    const {context} = loadGame();

    vm.runInContext(`
        keys.KeyD = true;
        update(0.5);
    `, context);

    assert.equal(vm.runInContext("player.x", context), 62.5);
});

test("jump pressed shortly before landing is buffered", () => {
    const {context, listeners} = loadGame();

    vm.runInContext(`
        player.x = 180;
        player.y = 360;
        player.velocityY = 12;
        player.grounded = false;
    `, context);
    listeners.keydown[0]({code: "Space", preventDefault() {}});
    vm.runInContext("update()", context);

    assert.equal(vm.runInContext("player.grounded", context), false);
    assert.equal(vm.runInContext("player.velocityY", context), -13);
    assert.equal(vm.runInContext("jumpBufferTime", context), 0);
});

test("repeated pause key presses do not undo the pause state", () => {
    const {context, listeners} = loadGame();
    const event = {code: "KeyP", preventDefault() {}};

    listeners.keydown[0](event);
    listeners.keydown[0]({...event, repeat: true});

    assert.equal(vm.runInContext("paused", context), true);

    vm.runInContext("keys.KeyD = true", context);
    listeners["window:blur"]();
    assert.equal(vm.runInContext("keys.KeyD", context), undefined);
});

test("reaching the Level 1 checkpoint changes the respawn location", () => {
    const {context} = loadGame();

    vm.runInContext(`
        player.x = 360;
        player.y = 450;
        player.velocityY = 10;
        update();
        health = 2;
        respawn();
    `, context);

    assert.equal(vm.runInContext("checkpointReached", context), true);
    assert.equal(vm.runInContext("player.x", context), 365);
    assert.equal(vm.runInContext("player.y", context), 460);
});

test("best score persists and updates the HUD", () => {
    const {context, savedValues, elements} = loadGame();

    vm.runInContext("score = 30; updateHUD()", context);

    assert.equal(savedValues.get("oneWayHeroBestScore"), "30");
    assert.equal(elements.bestScore.textContent, 30);
});

test("invalid saved best scores safely fall back to zero", () => {
    const savedValues = new Map([["oneWayHeroBestScore", "not-a-score"]]);
    const {context, elements} = loadGame(savedValues);

    assert.equal(vm.runInContext("bestScore", context), 0);
    assert.equal(elements.bestScore.textContent, 0);
});

test("collecting a coin awards points only once", () => {
    const {context, elements} = loadGame();

    vm.runInContext("player.x = 185; player.y = 350; update(); update()", context);

    assert.equal(vm.runInContext("score", context), 10);
    assert.equal(vm.runInContext("coins[0].collected", context), true);
    assert.equal(elements.score.textContent, 10);
});

test("Level 2 unlock persists and enables its selection button", () => {
    const {context, savedValues, elements} = loadGame();

    vm.runInContext("player.x = 905; player.y = 460; update()", context);

    assert.equal(savedValues.get("oneWayHeroLevel2Unlocked"), "true");
    assert.equal(elements.levelTwoButton.disabled, false);

    const reloaded = loadGame(savedValues);
    assert.equal(vm.runInContext("level2Unlocked", reloaded.context), true);
});

test("canvas backing resolution scales for high-DPI displays", () => {
    const {context, elements} = loadGame();

    assert.equal(elements.gameCanvas.width, 1920);
    assert.equal(elements.gameCanvas.height, 1080);

    vm.runInContext("player.x = 945; update()", context);
    assert.equal(vm.runInContext("player.x", context), 930);
});

test("game canvas and status expose keyboard and screen-reader guidance", () => {
    assert.match(html, /<canvas[^>]*tabindex="0"[^>]*aria-label=/);
    assert.match(html, /aria-describedby="gameInstructions"/);
    assert.match(html, /id="status" role="status" aria-live="polite"/);
    assert.match(html, /One-way platforms let you jump through from below; land on top/);
    assert.match(html, /id="tutorialAnnouncement" class="visually-hidden" role="status"/);
    assert.match(html, /aria-live="polite" aria-atomic="true">🪙 Coins/);
});

test("progressive tutorial instructions are announced to assistive technology", () => {
    const {context, elements} = loadGame();

    vm.runInContext("keys.KeyD = true; update()", context);

    assert.equal(elements.tutorialAnnouncement.textContent, "Great! Press Space, ↑, or W to jump.");
});

test("pause control toggles pause state and updates its label", () => {
    const {context, elements} = loadGame();

    vm.runInContext("togglePause()", context);
    assert.equal(vm.runInContext("paused", context), true);
    assert.equal(elements.pauseButton.textContent, "Resume");
    assert.equal(elements.pauseButton["aria-pressed"], "true");

    vm.runInContext("togglePause()", context);
    assert.equal(vm.runInContext("paused", context), false);
    assert.equal(elements.pauseButton.textContent, "Pause");
    assert.equal(elements.pauseButton["aria-pressed"], "false");
});

test("sound effects can be enabled and muted persistently", () => {
    const {context, elements, savedValues, audioStats} = loadGame();

    vm.runInContext("toggleSound(); playSound(440, 0.1)", context);
    assert.equal(savedValues.get("oneWayHeroSoundEnabled"), "true");
    assert.equal(elements.soundButton.textContent, "Sound: On");
    assert.equal(elements.soundButton["aria-pressed"], "true");
    assert.equal(audioStats.played, 1);

    vm.runInContext("toggleSound(); playSound(440, 0.1)", context);
    assert.equal(elements.soundButton.textContent, "Sound: Off");
    assert.equal(audioStats.played, 1);
});

test("sound control is disabled when Web Audio is unavailable", () => {
    const {context, elements, windowObject} = loadGame();
    windowObject.AudioContext = undefined;

    vm.runInContext("updateHUD(); toggleSound()", context);

    assert.equal(elements.soundButton.disabled, true);
    assert.equal(vm.runInContext("soundEnabled", context), false);
});

test("win screen summarizes the score and newly unlocked level", () => {
    const {context, drawnText} = loadGame();

    vm.runInContext("won = true; level2Unlocked = true; score = 30; draw()", context);

    assert.ok(drawnText.includes("LEVEL 1 COMPLETE!"));
    assert.ok(drawnText.includes("Coins collected: 30"));
    assert.ok(drawnText.includes("Level 2 is unlocked!"));
});

test("lose state explains when health runs out", () => {
    const {context, elements, drawnText} = loadGame();

    vm.runInContext("health = 1; player.y = 541; update(); draw()", context);

    assert.equal(vm.runInContext("gameOver", context), true);
    assert.equal(elements.status.textContent, "GAME OVER: No health remains.");
    assert.ok(drawnText.includes("No health remains."));
});

test("Level 2 timeout reports its own loss reason", () => {
    const {context, elements, advanceTime} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); levelTime = 1", context);
    advanceTime(1000);
    vm.runInContext("update()", context);

    assert.equal(vm.runInContext("gameOver", context), true);
    assert.equal(elements.status.textContent, "GAME OVER: Time ran out.");
});

test("a timeout on the exit cannot also complete the level", () => {
    const {context, advanceTime} = loadGame();

    vm.runInContext(`
        level2Unlocked = true;
        startLevelTwo();
        levelTime = 1;
        player.x = 905;
        player.y = 460;
    `, context);
    advanceTime(1000);
    vm.runInContext("update()", context);

    assert.equal(vm.runInContext("gameOver", context), true);
    assert.equal(vm.runInContext("won", context), false);
});

test("keyboard movement and jumping can complete both levels", () => {
    const {context} = loadGame();

    vm.runInContext(`
        for (let frame = 0; frame < 1200 && !won && !gameOver; frame++) {
            if (player.grounded && player.x < 890) requestJump();
            keys.KeyD = true;
            update();
        }
    `, context);
    assert.equal(vm.runInContext("won", context), true, "Level 1 should be completable");

    vm.runInContext(`
        startLevelTwo();
        for (let frame = 0; frame < 1200 && !won && !gameOver; frame++) {
            if (player.grounded && player.x < 890) requestJump();
            keys.KeyD = true;
            update();
        }
    `, context);

    assert.equal(vm.runInContext("won", context), true, "Level 2 should be completable");
});

test("Level 2 timer and switch energy are exposed in the HUD", () => {
    const {context, elements} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo()", context);

    assert.equal(elements.levelResources.hidden, false);
    assert.equal(elements.levelResources.textContent, "Switch energy: 3 | Time: 2:00");
});

test("low switch energy is visibly and accessibly highlighted", () => {
    const {context, elements} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); switchEnergy = 1; updateHUD()", context);

    assert.equal(elements.levelResources.className, "warning");

    vm.runInContext("switchEnergy = 3; updateHUD()", context);
    assert.equal(elements.levelResources.className, "");
});

test("low remaining time uses the resource warning style", () => {
    const {context, elements} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); levelTime = 10; updateHUD()", context);

    assert.equal(elements.levelResources.className, "warning");
});

test("low health is highlighted before the final fall", () => {
    const {context, elements} = loadGame();

    vm.runInContext("health = 1; updateHUD()", context);
    assert.equal(elements.healthIndicator.className, "health-warning");

    vm.runInContext("health = 3; updateHUD()", context);
    assert.equal(elements.healthIndicator.className, "");
});

test("Level 2 timer and temporary platforms stop aging while paused", () => {
    const {context, advanceTime} = loadGame();

    vm.runInContext(`
        level2Unlocked = true;
        startLevelTwo();
        player.x = 120;
        player.y = 420;
        activateSwitch();
        togglePause();
    `, context);
    advanceTime(5000);
    vm.runInContext("togglePause(); update()", context);

    assert.equal(vm.runInContext("levelTime", context), 120);
    assert.equal(vm.runInContext("temporaryPlatforms.length", context), 1);
});

test("hiding the page pauses gameplay and returning resumes it", () => {
    const {context, documentObject, listeners, advanceTime} = loadGame();

    vm.runInContext("level2Unlocked = true; startLevelTwo(); player.x = 120; player.y = 420; activateSwitch()", context);
    documentObject.hidden = true;
    listeners.visibilitychange[0]();
    assert.equal(vm.runInContext("paused", context), true);

    advanceTime(5000);
    documentObject.hidden = false;
    listeners.visibilitychange[0]();
    vm.runInContext("update()", context);

    assert.equal(vm.runInContext("paused", context), false);
    assert.equal(vm.runInContext("levelTime", context), 120);
    assert.equal(vm.runInContext("temporaryPlatforms.length", context), 1);
});

test("mobile touch targets stay large and responsive HUD can wrap", () => {
    assert.match(css, /\.touch-controls button\s*\{[^}]*min-height:\s*48px/s);
    assert.match(css, /\.hud\s*\{[^}]*flex-wrap:\s*wrap/s);
});

test("touch movement starts on pointer down and stops on release", () => {
    const {context, touchButtons} = loadGame();
    const leftButton = touchButtons[0];
    const pointerEvent = {preventDefault() {}};

    leftButton.handlers.pointerdown(pointerEvent);
    vm.runInContext("update()", context);
    assert.equal(vm.runInContext("player.x", context), 55);

    leftButton.handlers.pointerup();
    vm.runInContext("update()", context);
    assert.equal(vm.runInContext("player.x", context), 55);
});

test("keyboard-activated touch buttons provide a single accessible action", () => {
    const {context, touchButtons} = loadGame();

    touchButtons[2].handlers.click({detail: 0});
    assert.equal(vm.runInContext("player.x", context), 65);

    touchButtons[2].handlers.click({detail: 1});
    assert.equal(vm.runInContext("player.x", context), 65);
});

test("Space on the focused jump button does not queue a duplicate jump", () => {
    const {context, listeners, touchButtons} = loadGame();

    vm.runInContext("player.grounded = true", context);
    listeners.keydown[0]({code: "Space", preventDefault() {}});
    touchButtons[1].handlers.click({detail: 0});

    assert.equal(vm.runInContext("player.velocityY", context), -13);
    assert.equal(vm.runInContext("jumpBufferTime", context), 0);
});

test("README documents startup, controls, persistence, and tests", () => {
    assert.match(readme, /Open `index\.html`/);
    assert.match(readme, /Level 1 includes a checkpoint/);
    assert.match(readme, /moving platform, one-use switches/);
    assert.match(readme, /Best score, sound preference, and the Level 2 unlock/);
    assert.match(readme, /node --test/);
});

test("player can jump briefly after stepping off a platform", () => {
    const {context, listeners} = loadGame();

    vm.runInContext(`
        player.x = 131;
        player.y = 370;
        player.grounded = true;
        keys.ArrowLeft = true;
        update();
        keys.ArrowLeft = false;
    `, context);
    listeners.keydown[0]({code: "Space", preventDefault() {}});

    assert.equal(vm.runInContext("player.velocityY", context), -13);
    assert.equal(vm.runInContext("coyoteTime", context), 0);
});
