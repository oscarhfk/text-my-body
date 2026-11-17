// JS port of node_connector.h: merges two circles into one connected outline.
// Points are plain {x, y} objects. Main entry point: computeNodeOutline().

const BC_PI = Math.PI;

function bc_dist(a, b) { return Math.hypot(b.x - a.x, b.y - a.y); }

// gap between the two fillet circles' closest points, for a given fillet radius
function bc_gapAtRadius(aR, bR, d, rF) {
    const R1 = aR + rF, R2 = bR + rF;
    const aDist = (d * d + R1 * R1 - R2 * R2) / (2 * d);
    const hSq = R1 * R1 - aDist * aDist;
    if (hSq < 0) return -1e9;
    return 2 * Math.sqrt(hSq) - 2 * rF;
}

// binary search for the fillet radius that gives the target neck gap
function bc_solveFilletRadius(aR, bR, d, minR, targetGap) {
    let lo = minR;
    let hi = Math.max(minR * 20, aR + bR + targetGap) + 1;
    for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (bc_gapAtRadius(aR, bR, d, mid) < targetGap) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
}

// intersection points of two circles, or null
function bc_circleIntersect(p1, r1, p2, r2) {
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const d = Math.hypot(dx, dy);
    if (d > r1 + r2 || d < Math.abs(r1 - r2) || d === 0) return null;

    const a = (d * d + r1 * r1 - r2 * r2) / (2 * d);
    const hSq = r1 * r1 - a * a;
    if (hSq < 0) return null;
    const h = Math.sqrt(hSq);

    const mx = p1.x + (a * dx) / d, my = p1.y + (a * dy) / d;
    const ox = -dy * (h / d), oy = dx * (h / d);
    return [{ x: mx + ox, y: my + oy }, { x: mx - ox, y: my - oy }];
}

// shortest signed angular difference from `from` to `to`, in (-PI, PI]
function bc_shortestAngleDiff(from, to) {
    let diff = (to - from + BC_PI) % (2 * BC_PI);
    if (diff < 0) diff += 2 * BC_PI;
    return diff - BC_PI;
}

// fillet arcs between two circles at a given fillet radius; null if none
function computeFilletAtRadius(aPos, aR, bPos, bR, rF) {
    const d = bc_dist(aPos, bPos);
    if (d < 1 || rF <= 0) return null;

    const centers = bc_circleIntersect(aPos, aR + rF, bPos, bR + rF);
    if (!centers) return null;

    const arcs = centers.map(f => {
        const angToA = Math.atan2(aPos.y - f.y, aPos.x - f.x);
        const angToB = Math.atan2(bPos.y - f.y, bPos.x - f.x);
        return {
            center: f,
            radius: rF,
            startAngle: angToA,
            endAngle: angToA + bc_shortestAngleDiff(angToA, angToB),
        };
    });
    return { top: arcs[0], bottom: arcs[1] };
}

// fillets for separated circles, solved for a target neck gap
function computeBlobConnector(aPos, aR, bPos, bR, targetNeckGap, minNeckGap = 10) {
    const d = bc_dist(aPos, bPos);
    const gap = d - aR - bR;
    if (d < 1 || gap <= 0) return null;

    const minR = gap / 2;
    const clampedGap = Math.max(targetNeckGap, minNeckGap);
    const rF = bc_solveFilletRadius(aR, bR, d, minR, clampedGap);
    return computeFilletAtRadius(aPos, aR, bPos, bR, rF);
}

function sampleArc(arc, steps = 20) {
    const pts = [];
    for (let i = 0; i <= steps; i++) {
        const ang = arc.startAngle + (arc.endAngle - arc.startAngle) * (i / steps);
        pts.push({ x: arc.center.x + arc.radius * Math.cos(ang),
                   y: arc.center.y + arc.radius * Math.sin(ang) });
    }
    return pts;
}

// arc of a circle from `from` to `to`, going the way that passes near `awayAngle`
function bc_sampleFarArc(center, radius, from, to, awayAngle, steps = 20) {
    const shortDiff = bc_shortestAngleDiff(from, to);
    const toAwayDiff = bc_shortestAngleDiff(from, awayAngle);
    const awayOnShortSide = shortDiff >= 0
        ? (toAwayDiff >= 0 && toAwayDiff <= shortDiff)
        : (toAwayDiff <= 0 && toAwayDiff >= shortDiff);

    let diff = shortDiff;
    if (!awayOnShortSide) diff = shortDiff > 0 ? shortDiff - 2 * BC_PI : shortDiff + 2 * BC_PI;

    const pts = [];
    for (let i = 0; i <= steps; i++) {
        const ang = from + diff * (i / steps);
        pts.push({ x: center.x + radius * Math.cos(ang), y: center.y + radius * Math.sin(ang) });
    }
    return pts;
}

// stitch two fillet arcs and the far sides of A and B into one closed outline
function bc_stitchOutline(bc, aPos, aR, bPos, bR, steps) {
    if (!bc) return [];

    const top = sampleArc(bc.top, steps);
    const bottom = sampleArc(bc.bottom, steps);

    const aTop = top[0], bTop = top[top.length - 1];
    const aBottom = bottom[0], bBottom = bottom[bottom.length - 1];

    const awayFromB = Math.atan2(aPos.y - bPos.y, aPos.x - bPos.x);
    const awayFromA = Math.atan2(bPos.y - aPos.y, bPos.x - aPos.x);

    const angA_top = Math.atan2(aTop.y - aPos.y, aTop.x - aPos.x);
    const angA_bottom = Math.atan2(aBottom.y - aPos.y, aBottom.x - aPos.x);
    const angB_top = Math.atan2(bTop.y - bPos.y, bTop.x - bPos.x);
    const angB_bottom = Math.atan2(bBottom.y - bPos.y, bBottom.x - bPos.x);

    const bArc = bc_sampleFarArc(bPos, bR, angB_top, angB_bottom, awayFromA, steps);
    const aArc = bc_sampleFarArc(aPos, aR, angA_bottom, angA_top, awayFromB, steps);

    return [...top, ...bArc, ...bottom.slice().reverse(), ...aArc];
}

function computeBlobOutline(aPos, aR, bPos, bR, targetNeckGap, minNeckGap = 10, steps = 20) {
    return bc_stitchOutline(computeBlobConnector(aPos, aR, bPos, bR, targetNeckGap, minNeckGap), aPos, aR, bPos, bR, steps);
}

function computeRoundedOverlapOutline(aPos, aR, bPos, bR, cornerRadius, steps = 20) {
    return bc_stitchOutline(computeFilletAtRadius(aPos, aR, bPos, bR, cornerRadius), aPos, aR, bPos, bR, steps);
}

// plain union of two overlapping circles (sharp seam corners)
function computeOverlapOutline(aPos, aR, bPos, bR, steps = 20) {
    const hit = bc_circleIntersect(aPos, aR, bPos, bR);
    if (!hit) return [];
    const [p1, p2] = hit;

    const angA_p1 = Math.atan2(p1.y - aPos.y, p1.x - aPos.x);
    const angA_p2 = Math.atan2(p2.y - aPos.y, p2.x - aPos.x);
    const angB_p1 = Math.atan2(p1.y - bPos.y, p1.x - bPos.x);
    const angB_p2 = Math.atan2(p2.y - bPos.y, p2.x - bPos.x);

    const awayFromB = Math.atan2(aPos.y - bPos.y, aPos.x - bPos.x);
    const awayFromA = Math.atan2(bPos.y - aPos.y, bPos.x - aPos.x);

    return [...bc_sampleFarArc(aPos, aR, angA_p1, angA_p2, awayFromB, steps),
            ...bc_sampleFarArc(bPos, bR, angB_p2, angB_p1, awayFromA, steps)];
}

function sampleFullCircle(center, radius, steps = 40) {
    const pts = [];
    for (let i = 0; i < steps; i++) {
        const ang = 2 * BC_PI * i / steps;
        pts.push({ x: center.x + radius * Math.cos(ang), y: center.y + radius * Math.sin(ang) });
    }
    return pts;
}

// corner radius that matches the separated-side fillet at gap==0, blending down
// to cornerRadiusMin as the circles overlap more deeply
function bc_overlapCornerRadius(aR, bR, d, gap, targetNeckGap, minNeckGap, cornerRadiusMin, blendDistance) {
    const clampedGap = Math.max(targetNeckGap, minNeckGap);
    const rBoundary = bc_solveFilletRadius(aR, bR, d, 0, clampedGap);
    const t = blendDistance > 0 ? Math.min(-gap / blendDistance, 1) : 1;
    return rBoundary * (1 - t) + cornerRadiusMin * t;
}

// Always one merged outline for two circles: neck fillets when separated,
// rounded union when overlapping, the bigger circle when one contains the other.
function computeNodeOutline(aPos, aR, bPos, bR, targetNeckGap, minNeckGap = 10,
                            cornerRadius = 8, steps = 20, blendDistance = 40) {
    const d = bc_dist(aPos, bPos);
    const gap = d - aR - bR;

    if (gap > 0) return computeBlobOutline(aPos, aR, bPos, bR, targetNeckGap, minNeckGap, steps);
    if (d < 1 || d <= Math.abs(aR - bR)) {
        return aR >= bR ? sampleFullCircle(aPos, aR, steps * 2) : sampleFullCircle(bPos, bR, steps * 2);
    }
    const r = bc_overlapCornerRadius(aR, bR, d, gap, targetNeckGap, minNeckGap, cornerRadius, blendDistance);
    const rounded = computeRoundedOverlapOutline(aPos, aR, bPos, bR, r, steps);
    return rounded.length ? rounded : computeOverlapOutline(aPos, aR, bPos, bR, steps);
}
