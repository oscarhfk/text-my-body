// Basic ml5 HandPose example: webcam + a dot on every tracked hand keypoint.

let bodyPose;    // the ml5 model
let video;       // webcam
let poses = [];  // latest results: one object per detected hand
let connections;
let pg;

let indexX;
let indexY;
let thumbX;
let thumbY;

let letterCounter = 0;

const LETTERS = {
    // A: [[6, 5], [6, 12], [12, 16], [5, 11], [11, 15], [12, 11]],
    A:[[6, 5], [6, 10], [10, 16], [5, 9], [9, 15], [10, 9]],
    //B:[[5, 9],[9,15], [15, 16], [16, 14], [14, 12], [12, 9],[12, 10],[10, 6],[6, 5] ],
    B:[[9, 12],[12,10], [10, 6], [6, 5], [5, 9], [9, 15],[15, 16],[16, 14],[14, 12] ],
    C:[[10, 5], [9, 15], [15, 16], [5, 9]],
    D:[[15, 5],[5, 8], [8, 10], [10, 16], [16, 15]],
    E:[[9, 4],[9,11],[11, 10], [11, 15], [15, 16]],
    F:[[9, 4],[9,11],[11, 10], [11, 15]],
    G:[[5, 6], [5, 9], [9, 15], [16, 12], [15, 16],[11, 12]],
    H: [[6, 10], [10, 16], [5, 9], [9, 15], [10, 9]],
    I: [[0, 16]],
    J: [[13, 15], [15, 16], [16, 6]],
    K:[[0, 11], [11, 15], [11, 16],[11, 8] ],
    L:[[0, 15], [15, 16]],
    M:[[15, 7], [7, 5], [5, 11], [11, 12], [12, 6],[6, 8],[8, 16]],
    N:[[15, 5], [5, 16], [16, 8]],
    O:[[9, 10], [10, 16], [16, 15],[15, 9]],
    P: [[5, 11], [11, 15,], [5, 6], [6, 10], [12,10], [12,11]],
    Q:[[9, 10], [10, 16], [16, 15],[15, 9],[11,16]],
    R: [[5, 9], [9,15], [5, 6], [6, 10], [10, 12], [12,11], [12,14],[14,16]],
    S: [[6, 5], [8, 6], [5, 9], [9, 11],[11, 12],[12, 14], [14,16], [16,15], [15, 13]],
    T: [[9, 5],[8, 5] ,[5, 15]],
    U: [[7, 15], [15, 16], [16, 8]],
    V: [[9, 15], [15, 10]],
    W: [[9, 15], [15, 0], [0, 16], [16,10]],
    X: [[9, 11], [11, 14],[14, 16],[10, 12],[12, 13],[13, 15]],
    Y: [[7, 12], [8, 12], [12, 16]],
    Z: [[9, 10], [10, 15], [15, 16]]
};


function segmentsToStrokes(segs) {
    const used = new Array(segs.length).fill(false);
    const touches = (s, p) => s[0] === p || s[1] === p;
    const unusedAt = p => segs.filter((s, i) => !used[i] && touches(s, p)).length;
    const strokes = [];

    while (used.includes(false)) {
        const pts = [];
        segs.forEach((s, i) => { if (!used[i]) pts.push(s[0], s[1]); });
        const start = pts.find(p => unusedAt(p) === 1) ?? pts[0];

        const stroke = [start];
        let cur = start;
        let i;
        while ((i = segs.findIndex((s, k) => !used[k] && touches(s, cur))) !== -1) {
            used[i] = true;
            cur = segs[i][0] === cur ? segs[i][1] : segs[i][0];
            stroke.push(cur);
        }
        strokes.push(stroke);
    }
    return strokes;
}

const LINES = 0;
const CURVED = 1;
const ELLIPSE = 2;

let LETTER_MODE = LINES;

const STROKES = {};
for (const k in LETTERS) STROKES[k] = segmentsToStrokes(LETTERS[k]);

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
    createCanvas(640, 480);
    pg = createGraphics(width, height);
    pg.strokeCap(ROUND);

    video = createCapture(VIDEO);
    video.size(640, 480);
    video.hide();   // hide the extra <video> element, we draw it ourselves in draw()

    // keep detecting hands in the video; gotHands is called with every new result
    bodyPose.detectStart(video, gotPoses);
    connections = bodyPose.getSkeleton();
}

function draw() {
    background(100);
    push();
        translate(width, 0);
        scale(-1, 1);
   image(video, 0, 0, width, height);
    pop();

    //showConnections();
    showBodyPoints();

    pg.clear();   // the letter layer is redrawn every frame

    // if(frameCount % 240 == 0){
    //     letterCounter = (letterCounter + 1) % Object.keys(LETTERS).length;
    // }


    if (poses.length > 0) {
        // drawLetter(poses[0], "E");
        drawLetter(poses[0], Object.keys(LETTERS)[letterCounter]);
    }

    image(pg, 0,0);
}


function drawLetter(pose, letter) {

    const connections = LETTERS[letter];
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

        }
    }
    if (LETTER_MODE == CURVED) { drawCurvedStrokes(pose, letter); return; }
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

// Saves three separate PNGs: the camera image (mirrored like on screen),
// the letter layer (pg, transparent), and the full composited canvas.
function saveFrame() {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');

    const cam = createGraphics(width, height);
    cam.translate(width, 0);
    cam.scale(-1, 1);
    cam.image(video, 0, 0, width, height);
    save(cam, `camera_${stamp}.png`);
    cam.remove();

    save(pg, `letter_${stamp}.png`);
    saveCanvas(`canvas_${stamp}`, 'png');
}

function drawCurvedStrokes(pose, letter) {
    const strokes = STROKES[letter];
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
                stroke(255, 0, 0);
                strokeWeight(2);
               // line(pointA.x, pointA.y, pointB.x, pointB.y);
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
                fill(0, 255, 0);
                noStroke();
                circle(keypoint.x, keypoint.y, 10);
            }
        }
    }
}
function keyPressed() {
    if (keyCode === ENTER) { saveFrame(); return; }
    const k = key.toUpperCase();
    if (LETTERS[k]) {                                  // only A–Z that exist in LETTERS
        letterCounter = Object.keys(LETTERS).indexOf(k);
    } else {
        pg.clear();                                    // keep your old behaviour for other keys
    }
}
function gotPoses(results) {
    // Save the output to the poses variable
    poses = results;
}
