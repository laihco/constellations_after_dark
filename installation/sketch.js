let cell = 22;
let cols, rows;
let glow = [];
let stars = [];
let maxSlots = 300;
let starCount = 0;
let word = "⭑★✮☆✷";
let maxStars = 25;
let areaScale = 1;
let minDist = 3;
let linkDist = 8;
let t = 0;

let markSpacing = 5;
let markReach = 30;
let cornerBend = 1.5;
let mirror = false;
let pen = null;

let shapes = [];
let matchLimit = 0.16;
let maxTurn = 20;
let match = null;
let shown = null;
let matchFade = 0;
let nameInput;

let bg = [255, 255, 255];
let ink = [0, 0, 255];
let violet = [170, 0, 255];

let video;
let darkness = 0.5;
let darkFrac = 0.25;
let base = [];
let learning = 60;
let leaveFade = 0.02;
let missingLimit = 30;
let camToCell = null;
let corners = null;
let calibrating = false;
let clicks = [];

let note = "";
let noteTime = -9999;

class Star {
  constructor(i, j, mark) {
    this.i = i;
    this.j = j;
    this.mark = mark;
    this.pinned = mark;
    this.life = 1;
    this.show = 0;
    this.fade = 0.004;
    this.camera = false;
    this.missing = 0;
    this.roll = random(1);
    this.pen = false;
    this.penLinks = [];
    this.gone = false;
  }

  strength() {
    if (this.pinned) return this.show;
    return min(this.show, this.life);
  }
}

function setup() {
  createCanvas(windowWidth, windowHeight);
  textAlign(CENTER, CENTER);
  textFont("Helvetica");
  textSize(32);

  video = createCapture(VIDEO);
  video.size(640, 480);
  video.hide();

  try {
    shapes = JSON.parse(localStorage.getItem("constellation-shapes")) || [];
    corners = JSON.parse(localStorage.getItem("constellation-calibration"));
  } catch (e) {
    shapes = [];
  }
  windowResized();

  let panel = createDiv();
  panel.id("save-panel");
  nameInput = createInput("");
  nameInput.id("shape-name");
  nameInput.attribute("placeholder", "Name this constellation");
  nameInput.parent(panel);
  let saveButton = createButton("Save");
  saveButton.id("save-shape");
  saveButton.parent(panel);
  saveButton.elt.addEventListener("click", () => saveShape());
  let clearButton = createButton("Clear");
  clearButton.id("clear-drawn");
  clearButton.parent(panel);
  clearButton.elt.addEventListener("click", () => clearDrawn());
  let calibrateButton = createButton("Calibrate");
  calibrateButton.id("calibrate");
  calibrateButton.parent(panel);
  calibrateButton.elt.addEventListener("click", () => {
    if (!cameraReady()) return showNote("no camera found");
    calibrating = !calibrating;
    clicks = [];
    if (calibrating) fullscreen(true);
  });
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
  cols = floor(width / cell);
  rows = floor(height / cell);
  glow = new Array(cols * rows).fill(0);
  areaScale = (cols * rows) / (31 * 31);
  maxSlots = min(800, round(250 * areaScale));
  starCount = 0;
  buildCamToCell();
}

function draw() {
  t += 0.01;
  if (frameCount % 3 == 0) findDark();
  if (frameCount % 20 == 0) matchShapes();

  if (calibrating) {
    background(0);
    image(video, 0, 0, width, height);
    noFill();
    stroke(255);
    strokeWeight(10);
    rect(5, 5, width - 10, height - 10);
    noStroke();
    fill(255, 80, 80);
    for (let c of clicks) circle(c[0] * width, c[1] * height, 14);
    fill(0, 180);
    rect(20, 20, 640, 60);
    fill(255);
    textAlign(LEFT, CENTER);
    textStyle(NORMAL);
    textSize(16);
    let corner = ["top left", "top right", "bottom right", "bottom left"][clicks.length];
    text("in the camera image, click the " + corner + " corner of the whole projected picture", 34, 50);
    textAlign(CENTER, CENTER);
    textSize(32);
    return;
  }

  if (learning > 0 && cameraReady()) {
    background(bg[0], bg[1], bg[2]);
    drawNote();
    return;
  }

  background(bg[0], bg[1], bg[2]);
  updateStars();
  updateGlow();
  drawLines();
  drawLetters();
  drawMatch();
  drawNote();
}

function addStar(i, j, mark) {
  if (starCount >= maxSlots) return null;
  stars[starCount] = new Star(i, j, mark);
  starCount++;
  return stars[starCount - 1];
}

function updateStars() {
  let target = maxStars * areaScale * (0.4 + noise(t * 2, 100));
  let sky = 0;
  for (let k = 0; k < starCount; k++) if (!stars[k].mark) sky++;

  let oldCount = starCount;
  for (let k = 0; k < oldCount; k++) {
    let s = stars[k];
    if (!s.pinned) s.life -= s.fade;
    s.show = min(1, s.show + 0.05);

    if (!s.mark && frameCount % 40 == 0 && random(1) < 0.6 && sky < target) {
      let angle = random(TWO_PI);
      let d = random(minDist, minDist + 3);
      let ni = round(s.i + cos(angle) * d);
      let nj = round(s.j + sin(angle) * d);
      if (insideGrid(ni, nj) && farFromStars(ni, nj) && addStar(ni, nj, false)) sky++;
    }
  }

  for (let k = starCount - 1; k >= 0; k--) {
    if (stars[k].life <= 0) {
      stars[k].gone = true;
      stars[k] = stars[starCount - 1];
      starCount--;
    }
  }

  if (sky < target && random(1) < 0.05) {
    for (let tries = 0; tries < 20; tries++) {
      let i = floor(random(cols));
      let j = floor(random(rows));
      if (noise(i * 0.1, j * 0.1, t) > 0.5 && farFromStars(i, j)) {
        addStar(i, j, false);
        break;
      }
    }
  }
}

function farFromStars(i, j) {
  for (let k = 0; k < starCount; k++) {
    if (dist(i, j, stars[k].i, stars[k].j) < minDist) return false;
  }
  return true;
}

function insideGrid(i, j) {
  return i >= 0 && i < cols && j >= 0 && j < rows;
}

function updateGlow() {
  let target = new Array(cols * rows).fill(0);
  for (let k = 0; k < starCount; k++) {
    let s = stars[k];
    let c = s.i + s.j * cols;
    target[c] = max(target[c], s.strength());
  }
  for (let k = 0; k < cols * rows; k++) glow[k] = lerp(glow[k], target[k], 0.2);
}

function drawLines() {
  strokeWeight(1.5);
  for (let a = 0; a < starCount; a++) {
    for (let b = a + 1; b < starCount; b++) {
      let sa = stars[a];
      let sb = stars[b];
      if (sa.mark && sb.mark) continue;
      let d = dist(sa.i, sa.j, sb.i, sb.j);
      if (d >= linkDist) continue;
      let alpha = map(d, 0, linkDist, 255, 60);
      if (sa.mark || sb.mark) alpha *= 0.5;
      drawLink(sa, sb, alpha);
    }
  }

  let marks = boardStars(false);
  strokeWeight(2);
  for (let [a, b] of boardLinks(marks)) drawLink(marks[a], marks[b], 235);
}

function boardLinks(marks, steady = false) {
  let pairs = new Set();
  let addPair = (a, b) => pairs.add(min(a, b) + "," + max(a, b));

  for (let a = 0; a < marks.length; a++) {
    for (let o of marks[a].penLinks) {
      let b = marks.indexOf(o);
      if (b >= 0 && !o.gone) addPair(a, b);
    }
  }

  for (let a = 0; a < marks.length; a++) {
    if (marks[a].pen) continue;
    let near = [];
    for (let b = 0; b < marks.length; b++) {
      if (a == b || marks[b].pen) continue;
      let d = dist(marks[a].i, marks[a].j, marks[b].i, marks[b].j);
      if (d < markReach) near.push({ b: b, d: max(d, 0.5) });
    }
    if (near.length == 0) continue;
    near.sort((x, y) => x.d - y.d);
    addPair(a, near[0].b);

    let options = near.slice(1, 4);
    if (options.length == 0) continue;
    let weights = options.map((o) => pow(1 / o.d, 3));
    let pick = steady ? 0 : marks[a].roll * weights.reduce((x, y) => x + y, 0);
    for (let n = 0; n < options.length; n++) {
      pick -= weights[n];
      if (pick <= 0 || n == options.length - 1) {
        addPair(a, options[n].b);
        break;
      }
    }
  }
  return [...pairs].map((p) => p.split(",").map(Number));
}

function drawLink(sa, sb, alpha) {
  alpha *= min(sa.strength(), sb.strength());
  if (!sa.mark || !sb.mark) alpha *= 0.7 + 0.3 * noise((sa.i + sb.i) * 0.07, (sa.j + sb.j) * 0.07, t * 3);
  stroke(ink[0], ink[1], ink[2], alpha);
  line(sa.i * cell + cell / 2, sa.j * cell + cell / 2, sb.i * cell + cell / 2, sb.j * cell + cell / 2);
}

function drawLetters() {
  noStroke();
  for (let bold of [false, true]) {
    textStyle(bold ? BOLD : NORMAL);
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        let g = glow[i + j * cols];
        if (g > 0.4 != bold) continue;

        let n = noise(i * 0.1, j * 0.1, t);
        let size = lerp(cell * 0.5 + n * 3, cell * 0.95, g);
        let amount = lerp(0.12 + n * 0.2, 1, g);

        fill(lerp(bg[0], ink[0], amount), lerp(bg[1], ink[1], amount), lerp(bg[2], ink[2], amount));
        push();
        translate(i * cell + cell / 2, j * cell + cell / 2);
        scale(size / 32.0);
        text(word.charAt((i + j * cols) % word.length), 0, 0);
        pop();
      }
    }
  }
}

function cameraReady() {
  return video && video.elt.readyState >= 2;
}

function findDark() {
  if (!cameraReady()) return;
  video.loadPixels();
  if (!video.pixels || video.pixels.length == 0) return;
  let px = video.pixels;
  let total = video.width * video.height;
  if (camToCell == null || camToCell.length != total) buildCamToCell();

  if (learning > 0) {
    if (learning < 25) {
      for (let k = 0; k < total; k++) {
        let v = px[k * 4 + 2];
        base[k] = base[k] == undefined ? v : lerp(base[k], v, 0.2);
      }
    }
    learning--;
    if (learning == 0) showNote("board learned");
    return;
  }

  let ratios = [];
  for (let k = 0; k < total; k += 37) {
    if (camToCell[k] >= 0 && base[k] > 20 && base[k] < 250) ratios.push(px[k * 4 + 2] / base[k]);
  }
  ratios.sort((a, b) => a - b);
  let gain = ratios.length > 0 ? ratios[floor(ratios.length / 2)] : 1;

  let darkCount = new Uint16Array(cols * rows);
  let stayCount = new Uint16Array(cols * rows);
  let count = new Uint16Array(cols * rows);
  for (let k = 0; k < total; k++) {
    let c = camToCell[k];
    if (c < 0) continue;
    let level = px[k * 4 + 2] / (base[k] * gain);
    count[c]++;
    if (level < darkness) darkCount[c]++;
    if (level < (darkness + 1) / 2) stayCount[c]++;
    else base[k] = lerp(base[k], px[k * 4 + 2] / gain, 0.001);
  }
  let dark = new Uint8Array(cols * rows);
  let stay = new Uint8Array(cols * rows);
  let darkCells = [];
  for (let c = 0; c < cols * rows; c++) {
    if (count[c] == 0) continue;
    if (stayCount[c] >= count[c] * darkFrac) stay[c] = 1;
    if (darkCount[c] >= count[c] * darkFrac) {
      dark[c] = 1;
      darkCells.push(c);
    }
  }
  if (frameCount % 300 == 0) console.log("camera brightness x" + gain.toFixed(2) + ", dark cells " + darkCells.length);

  let marks = [];
  for (let k = 0; k < starCount; k++) {
    let s = stars[k];
    if (!s.camera) continue;
    if (darkAround(s.i, s.j, stay, 1).n > 0) {
      s.missing = 0;
      if (!s.pinned) {
        s.pinned = true;
        s.life = 1;
      }
    } else {
      s.missing++;
      if (s.missing > missingLimit && s.pinned) fadeOut(s);
    }
    if (s.pinned) marks.push(s);
  }

  shuffle(darkCells, true);
  for (let c of darkCells) {
    let d = darkAround(c % cols, floor(c / cols), dark, 2);
    let i = round(d.i / d.n);
    let j = round(d.j / d.n);
    if (marks.some((s) => dist(i, j, s.i, s.j) < markSpacing)) continue;
    let s = addStar(i, j, true);
    if (s == null) break;
    s.camera = true;
    marks.push(s);
  }
}

function darkAround(i, j, dark, r) {
  let out = { i: 0, j: 0, n: 0 };
  for (let dj = -r; dj <= r; dj++) {
    for (let di = -r; di <= r; di++) {
      if (insideGrid(i + di, j + dj) && dark[i + di + (j + dj) * cols]) {
        out.i += i + di;
        out.j += j + dj;
        out.n++;
      }
    }
  }
  return out;
}

function buildCamToCell() {
  let vw = video ? video.width : 320;
  let vh = video ? video.height : 240;
  camToCell = new Int32Array(vw * vh);
  let h = null;
  if (corners) h = homography(corners.map((c) => [c[0] * vw, c[1] * vh]), [[0, 0], [width, 0], [width, height], [0, height]]);
  for (let y = 0; y < vh; y++) {
    for (let x = 0; x < vw; x++) {
      let px, py;
      if (h) {
        let w = h[6] * x + h[7] * y + 1;
        px = (h[0] * x + h[1] * y + h[2]) / w;
        py = (h[3] * x + h[4] * y + h[5]) / w;
      } else {
        px = ((mirror ? vw - 1 - x : x) + 0.5) * width / vw;
        py = (y + 0.5) * height / vh;
      }
      let i = floor(px / cell);
      let j = floor(py / cell);
      camToCell[x + y * vw] = insideGrid(i, j) ? i + j * cols : -1;
    }
  }
}

// camera/projector calibration (Calibrate button, calibration screen in draw(),
// corner clicks in mousePressed(), buildCamToCell() and homography()) written with help from Claude
function homography(src, dst) {
  let m = [];
  for (let n = 0; n < 4; n++) {
    let [x, y] = src[n];
    let [u, v] = dst[n];
    m.push([x, y, 1, 0, 0, 0, -x * u, -y * u, u]);
    m.push([0, 0, 0, x, y, 1, -x * v, -y * v, v]);
  }
  for (let col = 0; col < 8; col++) {
    let piv = col;
    for (let r = col + 1; r < 8; r++) if (abs(m[r][col]) > abs(m[piv][col])) piv = r;
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = 0; r < 8; r++) {
      if (r == col) continue;
      let f = m[r][col] / m[col][col];
      for (let c = col; c < 9; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row, r) => row[8] / row[r]);
}

function boardStars(onlyPinned = true) {
  let marks = [];
  for (let k = 0; k < starCount; k++) {
    if (stars[k].mark && (stars[k].pinned || !onlyPinned)) marks.push(stars[k]);
  }
  return marks;
}

function normalize(pts) {
  let cx = 0;
  let cy = 0;
  for (let p of pts) {
    cx += p[0] / pts.length;
    cy += p[1] / pts.length;
  }
  let r = 0;
  for (let p of pts) r += (sq(p[0] - cx) + sq(p[1] - cy)) / pts.length;
  r = sqrt(r) || 1;
  return { cx: cx, cy: cy, r: r, pts: pts.map((p) => [(p[0] - cx) / r, (p[1] - cy) / r]) };
}

function outline(points, links) {
  let out = points.slice();
  for (let [a, b] of links) {
    let p = points[a];
    let q = points[b];
    let n = floor(dist(p[0], p[1], q[0], q[1]) / 0.12);
    for (let k = 1; k < n; k++) out.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]);
  }
  return out;
}

function shapeDistance(a, b) {
  let oneWay = (from, to) => {
    let sum = 0;
    for (let p of from) {
      let best = Infinity;
      for (let q of to) best = Math.min(best, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2);
      sum += Math.sqrt(best);
    }
    return sum / from.length;
  };
  return (oneWay(a, b) + oneWay(b, a)) / 2;
}

function turnPoints(pts, deg) {
  let a = radians(deg);
  return pts.map((p) => [p[0] * cos(a) - p[1] * sin(a), p[0] * sin(a) + p[1] * cos(a)]);
}

function matchShapes() {
  let marks = boardStars();
  if (marks.length < 3 || shapes.length == 0) {
    match = null;
    return;
  }
  let now = normalize(marks.map((s) => [s.i, s.j]));
  let nowOutline = outline(now.pts, boardLinks(marks, true));
  let savedOutlines = shapes.map((s) => outline(s.points, s.steady || s.links));

  let best = null;
  let bestScore = Infinity;
  let bestTurn = 0;
  for (let deg = -maxTurn; deg <= maxTurn; deg += 5) {
    let turned = turnPoints(nowOutline, deg);
    for (let n = 0; n < shapes.length; n++) {
      let score = shapeDistance(turned, savedOutlines[n]);
      if (score < bestScore) {
        bestScore = score;
        best = shapes[n];
        bestTurn = deg;
      }
    }
  }
  let limit = match && match.shape == best ? matchLimit * 1.15 : matchLimit;
  match = bestScore < limit ? { shape: best, frame: now, turn: bestTurn, score: bestScore } : null;
  if (match) shown = match;
}

function drawMatch() {
  matchFade = lerp(matchFade, match ? 1 : 0, 0.06);
  if (shown == null || matchFade < 0.01) return;
  let { shape, frame, turn } = shown;
  let pts = turnPoints(shape.points, -turn).map((p) => [
    (frame.cx + p[0] * frame.r) * cell + cell / 2,
    (frame.cy + p[1] * frame.r) * cell + cell / 2,
  ]);

  push();
  stroke(violet[0], violet[1], violet[2], 150 * matchFade);
  strokeWeight(1.5);
  drawingContext.setLineDash([6, 8]);
  for (let [a, b] of shape.links) line(pts[a][0], pts[a][1], pts[b][0], pts[b][1]);
  drawingContext.setLineDash([]);
  noStroke();
  fill(violet[0], violet[1], violet[2], 200 * matchFade);
  for (let p of pts) circle(p[0], p[1], 5);

  textAlign(CENTER, BOTTOM);
  textStyle(NORMAL);
  textSize(28);
  fill(violet[0], violet[1], violet[2], 255 * matchFade);
  text(shape.name, frame.cx * cell + cell / 2, max(40, min(pts.map((p) => p[1])) - cell));
  pop();
}

function saveShape() {
  let name = nameInput.value().trim();
  let marks = boardStars();
  if (marks.length < 3) return showNote("put at least 3 stars on the board first");
  if (name == "") {
    nameInput.elt.focus();
    return showNote("type a name first");
  }

  shapes = shapes.filter((s) => s.name.toLowerCase() != name.toLowerCase());
  shapes.push({
    name: name,
    points: normalize(marks.map((s) => [s.i, s.j])).pts.map((p) => [round(p[0], 3), round(p[1], 3)]),
    links: boardLinks(marks),
    steady: boardLinks(marks, true),
  });
  try {
    localStorage.setItem("constellation-shapes", JSON.stringify(shapes));
  } catch (e) {
    showNote("couldn't save, this browser blocked storage");
  }
  nameInput.value("");
  nameInput.elt.blur();
  showNote('saved "' + name + '"  (' + shapes.length + " saved)");
  matchShapes();
}

function mouseCell() {
  return [mouseX / cell - 0.5, mouseY / cell - 0.5];
}

function mousePressed(event) {
  if (event && event.target && event.target.tagName != "CANVAS") return;
  if (calibrating) {
    clicks.push([mouseX / width, mouseY / height]);
    if (clicks.length == 4) {
      corners = clicks;
      calibrating = false;
      try {
        localStorage.setItem("constellation-calibration", JSON.stringify(corners));
      } catch (e) {}
      buildCamToCell();
      base = [];
      learning = 60;
      for (let k = 0; k < starCount; k++) if (stars[k].camera) stars[k].life = 0;
      showNote("calibrated");
    }
    return;
  }
  pen = { start: mouseCell(), last: null, path: [], moved: false };
}

function mouseDragged() {
  if (!pen) return;
  let p = mouseCell();
  if (!pen.moved) {
    if (dist(p[0], p[1], pen.start[0], pen.start[1]) < 1) return;
    pen.moved = true;
    pen.last = penStar(pen.start, null);
  }
  pen.path.push(p);

  let far = -1;
  let farD = 0;
  for (let n = 0; n < pen.path.length; n++) {
    let d = offLine(pen.path[n], [pen.last.i, pen.last.j], p);
    if (d > farD) {
      farD = d;
      far = n;
    }
  }
  if (farD > cornerBend) {
    pen.last = penStar(pen.path[far], pen.last);
    pen.path = pen.path.slice(far + 1);
  }

  if (dist(p[0], p[1], pen.last.i, pen.last.j) >= markSpacing) {
    pen.last = penStar(p, pen.last);
    pen.path = [];
  }
}

function mouseReleased() {
  if (!pen) return;
  if (pen.moved) penStar(mouseCell(), pen.last);
  else clickStar(round(pen.start[0]), round(pen.start[1]));
  pen = null;
}

function penStar(p, prev) {
  let i = constrain(round(p[0]), 0, cols - 1);
  let j = constrain(round(p[1]), 0, rows - 1);
  let s = null;
  let best = 2.5;
  for (let k = 0; k < starCount; k++) {
    let o = stars[k];
    let d = dist(i, j, o.i, o.j);
    if (o != prev && o.mark && o.pinned && d < best) {
      best = d;
      s = o;
    }
  }
  if (s == null && prev && dist(i, j, prev.i, prev.j) < 2) return prev;
  if (s == null) {
    s = addStar(i, j, true);
    if (s == null) return prev || { i: i, j: j, penLinks: [] };
    s.pen = true;
  }
  if (prev && prev != s && !prev.penLinks.includes(s)) {
    prev.penLinks.push(s);
    s.penLinks.push(prev);
  }
  return s;
}

function offLine(p, a, b) {
  let dx = b[0] - a[0];
  let dy = b[1] - a[1];
  let len = sqrt(dx * dx + dy * dy);
  if (len == 0) return dist(p[0], p[1], a[0], a[1]);
  return abs(dx * (a[1] - p[1]) - dy * (a[0] - p[0])) / len;
}

function clickStar(i, j) {
  if (!insideGrid(i, j)) return;
  for (let k = 0; k < starCount; k++) {
    let s = stars[k];
    if (s.mark && !s.camera && s.pinned && dist(i, j, s.i, s.j) <= 1) return fadeOut(s);
  }
  addStar(i, j, true);
}

function fadeOut(s) {
  s.pinned = false;
  s.life = s.show;
  s.fade = leaveFade;
}

function clearDrawn() {
  for (let k = 0; k < starCount; k++) {
    let s = stars[k];
    if (s.mark && !s.camera && s.pinned) fadeOut(s);
  }
}

function keyPressed() {
  if (nameInput && document.activeElement == nameInput.elt) {
    if (keyCode == ENTER) saveShape();
    return;
  }
  if (key == "b" || key == "B") {
    base = [];
    learning = 60;
    for (let k = 0; k < starCount; k++) if (stars[k].camera) stars[k].life = 0;
  }
}

function showNote(msg) {
  note = msg;
  noteTime = millis();
}

function drawNote() {
  let msg = millis() - noteTime < 2500 ? note : "";
  if (learning > 0 && cameraReady()) msg = "learning the board... keep it empty and stay out of the camera";
  if (msg == "") return;
  push();
  noStroke();
  textStyle(NORMAL);
  textAlign(LEFT, BOTTOM);
  textSize(14);
  fill(ink[0], ink[1], ink[2]);
  text(msg, 14, height - 12);
  pop();
}
