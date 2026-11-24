let bodyPose;    // the ml5 model
let video;       // webcam
let poses = [];  // latest results: one object per detected hand
let connections;
let pg;
let wg; //  Wort Ebene

let letterCounter = -1;   // -1 = no letter selected (0 would mean "A")

// pg and wg are drawn at 640x480 * LAYER_SCALE for sharper letters; keypoints stay in 640x480
// space, pg.scale(LAYER_SCALE) in draw() maps them (and all sizes) onto the bigger layer
const LAYER_SCALE = 2;

const LINES = 0;
const CURVED = 1;
const ELLIPSE = 2;
const SCAVENGER = 3;
const RINGS = 4;
const POINTS = 5;

let LETTER_MODE = SCAVENGER;

// DEBUG MODE
let DEBUG_MODE = false;

// WORD MODE
let WORD_MODE = false;
let baseWord = "WRITTE";
let chosenWord = baseWord;
let wordInput;
const letterTime = 10000 // time till it changes to the next letter
let wordIndex = 0;
let letterStartTime = 0;
let wordDone = false;

let WORD_PHASE_START = 0;
let WORD_PHASE_ALLIGN = 1;
let WORD_PHASE_PLAYING = 2;
let WORD_PHASE_END = 3;
let WORD_PHASE = WORD_PHASE_START;


// SCAVENGER SETTINGS
const CONNECTOR_RADIUS = 25;
const CONNECTOR_NECK = 20;          // neck for distances up to FAR_START
const CONNECTOR_NECK_FAR = 40;      // neck once the distance reaches FAR_END
const CONNECTOR_FAR_START = 200;    // distance (px) where the neck starts to widen
const CONNECTOR_FAR_END = 400;      // distance (px) where it reaches NECK_FAR

// Skeleton (letter -> segments) used by each mode. A mode's set only needs the letters
// that differ: anything missing falls back to LETTERS.
const SKELETONS = {
    [LINES]:     LETTERS,
    [CURVED]:    LETTERS,
    [ELLIPSE]:   LETTERS,
    [SCAVENGER]: { ...LETTERS, ...SKELETON_SCAVENGER },
    [RINGS]:     LETTERS,
    [POINTS]:     LETTERS,
};

// Same structure, converted to continuous strokes once at load: STROKES[mode][letter]
const STROKES = {};
for (const mode in SKELETONS) {
    STROKES[mode] = {};
    for (const k in SKELETONS[mode]) STROKES[mode][k] = segmentsToStrokes(SKELETONS[mode][k]);
}

function preload() {
    // loads the hand tracking model (p5 waits for it before setup)
    // bodyPose = ml5.bodyPose({flipped: true});
    bodyPose = ml5.bodyPose("MoveNet", {
        modelType: "MULTIPOSE_LIGHTNING",  // needed for several people
        enableTracking: true,
        flipped: true
    });
}

function setup() {
    cnv = createCanvas(1440, 1080);
    pg = createGraphics(640 * LAYER_SCALE, 480 * LAYER_SCALE);
    pg.pixelDensity(1);   // no extra retina doubling on the layers (saves memory)
    pg.strokeCap(ROUND);

    wg = createGraphics(pg.width, pg.height);
    wg.pixelDensity(1);

    video = createCapture(VIDEO);
    video.size(640, 480);
    video.hide();   // hide the extra <video> element, we draw it ourselves in draw()

    // keep detecting hands in the video; gotHands is called with every new result
    bodyPose.detectStart(video, gotPoses);
    connections = bodyPose.getSkeleton();

    wordInput = createInput(baseWord);
    wordInput.attribute('maxlength', 6); // at most 6 characters can be typed (one minute if 10s per ch)
    wordInput.style('text-transform', 'uppercase');
    wordInput.changed(submitWord);                       // click outside / Enter after an edit
    wordInput.elt.addEventListener('keydown', e => {     // Enter, even if nothing was edited
        if (e.key === 'Enter') submitWord();
    });
    letterStartTime = millis();   // word timer starts now, not at page load

    // container to HOLD canvas and Input FIELD
    const holder = createDiv();
    holder.style('position', 'relative');
    cnv.parent(holder);
    wordInput.parent(holder);

    wordInput.size(250, 60);                       // width, height in px
    wordInput.style('font-size', '40px');
    wordInput.style('text-align', 'center');
    wordInput.style('border', '2px solid #000');

    wordInput.style('position', 'absolute');
    wordInput.style('left', '10px');
    wordInput.style('top', '10px');

}

function draw() {
    background(248);
    push();
    drawingContext.globalAlpha = 0.2;            // 0 = invisible, 1 = fully opaque
    drawingContext.filter = 'grayscale(100%)';
        translate(width, 0);
        scale(-1, 1);
    const w = width;
    const h = w * video.height / video.width;   // 200 * 480/640 = 150
    image(video, 0, 0, w, h);
    pop();

    //showConnections();
    //showBodyPoints();

    if (WORD_MODE) updateWord();
    pg.clear();   // the letter layer is redrawn every frame

    // if(frameCount % 320 == 0){
    //     letterCounter = (letterCounter + 1) % Object.keys(LETTERS).length;
    // }

    pg.push();
    pg.scale(LAYER_SCALE);   // keypoints are in 640x480 space; this maps them onto the bigger layer
    if (poses.length > 0) {
        if (wordDone) {
            showConnections();                       // word finished: show the body connections
        } else {
            const letter = currentLetter();
            if (letter) drawLetter(poses[0], letter);   // only draw when a mode gives us a letter
        }
        if(bodyInScreen(poses[0])) {
            fill(0,255,0,100);
            rect(0,0,width,height);
        }
    }
    pg.pop();

    image(wg, 0,0, width, height); // platzierte Buchstaben
    image(pg, 0,0, width, height); // live ebene (buchstaben)

    fill(0);
    textSize(24);
    // textAlign(LEFT, TOP);   // so text at y=0 isn't clipped off the top
    text("DEV: " + DEBUG_MODE, width - 150, height - 10);
}


function drawLetter(pose, letter) {

    const connections = SKELETONS[LETTER_MODE][letter];
    if (!connections) return;

    // beginShape();
    for (const [a, b] of connections) {
        const p1 = pose.keypoints[a];
        const p2 = pose.keypoints[b];
        if (p1.confidence > 0.1 && p2.confidence > 0.1) {
            pg.strokeWeight(50);
            pg.stroke(255,0,0, 180);
            if(LETTER_MODE == LINES){
                pg.line(p1.x, p1.y, p2.x, p2.y);
            }
            if(LETTER_MODE == ELLIPSE){
                linesOfEllipse(p1.x, p1.y, p2.x, p2.y);
            }
            if(LETTER_MODE == SCAVENGER){
                drawScavenger(p1, p2);
            }
            if(LETTER_MODE == RINGS){
                lineOfRings(p1.x, p1.y, p2.x, p2.y);
            }
            if(LETTER_MODE == POINTS){
                lineOfPoints(p1.x, p1.y, p2.x, p2.y);
            }
        }
    }
    if (LETTER_MODE == CURVED) { drawCurvedStrokes(pose, letter); return; }
}



// Connector shape between two keypoints: two circles joined by a smooth neck.
function drawScavenger(p1, p2) {
    const d = dist(p1.x, p1.y, p2.x, p2.y);
    const neck = map(d, CONNECTOR_FAR_START, CONNECTOR_FAR_END, CONNECTOR_NECK, CONNECTOR_NECK_FAR, true);
    // same ratios as the scavenger version, b = node diameter
    const b = CONNECTOR_RADIUS * 2;
    const cornerRadius = b * 0.32;    // rounding of the seam corners when nodes overlap
    const blendDistance = b * 1.6;    // overlap depth over which the corner radius settles
    const outline = computeNodeOutline(p1, CONNECTOR_RADIUS, p2, CONNECTOR_RADIUS,
                                       neck, CONNECTOR_NECK, cornerRadius, 20, blendDistance);
    if (outline.length === 0) return;

    pg.push();
    pg.noStroke();
    pg.fill(255, 0, 0);
    pg.beginShape();
    for (const p of outline) pg.vertex(p.x, p.y);
    pg.endShape(CLOSE);
    pg.pop();
}
function linesOfEllipse(x1, y1, x2, y2) {
    let startX = x1;
    let startY = y1;
    let endeX  = x2;
    let endeY  = y2;

    let eSize = 80;
    pg.push();
    pg.fill(0,255,0);
    pg.noStroke();

    let myDistance = dist(startX, startY, endeX, endeY);
    let anzahlEllipsen = myDistance / eSize;

    for(let i = 0; i < anzahlEllipsen; i++){
        let xPos = map(i, 0, anzahlEllipsen, startX, endeX)
        let yPos = map(i, 0, anzahlEllipsen, startY, endeY)
        pg.circle(xPos, yPos, eSize);
    }
    pg.pop();
}
function drawCurvedStrokes(pose, letter) {
    const strokes = STROKES[LETTER_MODE][letter];
    if (!strokes) return;

    const ok = i => pose.keypoints[i].confidence > 0.1;
    const cv = i => pg.curveVertex(pose.keypoints[i].x, pose.keypoints[i].y);

    pg.push();
    pg.strokeCap(ROUND);
    pg.noFill();
    pg.strokeJoin(ROUND);
    pg.curveTightness(0.5);
    pg.strokeWeight(50);
    pg.stroke(255, 0, 0);

    for (const stroke of strokes) {
        const closed = stroke.length > 2 && stroke[0] === stroke[stroke.length - 1];

        // closed and fully visible: wrap around so there is no seam
        if (closed && stroke.every(ok)) {
            const pts = stroke.slice(0, -1);
            pg.beginShape();
            cv(pts[pts.length - 1]);
            pts.forEach(cv);
            cv(pts[0]);
            cv(pts[1]);
            pg.endShape();
            continue;
        }

        // otherwise split into runs of confident points and draw each run
        let run = [];
        for (const idx of [...stroke, null]) {   // null flushes the last run
            if (idx !== null && ok(idx)) { run.push(idx); continue; }
            if (run.length === 2) {
                const [a, b] = run;
                pg.line(pose.keypoints[a].x, pose.keypoints[a].y, pose.keypoints[b].x, pose.keypoints[b].y);

            } else if (run.length > 2) {
                pg.beginShape();
                cv(run[0]);
                run.forEach(cv);
                cv(run[run.length - 1]);
                pg.endShape();
            }
            run = [];
        }
    }
    pg.pop();
}
function lineOfRings(x1, y1, x2, y2) {
    const eSize = 30;
    const count = dist(x1, y1, x2, y2) * 1.3 / eSize;

    pg.push();
    pg.noFill();
    pg.strokeWeight(4);

    for (let i = 0; i <= count; i++) {
        const xPos = map(i, 0, count, x1, x2);
        const yPos = map(i, 0, count, y1, y2);
        pg.circle(xPos, yPos, eSize);
    }
    pg.pop();
}

function lineOfPoints(x1, y1, x2, y2) {
    const eSize = 60;
    const count = dist(x1, y1, x2, y2) * 1.3 / eSize;

    pg.push();
    pg.noStroke();

    for (let i = 0; i <= count; i++) {
        const xPos = map(i, 0, count, x1, x2);
        const yPos = map(i, 0, count, y1, y2);
        pg.fill(0, 255, 0);
        pg.circle(xPos, yPos, eSize);
        pg.fill(255);
        pg.circle(xPos, yPos, eSize / 5);
    }
    pg.pop();
}

function saveFrame() {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');

    const cam = createGraphics(width, height);
    cam.translate(width, 0);
    cam.scale(-1, 1);
    cam.image(video, 0, 0, width, height);
    save(cam, `camera_${stamp}.png`);
    cam.remove();

    save(pg, `letter_${stamp}.png`);
    //save(wg, `word_${stamp}.png`);
    //saveCanvas(`canvas_${stamp}`, 'png');
}
function showConnections() {
    // Draw the skeleton connections
    for (let i = 0; i < poses.length; i++) {
        let pose = poses[i];
        for (let j = 0; j < connections.length; j++) {
            let pointAIndex = connections[j][0];
            let pointBIndex = connections[j][1];
            let pointA = pose.keypoints[pointAIndex];
            let pointB = pose.keypoints[pointBIndex];
            // Only draw a line if both points are confident enough
            if (pointA.confidence > 0.1 && pointB.confidence > 0.1) {
                pg.stroke(0, 255, 0,100);
                pg.strokeWeight(1);
               pg.line(pointA.x, pointA.y, pointB.x, pointB.y);
            }
        }
    }
}
function showBodyPoints() {
    // Draw all the tracked landmark points
    for (let i = 0; i < poses.length; i++) {
        let pose = poses[i];
        for (let j = 0; j < pose.keypoints.length; j++) {
            let keypoint = pose.keypoints[j];
            // Only draw a circle if the keypoint's confidence is bigger than 0.1
            if (keypoint.confidence > 0.1) {
                pg.fill(0, 255, 0);
                pg.noStroke();
                pg.circle(keypoint.x, keypoint.y, 10);
            }
        }
    }
}

function updateWord(){
    if (wordDone) {showConnections(); return;}

    let currentTime = millis() - letterStartTime;
    showLetterCountDown(currentTime);
    if (currentTime < letterTime) return;   // time not up yet

    wg.image(pg, 0, 0);                  // stamp the current letter (also the last one)

    if (wordIndex >= chosenWord.length - 1) {
        wordDone = true;                 // last letter placed: stop
    } else {
        wordIndex++;
        letterStartTime = millis();
    }
}
function submitWord() {
    // uppercase, keep only letters that have a skeleton
    const cleaned = wordInput.value()
        .toUpperCase()
        .split('')
        .filter(ch => LETTERS[ch]) // Filters ch that dont have a skeleton
        .join(''); // joins them back together

    if (cleaned.length === 0) return;   // nothing usable typed: keep the old word

    chosenWord = cleaned;
    resetWord();
    WORD_MODE = true;
}
function currentLetter(){
    if (WORD_MODE) return chosenWord[wordIndex].toUpperCase();              // word mode: letter of the word
    if (letterCounter >= 0) return Object.keys(LETTERS)[letterCounter];     // debug-selected letter
    return null;                                                            // nothing active: no letter
}

function showLetterCountDown(currentTime){
    countDown = map(currentTime, 0, letterTime, 0, width);
    print(countDown);
    noStroke();

    fill(240);
    rect(0,0, width, 20);
    fill(0,255,0);
    rect(0,0, countDown, 20);
}
function resetWord(){
    letterStartTime = millis();
    wordIndex = 0;
    wordDone = false;
    wg.clear();
}

function bodyInScreen(pose) {
    const m = 40;
    const needed = [1, 15, 16];   // left eye, left ankle, right ankle

    return needed.every(i => {
        const p = pose.keypoints[i];
        return p.confidence > 0.1 &&
            p.x >= m && p.x <= video.width  - m &&
            p.y >= m && p.y <= video.height - m;
    });
}

function keyPressed() {

    if (keyCode === SHIFT) { DEBUG_MODE = !DEBUG_MODE; return;}

    if(keyCode === 32) { WORD_MODE = true;  resetWord(); return;} // SPACE

    if(DEBUG_MODE){
        // left / right arrow: previous / next letter mode (wraps around)
        if (keyCode === LEFT_ARROW || keyCode === RIGHT_ARROW) {
            const modeCount = Object.keys(SKELETONS).length;
            const step = keyCode === RIGHT_ARROW ? 1 : -1;
            LETTER_MODE = (LETTER_MODE + step + modeCount) % modeCount;
            return;
        }

        if (keyCode === DOWN_ARROW) { saveFrame(); return; }

        if(keyCode === 32) { WORD_MODE = true;  resetWord(); return;} // SPACE

        if (WORD_MODE) return; // This need to be ONLY in front of the letter selection to not overwritte

        const k = key.toUpperCase();
        if (LETTERS[k]) {                                // only A–Z that exist in LETTERS
            letterCounter = Object.keys(LETTERS).indexOf(k);
        } else {
            pg.clear();                                    // keep your old behaviour for other keys
        }
    }
}
function gotPoses(results) {
    // Save the output to the poses variable
    poses = results;
}
