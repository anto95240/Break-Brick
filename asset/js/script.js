const cvs = document.getElementById("jeu");
const ctx = cvs.getContext("2d");

const PADDLE_WIDTH = 108;
const PADDLE_MARGIN_BOTTOM = 28;
const PADDLE_HEIGHT = 14;
const BALL_RADIUS = 8;
let LIFE = 3;
let SCORE = 0;
const SCORE_UNIT = 10;
let LEVEL = 1;
const MAX_LEVEL = 3;
let GAME_OVER = false;
let gameLoopStarted = false;
let leftArrow = false;
let rightArrow = false;
let isPaused = false;

const BRICK_COLORS = ["#d4533c", "#e6a322", "#3a9d6e", "#3d7ec9", "#7a5ea7"];

function isHandheld() {
  const ua = navigator.userAgent || "";
  const uaHit = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua);
  const iPadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const coarse = window.matchMedia("(pointer: coarse) and (hover: none)").matches;
  return uaHit || iPadOS || coarse;
}

function syncDeviceLock() {
  const blocked = isHandheld();
  document.documentElement.classList.toggle("is-handheld", blocked);
  const play = document.getElementById("play");
  if (play) play.disabled = blocked;
}

syncDeviceLock();
window.addEventListener("resize", syncDeviceLock);

const paddle = {
  x: cvs.width / 2 - PADDLE_WIDTH / 2,
  y: cvs.height - PADDLE_MARGIN_BOTTOM - PADDLE_HEIGHT,
  width: PADDLE_WIDTH,
  height: PADDLE_HEIGHT,
  dx: 7,
};

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function drawPaddle() {
  roundRect(paddle.x, paddle.y, paddle.width, paddle.height, 7);
  ctx.fillStyle = "#1d6d74";
  ctx.fill();
}

const brick = {
  brickNbRow: 2,
  brickNbColumn: 7,
  width: 78,
  height: 18,
  brickPaddingLeft: 12,
  brickPaddingTop: 12,
  brickMarginTop: 64,
};

let bricks = [];

const BONUS_CHANCE = 0.16;
const BONUS_FRAMES = 60 * 10;
const PADDLE_SPEED = 7;
const BONUS_KINDS = {
  wide: { label: "Raquette large", mark: "L", color: "#1d6d74" },
  fast: { label: "Raquette rapide", mark: "R", color: "#3a9d6e" },
  slow: { label: "Balle lente", mark: "S", color: "#3d7ec9" },
  multi: { label: "Balle en plus", mark: "B", color: "#e07a3d" },
  double: { label: "Points doublés", mark: "x2", color: "#7a5ea7" },
  score: { label: "+50 points", mark: "+50", color: "#e6a322" },
  floor: { label: "Filet", mark: "=", color: "#2f6f4e" },
  blast: { label: "Onde de choc", mark: "*", color: "#c43d6e" },
  life: { label: "+1 vie", mark: "+1", color: "#d4533c" },
};
const BONUS_POOL = [
  "wide", "wide",
  "fast", "fast",
  "slow", "slow",
  "score", "score",
  "double",
  "multi",
  "floor",
  "blast",
  "life",
];

let drops = [];
let balls = [];
let ballSpeed = 4.2;
let wideTimer = 0;
let fastTimer = 0;
let slowTimer = 0;
let doubleTimer = 0;
let floorTimer = 0;
let speedFactor = 1;
let scoreFactor = 1;
let bonusText = "";
let bonusTextTimer = 0;

function effectiveSpeed() {
  return ballSpeed * speedFactor;
}

function spawnBonus(x, y, kindId) {
  const id = kindId || BONUS_POOL[Math.floor(Math.random() * BONUS_POOL.length)];
  const kind = BONUS_KINDS[id];
  drops.push({
    x: x - 20,
    y: y,
    w: 40,
    h: 18,
    dy: 2.1,
    id: id,
    label: kind.label,
    mark: kind.mark,
    color: kind.color,
  });
}

function breakLowestRow() {
  for (let r = brick.brickNbRow - 1; r >= 0; r--) {
    let broken = false;
    for (let c = 0; c < brick.brickNbColumn; c++) {
      if (!bricks[r][c].status) continue;
      bricks[r][c].status = false;
      SCORE += SCORE_UNIT * scoreFactor;
      broken = true;
    }
    if (broken) return;
  }
}

function addExtraBall() {
  if (!balls.length || balls.length >= 3) {
    SCORE += 30;
    return;
  }
  const source = balls[0];
  balls.push({
    x: Math.min(source.x + 18, cvs.width - BALL_RADIUS),
    y: source.y,
    radius: BALL_RADIUS,
    dx: -(source.dx || effectiveSpeed() * 0.6),
    dy: -Math.abs(source.dy || effectiveSpeed()),
  });
}

function maybeDrop(source) {
  if (Math.random() > BONUS_CHANCE) return;
  spawnBonus(source.x + brick.width / 2, source.y);
}

function clampPaddle() {
  if (paddle.x < 0) paddle.x = 0;
  if (paddle.x + paddle.width > cvs.width) paddle.x = cvs.width - paddle.width;
}

function applySpeed() {
  const target = effectiveSpeed();
  balls.forEach(function (b) {
    const mag = Math.hypot(b.dx, b.dy) || target;
    const scale = target / mag;
    b.dx *= scale;
    b.dy *= scale;
  });
}

function applyBonus(drop) {
  if (drop.id === "wide") {
    const center = paddle.x + paddle.width / 2;
    paddle.width = 168;
    paddle.x = center - paddle.width / 2;
    clampPaddle();
    wideTimer = BONUS_FRAMES;
  } else if (drop.id === "fast") {
    paddle.dx = 12;
    fastTimer = BONUS_FRAMES;
  } else if (drop.id === "slow") {
    speedFactor = 0.62;
    slowTimer = BONUS_FRAMES;
    applySpeed();
  } else if (drop.id === "multi") {
    addExtraBall();
  } else if (drop.id === "double") {
    scoreFactor = 2;
    doubleTimer = BONUS_FRAMES;
  } else if (drop.id === "score") {
    SCORE += 50;
  } else if (drop.id === "floor") {
    floorTimer = BONUS_FRAMES;
  } else if (drop.id === "blast") {
    breakLowestRow();
  } else if (drop.id === "life") {
    LIFE = Math.min(LIFE + 1, 5);
  }
  bonusText = drop.label;
  bonusTextTimer = 100;
}

function tickBonuses() {
  if (wideTimer > 0) {
    wideTimer--;
    if (wideTimer === 0) {
      const center = paddle.x + paddle.width / 2;
      paddle.width = PADDLE_WIDTH;
      paddle.x = center - paddle.width / 2;
      clampPaddle();
    }
  }

  if (fastTimer > 0) {
    fastTimer--;
    if (fastTimer === 0) paddle.dx = PADDLE_SPEED;
  }

  if (slowTimer > 0) {
    slowTimer--;
    if (slowTimer === 0) {
      speedFactor = 1;
      applySpeed();
    }
  }

  if (doubleTimer > 0) {
    doubleTimer--;
    if (doubleTimer === 0) scoreFactor = 1;
  }

  if (floorTimer > 0) floorTimer--;

  if (bonusTextTimer > 0) bonusTextTimer--;
}

function updateDrops() {
  for (let i = drops.length - 1; i >= 0; i--) {
    const drop = drops[i];
    const prevBottom = drop.y + drop.h;
    drop.y += drop.dy;
    const overlapsX = drop.x + drop.w > paddle.x && drop.x < paddle.x + paddle.width;
    const crossedPaddle = prevBottom <= paddle.y + paddle.height && drop.y + drop.h >= paddle.y;
    if (overlapsX && crossedPaddle) {
      applyBonus(drop);
      drops.splice(i, 1);
    } else if (drop.y > cvs.height) {
      drops.splice(i, 1);
    }
  }
  tickBonuses();
}

function drawDrops() {
  drops.forEach(function (drop) {
    roundRect(drop.x, drop.y, drop.w, drop.h, 9);
    ctx.fillStyle = drop.color;
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "700 11px Segoe UI, Avenir Next, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(drop.mark, drop.x + drop.w / 2, drop.y + drop.h / 2 + 0.5);
  });
}

function drawFloor() {
  if (floorTimer <= 0) return;
  roundRect(18, cvs.height - 12, cvs.width - 36, 6, 3);
  ctx.fillStyle = "#2f6f4e";
  ctx.fill();
}

function drawBonusText() {
  if (bonusTextTimer <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, bonusTextTimer / 18);
  ctx.fillStyle = "#1b2430";
  ctx.font = "700 16px Segoe UI, Avenir Next, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(bonusText, cvs.width / 2, 50);
  ctx.restore();
}

function createBricks() {
  const rowWidth =
    brick.brickNbColumn * brick.width + (brick.brickNbColumn - 1) * brick.brickPaddingLeft;
  const offsetX = (cvs.width - rowWidth) / 2;

  for (let r = 0; r < brick.brickNbRow; r++) {
    bricks[r] = [];
    for (let c = 0; c < brick.brickNbColumn; c++) {
      bricks[r][c] = {
        x: offsetX + c * (brick.width + brick.brickPaddingLeft),
        y: brick.brickMarginTop + r * (brick.height + brick.brickPaddingTop),
        status: true,
      };
    }
  }
}

createBricks();

function drawBricks() {
  for (let r = 0; r < brick.brickNbRow; r++) {
    for (let c = 0; c < brick.brickNbColumn; c++) {
      const b = bricks[r][c];
      if (!b.status) continue;
      roundRect(b.x, b.y, brick.width, brick.height, 5);
      ctx.fillStyle = BRICK_COLORS[r % BRICK_COLORS.length];
      ctx.fill();
    }
  }
}

function makeBall(x, y) {
  const spread = (Math.random() * 2 - 1) * (Math.PI / 4);
  const speed = effectiveSpeed();
  return {
    x: x,
    y: y,
    radius: BALL_RADIUS,
    dx: speed * Math.sin(spread),
    dy: -Math.abs(speed * Math.cos(spread)),
  };
}

function drawBall() {
  balls.forEach(function (b) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#f0b429";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x - 2, b.y - 2, b.radius * 0.35, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.75)";
    ctx.fill();
  });
}

document.addEventListener("keydown", function (event) {
  if (event.key === "ArrowLeft") {
    leftArrow = true;
    if (gameLoopStarted) event.preventDefault();
  } else if (event.key === "ArrowRight") {
    rightArrow = true;
    if (gameLoopStarted) event.preventDefault();
  }
});

document.addEventListener("keyup", function (event) {
  if (event.key === "ArrowLeft") leftArrow = false;
  else if (event.key === "ArrowRight") rightArrow = false;
});

function movePaddle() {
  if (rightArrow && paddle.x + paddle.width < cvs.width) paddle.x += paddle.dx;
  else if (leftArrow && paddle.x > 0) paddle.x -= paddle.dx;
  clampPaddle();
}

function moveBall(b) {
  b.x += b.dx;
  b.y += b.dy;
}

function keepVerticalPace(b) {
  const minY = effectiveSpeed() * 0.4;
  if (Math.abs(b.dy) < minY) b.dy = b.dy < 0 ? -minY : minY;
}

function ballWallCollision(b) {
  if (b.x - b.radius < 0) {
    b.x = b.radius;
    b.dx = Math.abs(b.dx);
  } else if (b.x + b.radius > cvs.width) {
    b.x = cvs.width - b.radius;
    b.dx = -Math.abs(b.dx);
  }

  if (b.y - b.radius < 0) {
    b.y = b.radius;
    b.dy = Math.abs(b.dy);
  }

  if (floorTimer > 0 && b.dy > 0 && b.y + b.radius > cvs.height - 12) {
    b.y = cvs.height - 12 - b.radius;
    b.dy = -Math.abs(b.dy);
  }

  return b.y - b.radius > cvs.height;
}

function resetBall() {
  paddle.x = cvs.width / 2 - paddle.width / 2;
  balls = [makeBall(cvs.width / 2, paddle.y - BALL_RADIUS)];
}

resetBall();

function ballBrickCollision(ball) {
  for (let r = 0; r < brick.brickNbRow; r++) {
    for (let c = 0; c < brick.brickNbColumn; c++) {
      const b = bricks[r][c];
      if (!b.status) continue;
      if (
        ball.x + ball.radius < b.x ||
        ball.x - ball.radius > b.x + brick.width ||
        ball.y + ball.radius < b.y ||
        ball.y - ball.radius > b.y + brick.height
      ) {
        continue;
      }

      const prevX = ball.x - ball.dx;
      const fromSide =
        prevX + ball.radius <= b.x || prevX - ball.radius >= b.x + brick.width;
      if (fromSide) ball.dx = -ball.dx;
      else ball.dy = -ball.dy;

      b.status = false;
      SCORE += SCORE_UNIT * scoreFactor;
      maybeDrop(b);
      return;
    }
  }
}

function ballPaddleCollision(ball) {
  if (ball.dy < 0) return;
  const hits =
    ball.x + ball.radius > paddle.x &&
    ball.x - ball.radius < paddle.x + paddle.width &&
    ball.y + ball.radius > paddle.y &&
    ball.y - ball.radius < paddle.y + paddle.height;
  if (!hits) return;

  let collidePoint = (ball.x - (paddle.x + paddle.width / 2)) / (paddle.width / 2);
  collidePoint = Math.max(-1, Math.min(1, collidePoint));
  const angle = (collidePoint * Math.PI) / 3;
  const speed = effectiveSpeed();
  ball.dx = speed * Math.sin(angle);
  ball.dy = -Math.abs(speed * Math.cos(angle));
  ball.y = paddle.y - ball.radius - 0.5;
  keepVerticalPace(ball);
}

function updateBalls() {
  const kept = [];
  for (let i = 0; i < balls.length; i++) {
    const b = balls[i];
    moveBall(b);
    const lost = ballWallCollision(b);
    if (lost) continue;
    ballPaddleCollision(b);
    ballBrickCollision(b);
    kept.push(b);
  }
  balls = kept;
  if (balls.length > 0 || GAME_OVER) return;

  LIFE--;
  if (LIFE <= 0) {
    showYouLose();
    GAME_OVER = true;
    return;
  }
  resetBall();
}

const pause = document.getElementById("pause");
const restart = document.getElementById("restart");
const resume = document.getElementById("resume");

document.addEventListener("keyup", function (event) {
  if (event.key !== "Escape") return;
  if (isHandheld() || !gameLoopStarted || GAME_OVER || isPaused) return;
  pauseGame();
});

function showPause() {
  pause.style.display = "flex";
  resume.focus();
}

function hidePause() {
  pause.style.display = "none";
}

function pauseGame() {
  isPaused = true;
  showPause();
}

function resumeGame() {
  isPaused = false;
  hidePause();
}

restart.addEventListener("click", function () {
  location.reload();
});

resume.addEventListener("click", function () {
  resumeGame();
});

const msg = document.getElementById("msg");
const playButton = document.getElementById("play");

function hideMessage() {
  msg.style.display = "none";
}

function startGame() {
  if (isHandheld() || gameLoopStarted || GAME_OVER) return;
  gameLoopStarted = true;
  hideMessage();
  main();
}

function eventFromChrome(event) {
  return event.target.closest && event.target.closest("button, a, summary, details, .flip");
}

document.addEventListener("keydown", function (event) {
  if (event.key !== " " && event.code !== "Space") return;
  if (eventFromChrome(event)) return;
  event.preventDefault();
  startGame();
});

playButton.addEventListener("click", startGame);

const gameover = document.getElementById("gameover");
const youwin = document.getElementById("won");
const youlose = document.getElementById("lose");
const restart1 = document.getElementById("restart1");

restart1.addEventListener("click", function () {
  location.reload();
});

function showYouWin() {
  gameover.style.display = "flex";
  youwin.style.display = "block";
  restart1.focus();
}

function showYouLose() {
  gameover.style.display = "flex";
  youlose.style.display = "block";
  restart1.focus();
}

function levelUp() {
  let isLevelDone = true;
  for (let r = 0; r < brick.brickNbRow; r++) {
    for (let c = 0; c < brick.brickNbColumn; c++) {
      isLevelDone = isLevelDone && !bricks[r][c].status;
    }
  }
  if (!isLevelDone) return;

  if (LEVEL >= MAX_LEVEL) {
    showYouWin();
    GAME_OVER = true;
    return;
  }

  brick.brickNbRow += 2;
  createBricks();
  ballSpeed += 0.85;
  resetBall();
  LEVEL++;
}

function drawHud() {
  ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
  roundRect(12, 10, cvs.width - 24, 30, 8);
  ctx.fill();

  ctx.fillStyle = "#1b2430";
  ctx.font = "600 15px Segoe UI, Avenir Next, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("Score  " + SCORE, 26, 25);
  ctx.textAlign = "center";
  ctx.fillText("Vies  " + LIFE, cvs.width / 2, 25);
  ctx.textAlign = "right";
  ctx.fillText("Niveau  " + LEVEL, cvs.width - 26, 25);
  ctx.textAlign = "left";
}

function draw() {
  drawBricks();
  drawDrops();
  drawFloor();
  drawPaddle();
  drawBall();
  drawHud();
  drawBonusText();
}

function update() {
  if (isPaused) return;
  movePaddle();
  updateBalls();
  if (GAME_OVER) return;
  updateDrops();
  levelUp();
}

function main() {
  update();
  ctx.drawImage(BG_IMG, 0, 0, cvs.width, cvs.height);
  draw();
  if (!GAME_OVER) requestAnimationFrame(main);
}
