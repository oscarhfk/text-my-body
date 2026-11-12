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
    A: [[6, 5], [6, 12], [12, 16], [5, 11], [11, 15], [12, 11]],
    B:[[5, 15], [15, 16], [16, 14], [14, 12], [12, 11],[12, 8],[8, 6],[6, 5] ],
    C:[[10, 5], [9, 15], [15, 16], [5, 9]],
    D:[[9, 15], [9, 6], [6, 8], [16, 15],[8, 14],[14, 16]],
    E:[[11, 10],[5, 11], [15, 16], [9, 5],[11, 15]],
    F:[[5, 9], [11, 10],[5, 11],[11, 15]],
    G:[[5, 6], [5, 9], [9, 15], [16, 12], [15, 16],[11, 12]],
    H: [[7, 11], [11, 15], [8, 12], [12, 16],[11, 12]],
    I: [[0, 16]],
    J: [[9, 15], [15, 16], [16, 10]],
    K:[[0, 11], [11, 15], [11, 16],[11, 8] ],
    L:[[0, 15], [15, 16]],
    M:[[15, 7], [7, 5], [5, 11], [11, 12], [12, 6],[6, 8],[8, 16]],
    N:[[15, 5], [5, 14], [14, 8]],
    O:[[9, 10], [10, 16], [16, 15],[15, 9]],
    P: [[5, 11], [11, 15,], [5, 6], [6, 10], [12,10], [12,11]],
    Q: [[5, 9], [9, 13,], [13, 14], [14, 10], [10,6], [6, 5], [12,16]],
    R: [[5, 11], [11,15], [5, 6], [6, 10], [10, 12], [12,11], [12,16]],
    S: [[10, 0], [10, 8], [0, 9], [9, 11], [11, 12], [12, 14], [14,16], [16,15], [15, 13]],
    T: [[9, 8], [5, 15]],
    U: [[7, 15], [15, 16], [16, 8]],
    V: [[9, 15], [15, 10]],
    W: [[9, 15], [15, 0], [0, 16], [16,10]],
    X: [[9, 16], [10, 15]],
    Y: [[9, 12], [10, 12], [12, 16]],
    Z: [[9, 10], [10, 15], [15, 16]]
};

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
    pg.strokeCap(SQUARE);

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
   // showBodyPoints();

    strokeWeight(50);
    strokeCap(SQUARE);
    stroke(255,0,0);

    //
    // if(frameCount % 240 == 0){
    //     letterCounter = (letterCounter + 1) % Object.keys(LETTERS).length;
    // }



    if (poses.length > 0) {
        drawLetter(poses[0], "A");
        // drawLetter(poses[0], Object.keys(LETTERS)[letterCounter]);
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
            strokeWeight(50);
            stroke(255,0,0);
            line(p1.x, p1.y, p2.x, p2.y);
            // curveVertex(p1.x, p1.y, p2.x, p2.y);
           //linesOfEllipse(p1.x, p1.y, p2.x, p2.y);
        }
    }
    // endShape();
}


function linesOfEllipse(x1, y1, x2, y2) {
    let startX = x1;
    let startY = y1;
    let endeX  = x2;
    let endeY  = y2;

    let eSize = 25;
    fill(0,255,0);
    noStroke();

    let myDistance = dist(startX, startY, endeX, endeY);
    let anzahlEllipsen = myDistance / eSize;

    for(let i = 0; i < anzahlEllipsen; i++){
        let xPos = map(i, 0, anzahlEllipsen, startX, endeX)
        let yPos = map(i, 0, anzahlEllipsen, startY, endeY)
        circle(xPos, yPos, eSize);
    }
}

function keyPressed(){
    pg.clear();
}

function gotPoses(results) {
    // Save the output to the poses variable
    poses = results;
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

