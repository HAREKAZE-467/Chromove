// SPDX-License-Identifier: GPL-3.0-only
//! Exact de Casteljau subdivision shared by selection coverage and surface editing.
type Point = [f64; 2];

/// Endpoints stay fixed. The five returned controls complete the two cubics.
pub(crate) fn split([a, b, c, d]: [Point; 4], t: f64) -> [Point; 5] {
    let mix = |p: Point, q: Point| -> Point {
        if t == 0.5 {
            [(p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5]
        } else {
            std::array::from_fn(|i| p[i] + (q[i] - p[i]) * t)
        }
    };
    let (ab, bc, cd) = (mix(a, b), mix(b, c), mix(c, d));
    let (left, right) = (mix(ab, bc), mix(bc, cd));
    [ab, left, mix(left, right), right, cd]
}

#[cfg(target_arch = "wasm32")]
#[no_mangle]
/// # Safety
/// The caller provides ten writable, aligned f64 slots, with four input points.
pub unsafe extern "C" fn split_pen_cubic_v1(ptr: *mut Point, t: f64) -> bool {
    if ptr.is_null() || !(t > 0.0 && t < 1.0) {
        return false;
    }
    let points = unsafe { std::slice::from_raw_parts_mut(ptr, 5) };
    if points[..4].iter().flatten().any(|v| !v.is_finite()) {
        return false;
    }
    let result = split([points[0], points[1], points[2], points[3]], t);
    if result.iter().flatten().any(|v| !v.is_finite()) {
        return false;
    }
    points.copy_from_slice(&result);
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample([a, b, c, d]: [Point; 4], t: f64) -> Point {
        let u = 1.0 - t;
        std::array::from_fn(|i| {
            u*u*u*a[i] + 3.0*u*u*t*b[i] + 3.0*u*t*t*c[i] + t*t*t*d[i]
        })
    }

    #[test]
    fn split_reproduces_the_original_curve() {
        let curve = [[0.0, 0.4], [1.3, -0.6], [-0.1, 1.5], [0.8, 0.3]];
        for t in [0.01, 0.25, 0.5, 0.663, 0.99] {
            let [b, c, mid, e, f] = split(curve, t);
            for step in 0..=200 {
                let u = f64::from(step) / 200.0;
                let expected = sample(curve, u);
                let actual = if u <= t {
                    sample([curve[0], b, c, mid], u / t)
                } else {
                    sample([mid, e, f, curve[3]], (u - t) / (1.0 - t))
                };
                assert!((actual[0] - expected[0]).abs() < 1e-12);
                assert!((actual[1] - expected[1]).abs() < 1e-12);
            }
        }
    }
}
