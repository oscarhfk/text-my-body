#pragma once
#include <cmath>
#include <vector>
#include <algorithm>
#include "PVector.h"

using umfeld::PVector;

static const float BC_PI = 3.14159265358979323846f;

struct FilletArc {
    PVector center;
    float   radius;
    float   startAngle; // tangent point with circle A
    float   endAngle;   // tangent point with circle B (short way around)
};

struct BlobConnector {
    bool      valid = false;
    FilletArc top;
    FilletArc bottom;
};

// ---- internals ---------------------------------------------------------

// distance between the two fillet circles' closest points, for a given fillet radius
static float bc_gapAtRadius(float aR, float bR, float d, float rF) {
    float R1 = aR + rF;
    float R2 = bR + rF;
    float aDist = (d * d + R1 * R1 - R2 * R2) / (2.0f * d);
    float hSq = R1 * R1 - aDist * aDist;
    if (hSq < 0.0f) return -1e9f; // no intersection at this radius
    float h = std::sqrt(hSq);
    return 2.0f * h - 2.0f * rF;
}

// binary search: find the fillet radius that produces the target neck gap
static float bc_solveFilletRadius(float aR, float bR, float d, float minR, float targetGap) {
    float lo = minR;
    // hi must stay large enough to reach targetGap even when minR is tiny/zero --
    // tying it only to minR (old: minR*20+1) collapses the search range near
    // minR==0 and silently returns a near-zero radius instead of solving.
    float hi = std::max(minR * 20.0f, aR + bR + targetGap) + 1.0f;
    for (int i = 0; i < 40; i++) {
        float mid = (lo + hi) * 0.5f;
        if (bc_gapAtRadius(aR, bR, d, mid) < targetGap) lo = mid; else hi = mid;
    }
    return (lo + hi) * 0.5f;
}

// intersection points of two circles; false if they don't intersect
static bool bc_circleIntersect(const PVector& p1, float r1,
                                const PVector& p2, float r2,
                                PVector& out1, PVector& out2) {
    float dx = p2.x - p1.x, dy = p2.y - p1.y;
    float d = std::sqrt(dx * dx + dy * dy);
    if (d > r1 + r2 || d < std::fabs(r1 - r2) || d == 0.0f) return false;

    float a = (d * d + r1 * r1 - r2 * r2) / (2.0f * d);
    float hSq = r1 * r1 - a * a;
    if (hSq < 0.0f) return false;
    float h = std::sqrt(hSq);

    float mx = p1.x + (a * dx) / d;
    float my = p1.y + (a * dy) / d;
    float ox = -dy * (h / d);
    float oy =  dx * (h / d);

    out1 = PVector(mx + ox, my + oy);
    out2 = PVector(mx - ox, my - oy);
    return true;
}

// shortest signed angular difference from `from` to `to`, in (-PI, PI]
static float bc_shortestAngleDiff(float from, float to) {
    float diff = std::fmod(to - from + BC_PI, 2.0f * BC_PI);
    if (diff < 0) diff += 2.0f * BC_PI;
    return diff - BC_PI;
}

// ---- public API ---------------------------------------------------------

// True if two circles' edges overlap or touch (also true when one fully
// contains the other). This is the same gap<=0 condition computeNodeOutline
// branches on internally.
inline bool circlesOverlap(const PVector& aPos, float aRadius, const PVector& bPos, float bRadius) {
    float d = PVector::dist(aPos, bPos);
    return d <= aRadius + bRadius;
}

// Same tangent-circle construction used for the neck fillet, but takes the
// fillet radius directly instead of solving for a target gap. The geometry
// itself doesn't care whether the circles are separated or overlapping --
// only the target-gap solver assumes that (and breaks when they overlap).
// This is what makes corner-rounding on overlapping circles possible: same
// math, fixed small radius, no solving.
inline BlobConnector computeFilletAtRadius(const PVector& aPos, float aRadius,
                                            const PVector& bPos, float bRadius,
                                            float rF) {
    BlobConnector result;

    float d = PVector::dist(aPos, bPos);
    if (d < 1.0f || rF <= 0.0f) return result;

    float R1 = aRadius + rF, R2 = bRadius + rF;
    PVector p1, p2;
    if (!bc_circleIntersect(aPos, R1, bPos, R2, p1, p2)) return result;

    PVector centers[2]  = { p1, p2 };
    FilletArc* slots[2] = { &result.top, &result.bottom };

    for (int i = 0; i < 2; i++) {
        PVector f = centers[i];
        float angToA = std::atan2(aPos.y - f.y, aPos.x - f.x);
        float angToB = std::atan2(bPos.y - f.y, bPos.x - f.x);
        float diff   = bc_shortestAngleDiff(angToA, angToB);

        slots[i]->center     = f;
        slots[i]->radius     = rF;
        slots[i]->startAngle = angToA;
        slots[i]->endAngle   = angToA + diff;
    }

    result.valid = true;
    return result;
}

// Computes the two fillet arcs connecting two circles (given as
// position + radius, matching your Node layout), for a target distance
// ("neck gap") between the closest points of the two fillet circles.
// minNeckGap is a hard floor -- it will never be tighter than this.
// Only valid for separated circles (gap > 0); see computeFilletAtRadius
// for the overlapping/corner-rounding case.
inline BlobConnector computeBlobConnector(const PVector& aPos, float aRadius,
                                           const PVector& bPos, float bRadius,
                                           float targetNeckGap,
                                           float minNeckGap = 10.0f) {
    float d   = PVector::dist(aPos, bPos);
    float gap = d - aRadius - bRadius;
    if (d < 1.0f || gap <= 0.0f) return BlobConnector{}; // touching/overlapping: no room

    float minR       = gap / 2.0f; // degenerate floor: fillet circles coincide on the line
    float clampedGap = std::max(targetNeckGap, minNeckGap);
    float rF         = bc_solveFilletRadius(aRadius, bRadius, d, minR, clampedGap);

    return computeFilletAtRadius(aPos, aRadius, bPos, bRadius, rF);
}

// Samples points along a fillet arc, ready to feed straight into
// beginShape()/vertex() calls.
inline std::vector<PVector> sampleArc(const FilletArc& arc, int steps = 20) {
    std::vector<PVector> pts;
    pts.reserve(steps + 1);
    for (int i = 0; i <= steps; i++) {
        float t   = (float)i / steps;
        float ang = arc.startAngle + (arc.endAngle - arc.startAngle) * t;
        pts.emplace_back(arc.center.x + arc.radius * std::cos(ang),
                          arc.center.y + arc.radius * std::sin(ang));
    }
    return pts;
}

// Samples the arc of a circle from angle 'from' to angle 'to', taking
// whichever rotational direction passes near 'awayAngle' -- i.e. the
// far side of the circle, instead of the short way (which would cut
// through the fillet region).
inline std::vector<PVector> bc_sampleFarArc(const PVector& center, float radius,
                                             float from, float to, float awayAngle,
                                             int steps = 20) {
    float shortDiff  = bc_shortestAngleDiff(from, to);   // (-PI, PI]
    float toAwayDiff = bc_shortestAngleDiff(from, awayAngle);
    bool  awayOnShortSide = (shortDiff >= 0.0f)
                                 ? (toAwayDiff >= 0.0f && toAwayDiff <= shortDiff)
                                 : (toAwayDiff <= 0.0f && toAwayDiff >= shortDiff);

    float diff = shortDiff;
    if (!awayOnShortSide) {
        diff = (shortDiff > 0.0f) ? (shortDiff - 2.0f * BC_PI) : (shortDiff + 2.0f * BC_PI);
    }

    std::vector<PVector> pts;
    pts.reserve(steps + 1);
    for (int i = 0; i <= steps; i++) {
        float t   = (float)i / steps;
        float ang = from + diff * t;
        pts.emplace_back(center.x + radius * std::cos(ang), center.y + radius * std::sin(ang));
    }
    return pts;
}

// Shared assembly step: given two already-computed fillet arcs (top/bottom)
// connecting circle A and circle B, stitch them together with the far-side
// arcs of A and B into one closed outline. Used both for the neck-bridging
// case (fillets solved for a target gap) and the corner-rounding case
// (fillets at a small fixed radius) -- the stitching itself is identical.
inline std::vector<PVector> bc_stitchOutline(const BlobConnector& bc,
                                              const PVector& aPos, float aRadius,
                                              const PVector& bPos, float bRadius,
                                              int steps) {
    if (!bc.valid) return {};

    std::vector<PVector> top    = sampleArc(bc.top, steps);
    std::vector<PVector> bottom = sampleArc(bc.bottom, steps);

    // tangent points are shared between the fillet circle and the main circles,
    // so the fillet arc endpoints double as the stitching points on A/B.
    const PVector& aTopTangent    = top.front();
    const PVector& bTopTangent    = top.back();
    const PVector& aBottomTangent = bottom.front();
    const PVector& bBottomTangent = bottom.back();

    float awayFromB = std::atan2(aPos.y - bPos.y, aPos.x - bPos.x); // from A, pointing away from B
    float awayFromA = std::atan2(bPos.y - aPos.y, bPos.x - aPos.x); // from B, pointing away from A

    float angA_top    = std::atan2(aTopTangent.y - aPos.y, aTopTangent.x - aPos.x);
    float angA_bottom = std::atan2(aBottomTangent.y - aPos.y, aBottomTangent.x - aPos.x);
    float angB_top    = std::atan2(bTopTangent.y - bPos.y, bTopTangent.x - bPos.x);
    float angB_bottom = std::atan2(bBottomTangent.y - bPos.y, bBottomTangent.x - bPos.x);

    std::vector<PVector> bArc = bc_sampleFarArc(bPos, bRadius, angB_top, angB_bottom, awayFromA, steps);
    std::vector<PVector> aArc = bc_sampleFarArc(aPos, aRadius, angA_bottom, angA_top, awayFromB, steps);

    std::vector<PVector> outline;
    outline.reserve(top.size() + bArc.size() + bottom.size() + aArc.size());
    outline.insert(outline.end(), top.begin(), top.end());
    outline.insert(outline.end(), bArc.begin(), bArc.end());
    outline.insert(outline.end(), bottom.rbegin(), bottom.rend());
    outline.insert(outline.end(), aArc.begin(), aArc.end());
    return outline;
}

// Full closed outline of two circles merged via blob-connector fillets:
// top fillet arc -> far side of B -> bottom fillet arc (reversed) -> far side of A -> close.
// Returns an empty vector if no valid connector exists (circles too close/overlapping).
inline std::vector<PVector> computeBlobOutline(const PVector& aPos, float aRadius,
                                                const PVector& bPos, float bRadius,
                                                float targetNeckGap, float minNeckGap = 10.0f,
                                                int steps = 20) {
    BlobConnector bc = computeBlobConnector(aPos, aRadius, bPos, bRadius, targetNeckGap, minNeckGap);
    return bc_stitchOutline(bc, aPos, aRadius, bPos, bRadius, steps);
}

// Same closed-outline shape, but for overlapping circles: rounds the two
// sharp seam corners with a small fixed-radius fillet instead of leaving
// them sharp. Returns an empty vector if cornerRadius is too large for
// this pair (falls back to plain overlap union in that case).
inline std::vector<PVector> computeRoundedOverlapOutline(const PVector& aPos, float aRadius,
                                                          const PVector& bPos, float bRadius,
                                                          float cornerRadius,
                                                          int steps = 20) {
    BlobConnector bc = computeFilletAtRadius(aPos, aRadius, bPos, bRadius, cornerRadius);
    return bc_stitchOutline(bc, aPos, aRadius, bPos, bRadius, steps);
}

// Direct union outline of two circles that already touch/overlap (no fillet,
// no neck -- there's no gap to bridge). A's far arc + B's far arc, joined at
// the two points where the circles' edges actually cross.
inline std::vector<PVector> computeOverlapOutline(const PVector& aPos, float aRadius,
                                                   const PVector& bPos, float bRadius,
                                                   int steps = 20) {
    PVector p1, p2;
    if (!bc_circleIntersect(aPos, aRadius, bPos, bRadius, p1, p2)) return {};

    float angA_p1 = std::atan2(p1.y - aPos.y, p1.x - aPos.x);
    float angA_p2 = std::atan2(p2.y - aPos.y, p2.x - aPos.x);
    float angB_p1 = std::atan2(p1.y - bPos.y, p1.x - bPos.x);
    float angB_p2 = std::atan2(p2.y - bPos.y, p2.x - bPos.x);

    float awayFromB = std::atan2(aPos.y - bPos.y, aPos.x - bPos.x);
    float awayFromA = std::atan2(bPos.y - aPos.y, bPos.x - aPos.x);

    std::vector<PVector> aArc = bc_sampleFarArc(aPos, aRadius, angA_p1, angA_p2, awayFromB, steps); // p1 -> p2
    std::vector<PVector> bArc = bc_sampleFarArc(bPos, bRadius, angB_p2, angB_p1, awayFromA, steps); // p2 -> p1

    std::vector<PVector> outline;
    outline.reserve(aArc.size() + bArc.size());
    outline.insert(outline.end(), aArc.begin(), aArc.end());
    outline.insert(outline.end(), bArc.begin(), bArc.end());
    return outline;
}

// Full circle boundary, for the case where one node completely contains the
// other (or their centers coincide) -- the "union" is just the bigger circle.
inline std::vector<PVector> sampleFullCircle(const PVector& center, float radius, int steps = 40) {
    std::vector<PVector> pts;
    pts.reserve(steps);
    for (int i = 0; i < steps; i++) {
        float ang = 2.0f * BC_PI * (float)i / (float)steps;
        pts.emplace_back(center.x + radius * std::cos(ang), center.y + radius * std::sin(ang));
    }
    return pts;
}

// Overlap-side corner radius that agrees with the separated-side (blob
// connector) fillet radius right at the gap==0 boundary, then blends down
// to cornerRadiusMin as the circles overlap more deeply. This is what
// removes the visual pop at the moment two circles start/stop overlapping:
// instead of jumping straight to a small fixed radius, the corner starts
// at whatever radius computeBlobConnector would have used at the boundary
// and shrinks smoothly from there over `blendDistance` of overlap depth.
static float bc_overlapCornerRadius(float aRadius, float bRadius, float d, float gap,
                                     float targetNeckGap, float minNeckGap,
                                     float cornerRadiusMin, float blendDistance) {
    float clampedGap  = std::max(targetNeckGap, minNeckGap);
    float rBoundary    = bc_solveFilletRadius(aRadius, bRadius, d, 0.0f, clampedGap);
    float overlapDepth = -gap; // how far past touching (gap <= 0 here)
    float t             = blendDistance > 0.0f ? std::min(overlapDepth / blendDistance, 1.0f) : 1.0f;
    return rBoundary * (1.0f - t) + cornerRadiusMin * t;
}

// Always returns a single merged outline for two nodes, regardless of
// spacing: fillet connector when separated, corner-rounded circle union
// when overlapping, and the bigger circle alone when one fully contains
// the other. Never returns two disconnected circles, and never leaves a
// sharp corner when overlapping (falls back to a plain sharp union only
// if cornerRadius doesn't fit).
// cornerRadius is the radius used once fully overlapped (deeper than
// blendDistance); right at the gap==0 boundary the corner radius instead
// matches whatever computeBlobOutline was using, so there's no visible
// jump when circles start or stop overlapping.
inline std::vector<PVector> computeNodeOutline(const PVector& aPos, float aRadius,
                                                const PVector& bPos, float bRadius,
                                                float targetNeckGap, float minNeckGap = 10.0f,
                                                float cornerRadius = 8.0f,
                                                int steps = 20,
                                                float blendDistance = 40.0f) {
    float d   = PVector::dist(aPos, bPos);
    float gap = d - aRadius - bRadius;

    if (gap > 0.0f) {
        return computeBlobOutline(aPos, aRadius, bPos, bRadius, targetNeckGap, minNeckGap, steps);
    }
    if (d < 1.0f || d <= std::fabs(aRadius - bRadius)) {
        // coincident centers, or one circle fully contains the other
        return (aRadius >= bRadius) ? sampleFullCircle(aPos, aRadius, steps * 2)
                                     : sampleFullCircle(bPos, bRadius, steps * 2);
    }
    float dynamicCornerRadius = bc_overlapCornerRadius(aRadius, bRadius, d, gap, targetNeckGap, minNeckGap,
                                                        cornerRadius, blendDistance);
    std::vector<PVector> rounded = computeRoundedOverlapOutline(aPos, aRadius, bPos, bRadius, dynamicCornerRadius, steps);
    if (!rounded.empty()) return rounded;
    return computeOverlapOutline(aPos, aRadius, bPos, bRadius, steps); // fallback: sharp union
}