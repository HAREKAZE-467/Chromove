//! Batched geometry for live selection gestures.

use std::ptr::slice_from_raw_parts_mut;
use std::slice::{from_raw_parts, from_raw_parts_mut};

type Point = [f64; 2];
const RESOLUTION: f64 = 4096.;

fn clamp(value: f64, low: f64, high: f64) -> f64 {
    value.max(low).min(high)
}

#[no_mangle]
pub extern "C" fn allocate_coordinates(length: usize) -> *mut f64 {
    Box::into_raw(vec![0.; length].into_boxed_slice()).cast()
}

/// # Safety
/// The pointer and length come from allocate_coordinates and are unborrowed.
#[no_mangle]
pub unsafe extern "C" fn release_coordinates(pointer: *mut f64, length: usize) {
    drop(unsafe { Box::from_raw(slice_from_raw_parts_mut(pointer, length)) });
}

/// # Safety
/// The buffer starts with four writable bounds coordinates followed by
/// count readable xy pairs.
#[no_mangle]
pub unsafe extern "C" fn selection_bounds(buffer: *mut f64, count: usize) {
    let values = unsafe { from_raw_parts_mut(buffer, 4 + 2 * count) };
    let (bounds, points) = values.split_at_mut(4);
    bounds.copy_from_slice(&[1., 1., 0., 0.]);
    for pair in points.chunks_exact(2) {
        let [x, y] = [pair[0], pair[1]];
        bounds[0] = bounds[0].min(x);
        bounds[1] = bounds[1].min(y);
        bounds[2] = bounds[2].max(x);
        bounds[3] = bounds[3].max(y);
    }
}

/// # Safety
/// Points has count writable xy pairs.
#[no_mangle]
pub unsafe extern "C" fn translate_selection(points: *mut Point, count: usize, dx: f64, dy: f64) {
    let points = unsafe { from_raw_parts_mut(points, count) };
    for [x, y] in points {
        *x = (*x + dx).clamp(0., 1.);
        *y = (*y + dy).clamp(0., 1.);
    }
}

pub(super) fn round_for_drag(value: f64) -> f64 {
    // JavaScript rounds ties toward positive infinity, including -0.5.
    let lower = value.floor();
    let rounded = if value - lower >= 0.5 {
        lower + 1.
    } else {
        lower
    };
    if rounded == 0. {
        0.0_f64.copysign(value)
    } else {
        rounded
    }
}

#[no_mangle]
pub extern "C" fn snap_canvas_angle(values: &mut [f64; 4], clip: bool) {
    let [x, y, u, v] = *values;
    let (dx, dy) = (x - u, y - v);
    let step = std::f64::consts::FRAC_PI_4;
    let angle = round_for_drag(dy.atan2(dx) / step) * step;
    let (sin, cos) = angle.sin_cos();
    let mut length = dx.hypot(dy);
    if clip {
        for (direction, origin) in [(cos, u), (sin, v)] {
            if direction.abs() >= 1e-9 {
                let edge = if direction > 0. { 1. - origin } else { origin };
                length = length.min(edge / direction.abs());
            }
        }
    }
    let result = [u + length * cos, v + length * sin];
    let result = if clip { result.map(|value| value.clamp(0., 1.)) } else { result };
    values[..2].copy_from_slice(&result);
}

pub(super) fn gradient_drag_point(values: &mut [f64; 4], snap: bool) {
    for value in &mut values[..2] {
        *value = value.clamp(0.0, 1.0);
    }
    if snap {
        snap_canvas_angle(values, true);
    }
}

#[no_mangle]
pub extern "C" fn shape_drag_bounds(values: &mut [f64; 4], centered: bool, square: bool) {
    let [x, y, u, v] = *values;
    let start = [x, y];
    let distances = [u - x, v - y];
    let limits = std::array::from_fn::<_, 2, _>(|i| {
        let origin = start[i];
        if centered {
            origin.min(1. - origin)
        } else if distances[i] < 0. {
            origin
        } else {
            1. - origin
        }
    });
    let span = if square {
        [distances[0].abs().max(distances[1].abs()).min(limits[0]).min(limits[1]); 2]
    } else {
        [distances[0].abs().min(limits[0]), distances[1].abs().min(limits[1])]
    };
    for i in 0..2 {
        let negative = distances[i] < 0.;
        values[2 * i] = start[i] - if centered || negative { span[i] } else { 0. };
        values[2 * i + 1] = start[i] + if centered || !negative { span[i] } else { 0. };
    }
}

#[no_mangle]
pub extern "C" fn shape_drag_placement(values: &mut [f64; 5]) {
    let [left, right, top, bottom, _] = *values;
    let width = round_for_drag((right - left) * RESOLUTION);
    let height = round_for_drag((bottom - top) * RESOLUTION);
    *values = [width, height, (left + right) / 2., (top + bottom) / 2., width.max(height) / RESOLUTION];
}

#[no_mangle]
pub extern "C" fn selection_drag_delta(bounds: &mut [f64; 4], dx: f64, dy: f64, snap_pixels: bool) {
    for (axis, delta) in [dx, dy].into_iter().enumerate() {
        let delta = clamp(delta, -bounds[axis], 1. - bounds[axis + 2]);
        bounds[axis] = if snap_pixels {
            round_for_drag(delta * RESOLUTION) / RESOLUTION
        } else {
            delta
        };
    }
}

#[no_mangle]
pub extern "C" fn selection_marquee(
    values: &mut [f64; 6],
    x: f64,
    y: f64,
    centered: bool,
    square: bool,
) {
    let start = [values[0], values[1]];
    let mut end = [(x - values[2]).clamp(0., 1.), (y - values[3]).clamp(0., 1.)];
    let limits = start.map(|n| n.min(1. - n));
    if centered {
        for i in 0..2 {
            end[i] = clamp(end[i], start[i] - limits[i], start[i] + limits[i]);
        }
    }
    if square {
        let delta = [end[0] - start[0], end[1] - start[1]];
        let signs = delta.map(|n| if n < 0. { -1. } else { 1. });
        let mut side = delta[0].abs().max(delta[1].abs());
        for i in 0..2 {
            let limit = if centered {
                limits[i]
            } else if signs[i] < 0. {
                start[i]
            } else {
                1. - start[i]
            };
            side = side.min(limit);
        }
        end = [start[0] + signs[0] * side, start[1] + signs[1] * side];
    }
    let first = if centered {
        [2. * start[0] - end[0], 2. * start[1] - end[1]]
    } else {
        start
    };
    *values = [
        end[0],
        end[1],
        first[0].min(end[0]),
        first[1].min(end[1]),
        first[0].max(end[0]),
        first[1].max(end[1]),
    ];
}

fn decimal(bytes: &[u8]) -> Option<(f64, &[u8])> {
    let mut end = 0;
    let mut value = 0.;
    for &byte in bytes {
        if !byte.is_ascii_digit() {
            break;
        }
        value = value * 10. + f64::from(byte - b'0');
        end += 1;
    }
    (end != 0).then(|| (value, &bytes[end..]))
}

/// # Safety
/// Path contains length readable bytes. The marching-ants format uses
/// independent horizontal and vertical runs, with 'M' starting each run.
#[no_mangle]
pub unsafe extern "C" fn hit_selection_outline(
    path: *const u8,
    length: usize,
    x: f64,
    y: f64,
) -> bool {
    let bytes = unsafe { from_raw_parts(path, length) };
    let mut inside = false;
    for run in bytes.split(|&byte| byte == b'M').skip(1) {
        let Some((col, rest)) = decimal(run) else {
            continue;
        };
        if col <= x {
            continue;
        }
        let Some(rest) = rest.strip_prefix(b" ") else {
            continue;
        };
        let Some((top, rest)) = decimal(rest) else {
            continue;
        };
        let Some(rest) = rest.strip_prefix(b"V") else {
            continue;
        };
        if let Some((bottom, _)) = decimal(rest) {
            inside ^= top <= y && y < bottom;
        }
    }
    inside
}

/// Convert a drag to four editable anchors, each with incoming and outgoing offsets.
#[no_mangle]
pub extern "C" fn surface_pen_shape_v1(data: &mut [f64; 24], ellipse: bool, square: bool) -> bool {
    let mut bounds = [data[0], data[1], data[2], data[3]];
    if !bounds.iter().all(|v| (0.0..=1.0).contains(v)) {
        return false;
    }
    shape_drag_bounds(&mut bounds, false, square);
    let [l, r, t, b] = bounds;
    if (r - l).min(b - t) < 1.0 / 4096.0 {
        return false;
    }
    let (x, y) = ((l + r) * 0.5, (t + b) * 0.5);
    // Quarter-ellipse cubics match the endpoint tangents and midpoint.
    let k = 4.0 * (std::f64::consts::SQRT_2 - 1.0) / 3.0;
    let (dx, dy) = (k * (r - x), k * (b - y));
    let anchors = if ellipse {
        [
            [x, t, -dx, 0., dx, 0.],
            [r, y, 0., -dy, 0., dy],
            [x, b, dx, 0., -dx, 0.],
            [l, y, 0., dy, 0., -dy],
        ]
    } else {
        [[l, t], [r, t], [r, b], [l, b]].map(|[x, y]| [x, y, 0., 0., 0., 0.])
    };
    for (dst, src) in data.chunks_exact_mut(6).zip(anchors.iter()) {
        dst.copy_from_slice(src);
    }
    true
}

// Find the original segment parameter, not the parameter of a flattened
// display polyline. Reject far control boxes before subdividing.
#[no_mangle]
pub extern "C" fn nearest_pen_cubic_v1(data: &mut [f64; 12]) -> bool {
    type P = [f64; 2];
    fn visit(curve: [P; 4], target: P, start: f64, span: f64, best: &mut [f64; 2]) {
        let [a, _, _, d] = curve;
        let mut bound = 0.;
        for i in 0..2 {
            let low = curve.iter().map(|p| p[i]).fold(f64::INFINITY, f64::min);
            let high = curve.iter().map(|p| p[i]).fold(f64::NEG_INFINITY, f64::max);
            bound += (target[i] - target[i].clamp(low, high)).powi(2);
        }
        if bound > best[0] { return; }
        if span <= 1. / 4096. {
            let (dx, dy) = (d[0] - a[0], d[1] - a[1]);
            let length2 = dx * dx + dy * dy;
            if length2 < 1e-24 { return; }
            let t = (((target[0]-a[0])*dx + (target[1]-a[1])*dy)/length2).clamp(0., 1.);
            let error = (a[0]+t*dx-target[0]).powi(2) + (a[1]+t*dy-target[1]).powi(2);
            if error < best[0] { *best = [error, start + t*span]; }
            return;
        }
        let [p,q,m,r,s] = crate::pen_split::split(curve,0.5);
        let half = span * 0.5;
        visit([a,p,q,m],target,start,half,best);
        visit([m,r,s,d],target,start+half,half,best);
    }
    if !data[..11].iter().all(|x| x.is_finite() && x.abs() < 1e6) || data[10] <= 0. {
        return false;
    }
    let mut best = [data[10].powi(2), -1.];
    let curve = std::array::from_fn(|i| [data[2*i],data[2*i+1]]);
    visit(curve,[data[8],data[9]],0.,1.,&mut best);
    data[10] = best[0].sqrt();
    data[11] = best[1];
    best[1] > 1e-6 && best[1] < 1. - 1e-6
}
