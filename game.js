
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const GAME_WIDTH = 960;
const GAME_HEIGHT = 540;

function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = GAME_WIDTH * ratio;
    canvas.height = GAME_HEIGHT * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}

resizeCanvas();
window.addEventListener("resize", resizeCanvas);

let keys = {};
let score = 0;
const storedBestScore = Number(localStorage.getItem("oneWayHeroBestScore") || 0);
let bestScore = Number.isSafeInteger(storedBestScore) && storedBestScore >= 0 ? storedBestScore : 0;
let soundEnabled = localStorage.getItem("oneWayHeroSoundEnabled") === "true";
let audioContext = null;
let health = 3;
let paused = false;
let gameOver = false;
let lossReason = "";
let won = false;
let tutorialStep = 0;
let hasMoved = false;
let hasJumped = false;
let tutorialMessage = "Move left or right with ← → or A / D.";
let level = 1;
let level2Unlocked = localStorage.getItem("oneWayHeroLevel2Unlocked") === "true";
let switchEnergy = 3;
let levelTime = 120;
let lastTimerTick = Date.now();
let temporaryPlatforms = [];
let switchMessage = "";
let switchMessageUntil = 0;
let lastFrameTime = null;
let jumpBufferTime = 0;
let coyoteTime = 0;
let pauseStartedAt = 0;
let pausedForVisibility = false;
let checkpoint = {x: 60, y: 420};
let checkpointReached = false;

const levelTwoPlatforms = [
    {x: 0, y: 500, width: 190, height: 40},
    {x: 260, y: 500, width: 160, height: 40},
    {x: 500, y: 500, width: 150, height: 40},
    {x: 760, y: 500, width: 200, height: 40},
    {x: 120, y: 410, width: 100, height: 15},
    {x: 330, y: 370, width: 100, height: 15, movement: {minX: 300, maxX: 400, speed: 1.1, direction: 1}},
    {x: 570, y: 400, width: 100, height: 15},
    {x: 790, y: 350, width: 100, height: 15}
];
const switches = [{x: 150, y: 470}, {x: 450, y: 470}, {x: 700, y: 470}];
let activatedSwitches = new Set();

// HERO
const player = {
    x: 60,
    y: 420,
    width: 30,
    height: 40,
    speed: 5,
    velocityY: 0,
    jumping: false,
    grounded: false
};
let standingPlatform = null;

// ONE WAY PLATFORMS
const platforms = [
    {x: 0, y: 500, width: 250, height: 40},
    {x: 160, y: 410, width: 110, height: 15},
    {x: 350, y: 500, width: 250, height: 40},
    {x: 350, y: 350, width: 120, height: 15},
    {x: 520, y: 400, width: 110, height: 15},
    {x: 700, y: 500, width: 260, height: 40},
    {x: 700, y: 330, width: 120, height: 15},
    {x: 820, y: 420, width: 100, height: 15}
];

const levelOnePlatforms = platforms;
let activePlatforms = levelOnePlatforms;

// COINS
let coins = [
    {x: 200, y: 370, collected: false},
    {x: 390, y: 310, collected: false},
    {x: 560, y: 360, collected: false},
    {x: 750, y: 290, collected: false},
    {x: 860, y: 380, collected: false}
];

// KEYBOARD CONTROLS
document.addEventListener("keydown", function(e) {
    keys[e.code] = true;

    if (["ArrowUp", "ArrowDown", "ArrowLeft",
         "ArrowRight", "Space"].includes(e.code)) {
        e.preventDefault();
    }
    if (e.repeat) return;

    if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        requestJump();
    }

    if (e.code === "KeyP" || e.code === "Escape") togglePause();

    if (e.code === "KeyR") restartLevel();
    if (e.code === "KeyG" && level === 2 && gameOver) restartGame();
    if (e.code === "KeyE" && level === 2 && !paused && !gameOver && !won) activateSwitch();
    if (e.code === "Digit2" && level2Unlocked && level === 1 && won) startLevelTwo();
});

document.addEventListener("keyup", function(e) {
    keys[e.code] = false;
});

window.addEventListener("blur", () => {
    keys = {};
});

document.addEventListener("visibilitychange", () => {
    if (document.hidden && !paused && !gameOver && !won) {
        pausedForVisibility = true;
        togglePause();
    } else if (!document.hidden && pausedForVisibility) {
        pausedForVisibility = false;
        togglePause();
    }
});

document.querySelectorAll("[data-key]").forEach(button => {
    const code = button.dataset.key;
    button.addEventListener("pointerdown", event => {
        event.preventDefault();
        keys[code] = true;
        if (code === "Space") requestJump();
        if (code === "KeyE") activateSwitch();
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(type => button.addEventListener(type, () => keys[code] = false));
    button.addEventListener("click", event => {
        if (event.detail !== 0 || paused || gameOver || won) return;
        if (code === "Space") {
            if (!keys.Space) requestJump();
        } else if (code === "KeyE") {
            activateSwitch();
        } else if (code === "ArrowLeft") {
            player.x = Math.max(0, player.x - player.speed);
        } else if (code === "ArrowRight") {
            player.x = Math.min(GAME_WIDTH - player.width, player.x + player.speed);
        }
    });
});

// RESTART GAME
function restartGame() {
    keys = {};
    level = 1;
    activePlatforms = levelOnePlatforms;
    temporaryPlatforms = [];
    switchEnergy = 3;
    activatedSwitches = new Set();
    checkpoint = {x: 60, y: 420};
    checkpointReached = false;
    levelTime = 120;
    lastTimerTick = Date.now();
    resetPlayer();
    score = 0;
    health = 3;
    coins = initialCoins.map(coin => ({...coin, collected: false}));
    paused = false;
    pauseStartedAt = 0;
    gameOver = false;
    lossReason = "";
    won = false;
    tutorialStep = 0;
    hasMoved = false;
    hasJumped = false;
    tutorialMessage = "Move left or right with ← → or A / D.";
    updateHUD();
}

function resetPlayer() {
    player.x = 60;
    player.y = 420;
    player.velocityY = 0;
    player.grounded = false;
    standingPlatform = null;
    jumpBufferTime = 0;
    coyoteTime = 0;

}

function requestJump() {
    if (paused || gameOver || won) return;
    jumpBufferTime = 120;
    tryBufferedJump();
}

function tryBufferedJump() {
    if (jumpBufferTime <= 0 || (!player.grounded && coyoteTime <= 0) || paused || gameOver || won) return;
    player.velocityY = -13;
    player.grounded = false;
    jumpBufferTime = 0;
    coyoteTime = 0;
    playSound(540, 0.08);
    if (tutorialStep === 1) {
        hasJumped = true;
        tutorialStep = 2;
        tutorialMessage = "Land on a platform. You can pass up through it and land from above.";
    }
}

const initialCoins = coins.map(coin => ({...coin}));

function startLevelTwo() {
    if (!level2Unlocked) return;
    keys = {};
    level = 2;
    won = false;
    gameOver = false;
    lossReason = "";
    paused = false;
    pauseStartedAt = 0;
    activePlatforms = levelTwoPlatforms;
    temporaryPlatforms = [];
    switchEnergy = 3;
    activatedSwitches = new Set();
    checkpoint = {x: 60, y: 420};
    checkpointReached = false;
    levelTime = 120;
    lastTimerTick = Date.now();
    coins = [];
    resetPlayer();
    updateHUD();
}

function restartLevel() {
    if (level === 2) startLevelTwo();
    else restartGame();
}

function togglePause() {
    if (gameOver || won) return;
    const now = Date.now();
    if (paused) {
        const pauseDuration = now - pauseStartedAt;
        lastTimerTick += pauseDuration;
        temporaryPlatforms.forEach(platform => platform.expiresAt += pauseDuration);
        pauseStartedAt = 0;
        paused = false;
    } else {
        pauseStartedAt = now;
        paused = true;
    }
    updateHUD();
}

function toggleSound() {
    if (!(window.AudioContext || window.webkitAudioContext)) return;
    soundEnabled = !soundEnabled;
    localStorage.setItem("oneWayHeroSoundEnabled", String(soundEnabled));
    updateHUD();
}

function playSound(frequency, duration) {
    if (!soundEnabled) return;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    if (!audioContext) audioContext = new AudioContext();

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0.06, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
}

function activateSwitch() {
    if (level !== 2 || paused || gameOver || won || switchEnergy <= 0) return;
    const switchIndex = switches.findIndex((item, index) =>
        !activatedSwitches.has(index) &&
        Math.abs((player.x + player.width / 2) - item.x) < 65 &&
        Math.abs((player.y + player.height) - 500) < 55
    );
    if (switchIndex < 0) return;
    const sw = switches[switchIndex];
    switchEnergy--;
    activatedSwitches.add(switchIndex);
    playSound(420, 0.12);
    temporaryPlatforms.push({x: Math.min(sw.x + 45, 840), y: 390 - (switches.indexOf(sw) % 2) * 35, width: 105, height: 15, expiresAt: Date.now() + 8000});
    switchMessage = switchEnergy ? "Switch activated! Platform lasts 8 seconds." : "Switch energy depleted.";
    switchMessageUntil = Date.now() + 2200;
    updateHUD();
}

// UPDATE PLAYER
function update(delta = 1) {
    const now = Date.now();
    jumpBufferTime = Math.max(0, jumpBufferTime - delta * (1000 / 60));
    coyoteTime = player.grounded
        ? 100
        : Math.max(0, coyoteTime - delta * (1000 / 60));
    activePlatforms.forEach(platform => {
        if (!platform.movement) return;
        const previousX = platform.x;
        platform.x += platform.movement.speed * platform.movement.direction * delta;
        if (platform.x < platform.movement.minX || platform.x > platform.movement.maxX) {
            platform.x = Math.max(platform.movement.minX, Math.min(platform.x, platform.movement.maxX));
            platform.movement.direction *= -1;
        }
        if (standingPlatform === platform && player.grounded) {
            player.x += platform.x - previousX;
        }
    });
    temporaryPlatforms = temporaryPlatforms.filter(platform => platform.expiresAt > now);
    if (level === 2 && now - lastTimerTick >= 1000) {
        const elapsed = Math.floor((now - lastTimerTick) / 1000);
        levelTime = Math.max(0, levelTime - elapsed);
        lastTimerTick += elapsed * 1000;
        if (levelTime === 0) {
            gameOver = true;
            lossReason = "Time ran out.";
        }
    }

    if (keys["ArrowRight"] || keys["KeyD"] || keys["ArrowLeft"] || keys["KeyA"]) {
        hasMoved = true;
        if (tutorialStep === 0) {
            tutorialStep = 1;
            tutorialMessage = "Great! Press Space, ↑, or W to jump.";
        }
    }

    if (keys["ArrowRight"] || keys["KeyD"]) {
        player.x += player.speed * delta;
    }

    if (keys["ArrowLeft"] || keys["KeyA"]) {
        player.x -= player.speed * delta;
    }

    // Gravity
    const previousBottom = player.y + player.height;

    player.velocityY += 0.6 * delta;
    if (player.velocityY > 14) player.velocityY = 14;

    player.y += player.velocityY * delta;

    player.grounded = false;
    standingPlatform = null;

    // ONE WAY PLATFORM COLLISION
    [...activePlatforms, ...temporaryPlatforms].forEach(platform => {

        const currentBottom = player.y + player.height;

        if (
            previousBottom <= platform.y &&
            currentBottom >= platform.y &&
            player.velocityY >= 0 &&
            player.x + player.width > platform.x &&
            player.x < platform.x + platform.width
        ) {
            player.y = platform.y - player.height;
            player.velocityY = 0;
            player.grounded = true;
            standingPlatform = platform;
            if (level === 1 && platform === levelOnePlatforms[2]) {
                checkpoint = {x: 365, y: 460};
                checkpointReached = true;
            }
            if (tutorialStep === 2) {
                tutorialStep = 3;
                tutorialMessage = "Nice landing! Reach the exit on the far right.";
            }
        }
    });
    tryBufferedJump();

    // Screen boundaries
    if (player.x < 0) player.x = 0;
    if (player.x + player.width > GAME_WIDTH) {
        player.x = GAME_WIDTH - player.width;
    }

    // Falling into a gap
    if (player.y > GAME_HEIGHT) {
        health--;
        respawn();
    }

    // Collect coins
    coins.forEach(coin => {
        if (
            !coin.collected &&
            player.x < coin.x + 20 &&
            player.x + player.width > coin.x - 10 &&
            player.y < coin.y + 20 &&
            player.y + player.height > coin.y - 10
        ) {
            coin.collected = true;
            score += 10;
            playSound(880, 0.08);
        }
    });

    // Win condition
    if (!gameOver && player.x > 900 && player.y + player.height >= 500) {
        if (!won) {
            won = true;
            playSound(1040, 0.18);
            if (level === 1 && !level2Unlocked) {
                level2Unlocked = true;
                localStorage.setItem("oneWayHeroLevel2Unlocked", "true");
            }
        }
    }

    // Lose condition
    if (health <= 0 && !gameOver) {
        gameOver = true;
        lossReason = "No health remains.";
        playSound(180, 0.24);
    }

    updateHUD();
}

// RESPAWN
function respawn() {
    player.x = checkpoint.x;
    player.y = checkpoint.y;
    player.velocityY = 0;
    player.grounded = false;
    standingPlatform = null;
}

// BACKGROUND
function drawBackground() {
    ctx.fillStyle = "#87CEEB";
    ctx.fillRect(0, 0, 960, 540);

    // Sun
    ctx.fillStyle = "#FFD700";
    ctx.beginPath();
    ctx.arc(830, 80, 40, 0, Math.PI * 2);
    ctx.fill();

    // Mountains
    ctx.fillStyle = "#648C78";

    ctx.beginPath();
    ctx.moveTo(0, 400);
    ctx.lineTo(180, 150);
    ctx.lineTo(360, 400);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(350, 400);
    ctx.lineTo(570, 190);
    ctx.lineTo(780, 400);
    ctx.fill();

    // Clouds
    ctx.fillStyle = "white";

    [100, 400, 650].forEach(x => {
        ctx.beginPath();
        ctx.arc(x, 100, 22, 0, Math.PI * 2);
        ctx.arc(x + 25, 90, 25, 0, Math.PI * 2);
        ctx.arc(x + 50, 100, 22, 0, Math.PI * 2);
        ctx.fill();
    });
}

// DRAW PLATFORMS
function drawPlatforms() {
    [...activePlatforms, ...temporaryPlatforms].forEach(platform => {

        ctx.fillStyle = temporaryPlatforms.includes(platform)
            ? "#8B5CF6"
            : platform.movement ? "#4F46E5" : "#8B4513";
        ctx.fillRect(
            platform.x,
            platform.y,
            platform.width,
            platform.height
        );
        if (temporaryPlatforms.includes(platform)) {
            ctx.fillStyle = "white";
            ctx.font = "12px Arial";
            ctx.textAlign = "center";
            ctx.fillText(Math.max(0, Math.ceil((platform.expiresAt - Date.now()) / 1000)) + "s", platform.x + platform.width / 2, platform.y - 5);
        }

        ctx.fillStyle = "#32CD32";
        ctx.fillRect(
            platform.x,
            platform.y,
            platform.width,
            8
        );
        ctx.fillStyle = "#164A2B";
        for (let markerX = platform.x + 14; markerX < platform.x + platform.width - 8; markerX += 28) {
            ctx.beginPath();
            ctx.moveTo(markerX, platform.y + 1);
            ctx.lineTo(markerX - 4, platform.y + 7);
            ctx.lineTo(markerX + 4, platform.y + 7);
            ctx.fill();
        }
        if (platform.movement) {
            ctx.fillStyle = "white";
            ctx.font = "12px Arial";
            ctx.textAlign = "center";
            ctx.fillText("↔", platform.x + platform.width / 2, platform.y - 3);
        }
    });
}

// DRAW HERO
function drawPlayer() {

    // Body
    ctx.fillStyle = "#2255DD";
    ctx.fillRect(
        player.x,
        player.y + 10,
        player.width,
        30
    );

    // Head
    ctx.fillStyle = "#FFD09B";
    ctx.fillRect(
        player.x + 4,
        player.y,
        23,
        20
    );

    // Eye
    ctx.fillStyle = "black";
    ctx.fillRect(
        player.x + 19,
        player.y + 6,
        4,
        4
    );

    // Legs
    ctx.fillStyle = "#222222";
    ctx.fillRect(player.x + 3, player.y + 36, 10, 4);
    ctx.fillRect(player.x + 19, player.y + 36, 10, 4);
}

// DRAW COINS
function drawCoins() {
    coins.forEach(coin => {

        if (!coin.collected) {

            ctx.fillStyle = "#FFD700";

            ctx.beginPath();
            ctx.arc(coin.x, coin.y, 10, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = "#B8860B";
            ctx.lineWidth = 3;
            ctx.stroke();
        }
    });
}

// FINISH FLAG
function drawFinish() {
    ctx.fillStyle = "#333333";
    ctx.fillRect(920, 390, 6, 110);

    ctx.fillStyle = "#FF3333";
    ctx.beginPath();
    ctx.moveTo(926, 390);
    ctx.lineTo(960, 405);
    ctx.lineTo(926, 420);
    ctx.fill();
}

function drawCheckpoint() {
    if (level !== 1) return;
    ctx.fillStyle = checkpointReached ? "#FFD43B" : "#7F8C8D";
    ctx.fillRect(375, 450, 4, 50);
    ctx.beginPath();
    ctx.moveTo(379, 450);
    ctx.lineTo(398, 457);
    ctx.lineTo(379, 464);
    ctx.fill();
    ctx.fillStyle = "white";
    ctx.font = "11px Arial";
    ctx.textAlign = "center";
    ctx.fillText("CHECKPOINT", 385, 443);
}

// DRAW GAME
function draw() {

    drawBackground();
    drawPlatforms();
    drawCoins();
    drawFinish();
    drawCheckpoint();
    drawPlayer();
    if (level === 2) {
        switches.forEach((sw, index) => {
            const activated = activatedSwitches.has(index);
            ctx.fillStyle = activated ? "#2ECC71" : "#FF8C00";
            ctx.fillRect(sw.x - 12, 478, 24, 22);
            ctx.fillStyle = "white";
            ctx.font = "12px Arial";
            ctx.textAlign = "center";
            ctx.fillText(activated ? "✓" : "E", sw.x, 474);
        });
    }
    if (Date.now() < switchMessageUntil) {
        ctx.fillStyle = "white"; ctx.textAlign = "center"; ctx.font = "18px Arial";
        ctx.fillText(switchMessage, 480, 82);
    }

    if (!won && !gameOver) {
        ctx.fillStyle = "rgba(16, 24, 39, 0.82)";
        ctx.fillRect(180, 18, 600, 42);
        ctx.fillStyle = "white";
        ctx.textAlign = "center";
        ctx.font = "18px Arial";
        ctx.fillText(tutorialMessage, 480, 45);
    }

    if (paused || gameOver || won) {

        ctx.fillStyle = "rgba(0,0,0,0.75)";
        ctx.fillRect(0, 0, 960, 540);

        ctx.textAlign = "center";
        ctx.font = "bold 45px Arial";

        if (paused) {
            ctx.fillStyle = "white";
            ctx.fillText("GAME PAUSED", 480, 250);
        }

        if (gameOver) {
            ctx.fillStyle = "#FF4444";
            ctx.fillText("GAME OVER!", 480, 250);
        }

        if (won) {
            ctx.fillStyle = "#FFD700";
            ctx.fillText(level === 1 ? "LEVEL 1 COMPLETE!" : "LEVEL 2 COMPLETE!", 480, 250);
        }

        ctx.font = "20px Arial";
        ctx.fillStyle = "white";
        if (won) {
            ctx.fillText("Coins collected: " + score, 480, 285);
            if (level === 1 && level2Unlocked) ctx.fillText("Level 2 is unlocked!", 480, 315);
        }
        if (gameOver && lossReason) ctx.fillText(lossReason, 480, 285);
        ctx.font = "22px Arial";
        ctx.fillText("Press R to Restart", 480, 350);
        if (won && level === 1 && level2Unlocked) {
            ctx.fillText("Press 2 to play Level 2", 480, 385);
        }
        if (gameOver && level === 2) {
            ctx.fillText("Press R to restart Level 2 or G for whole game", 480, 385);
        }
    }
}

// UPDATE HUD
function updateHUD() {
    if (score > bestScore) {
        bestScore = score;
        localStorage.setItem("oneWayHeroBestScore", String(bestScore));
    }
    document.getElementById("score").textContent = score;
    document.getElementById("bestScore").textContent = bestScore;
    document.getElementById("health").textContent = health;
    document.getElementById("healthIndicator").className = health <= 1 ? "health-warning" : "";
    document.getElementById("levelTwoButton").disabled = !level2Unlocked;
    const pauseButton = document.getElementById("pauseButton");
    pauseButton.textContent = paused ? "Resume" : "Pause";
    pauseButton.setAttribute("aria-pressed", String(paused));
    document.getElementById("tutorialAnnouncement").textContent = tutorialMessage;
    document.getElementById("switchAnnouncement").textContent = switchMessage;
    const soundButton = document.getElementById("soundButton");
    soundButton.disabled = !(window.AudioContext || window.webkitAudioContext);
    soundButton.textContent = soundEnabled ? "Sound: On" : "Sound: Off";
    soundButton.setAttribute("aria-pressed", String(soundEnabled));
    const levelResources = document.getElementById("levelResources");
    levelResources.hidden = level !== 2;
    levelResources.className = level === 2 && (switchEnergy <= 1 || levelTime <= 10) ? "warning" : "";
    const minutes = Math.floor(levelTime / 60);
    const seconds = String(levelTime % 60).padStart(2, "0");
    levelResources.textContent = "Switch energy: " + switchEnergy + " | Time: " + minutes + ":" + seconds;

    document.getElementById("status").textContent =
        won ? "LEVEL COMPLETED" :
        gameOver ? "GAME OVER: " + lossReason : "LEVEL " + level;
}

// MAIN GAME LOOP
function gameLoop(timestamp = 0) {
    const delta = lastFrameTime === null
        ? 1
        : Math.max(0, Math.min((timestamp - lastFrameTime) / (1000 / 60), 2));
    lastFrameTime = timestamp;

    if (!paused && !gameOver && !won) {
        update(delta);
    }

    draw();

    requestAnimationFrame(gameLoop);
}

updateHUD();
gameLoop();
