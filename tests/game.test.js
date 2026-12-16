const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadGame() {
    const elements = {
        gameCanvas: {
            width: 960,
            height: 540,
            getContext: () => new Proxy({}, {
                get: (target, property) => target[property] || (() => {})
            })
        },
        health: {textContent: ""},
        score: {textContent: ""},
        status: {textContent: ""}
    };
    const context = vm.createContext({
        Date,
        document: {
            getElementById: id => elements[id],
            addEventListener: () => {},
            querySelectorAll: () => []
        },
        requestAnimationFrame: () => {}
    });

    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "game.js"), "utf8"), context);
    return context;
}

test("game initializes and renders its first frame", () => {
    assert.doesNotThrow(loadGame);
});

test("player passes upward through a one-way platform and lands from above", () => {
    const context = loadGame();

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
    const context = loadGame();

    vm.runInContext(`
        startLevelTwo();
        player.x = 120;
        player.y = 420;
        activateSwitch();
        activateSwitch();
        activateSwitch();
    `, context);

    assert.equal(vm.runInContext("switchEnergy", context), 0);
    assert.equal(vm.runInContext("temporaryPlatforms.length", context), 3);
    assert.equal(vm.runInContext("gameOver", context), false);
});
